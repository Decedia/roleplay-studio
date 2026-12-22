import type { LLMProviderType, ProviderConfig } from "./types";
import { readJson } from "./providers/request";
import { extractErrorMessage } from "./errorUtils";

/**
 * How much each service lets you use, for the Connection page.
 *
 * Three sources, best first:
 * - an API that reports the key's limits (OpenRouter, AI Horde), via /api/limits;
 * - rate-limit headers on the last reply (Groq and any service that sends them);
 * - the published free limits, as plain text.
 */

export interface PublishedLimit {
  text: string;
  link?: { href: string; label: string };
}

/** Local time of midnight UTC, when Cloudflare's daily neurons reset. */
function utcMidnightLocal(): string {
  const d = new Date();
  d.setUTCHours(24, 0, 0, 0);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Published limits, checked December 2026. Services change these often. */
export function publishedLimit(provider: LLMProviderType): PublishedLimit {
  switch (provider) {
    case "open-router":
      return { text: "Free models: 20 requests a minute and 50 a day. Buying $10 of credit once raises it to 1,000 a day." };
    case "google-ai-studio":
      return { text: "Free tier limits are set per project and model. Google shows yours in AI Studio.", link: { href: "https://aistudio.google.com/usage", label: "See my limits" } };
    case "groq":
      return { text: "Free plan: about 100 requests a day and 8,000 tokens a minute on the big models.", link: { href: "https://console.groq.com/settings/limits", label: "See my limits" } };
    case "nvidia-nim":
      return { text: "Free for trying models. NVIDIA doesn't publish the exact limits." };
    case "kobold-horde":
      return { text: "Free. Kudos move you up the queue: you earn them by sharing a GPU, or others give them." };
    case "google-vertex":
      return { text: "Paid: billed to your Google Cloud project." };
    case "cohere":
      return { text: "Trial key: 1,000 calls a month and 20 a minute, not for commercial use." };
    case "ollama":
      return { text: "No limits: it runs on your own machine." };
    case "custom-openai":
      return { text: "Depends on the service." };
    case "stepfun":
      return { text: "StepFun doesn't publish free limits. Check your StepFun account." };
    case "zai":
      return { text: "GLM-4.7 Flash, GLM-4.6V Flash and GLM-4.5 Flash are free, one request at a time. Other GLM models are paid." };
    case "cloudflare":
      return {
        text: `10,000 neurons free a day, roughly 75 to 150 replies. Resets at ${utcMidnightLocal()} your time.`,
        link: { href: "https://dash.cloudflare.com/?to=/:account/ai/workers-ai", label: "See usage" },
      };
  }
}

// ---------------------------------------------------------------------------
// Rate-limit headers from the last reply

export interface RateBucket {
  /** "requests", "tokens", or the header's own suffix. */
  kind: string;
  limit?: number;
  remaining?: number;
  /** When the bucket refills, as a timestamp. */
  resetAt?: number;
}

export interface SeenLimits {
  at: number;
  buckets: RateBucket[];
}

const RATE_LIMITS_KEY = "chat_rate_limits";
export const RATE_LIMITS_EVENT = "rate-limits-changed";

/** Seconds from "2m59.56s", "7.66s", "120ms", "1h2m", or a bare number. */
function parseReset(raw: string, now: number): number | undefined {
  const value = raw.trim();
  if (/^\d+(\.\d+)?$/.test(value)) {
    const n = Number(value);
    if (n > 1e12) return n; // epoch milliseconds
    if (n > 1e9) return n * 1000; // epoch seconds
    return now + n * 1000; // seconds from now
  }
  const parts = [...value.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)];
  if (parts.length === 0) {
    const date = Date.parse(value);
    return Number.isNaN(date) ? undefined : date;
  }
  const unit: Record<string, number> = { h: 3600, m: 60, s: 1, ms: 0.001 };
  const seconds = parts.reduce((sum, [, n, u]) => sum + Number(n) * unit[u], 0);
  return now + seconds * 1000;
}

/** Reads x-ratelimit-* and ratelimit-* headers into buckets. */
export function parseRateHeaders(headers: Headers, now = Date.now()): RateBucket[] {
  const buckets = new Map<string, RateBucket>();
  headers.forEach((value, name) => {
    const m = name.toLowerCase().match(/^(?:x-)?ratelimit-(limit|remaining|reset)(?:-(.+))?$/);
    if (!m) return;
    const [, field, suffix] = m;
    const kind = suffix || "requests";
    const bucket = buckets.get(kind) ?? { kind };
    if (field === "reset") bucket.resetAt = parseReset(value, now);
    else {
      const n = Number(value.split(/[;,]/)[0]);
      if (Number.isFinite(n)) bucket[field as "limit" | "remaining"] = n;
    }
    buckets.set(kind, bucket);
  });
  return [...buckets.values()].filter((b) => b.limit !== undefined || b.remaining !== undefined);
}

function readAll(): Partial<Record<LLMProviderType, SeenLimits>> {
  try {
    return JSON.parse(localStorage.getItem(RATE_LIMITS_KEY) || "{}");
  } catch {
    return {};
  }
}

/** Keeps the limits a reply's headers reported, for the Connection page. */
export function recordRateLimits(provider: LLMProviderType, headers: Headers) {
  if (typeof window === "undefined") return;
  const buckets = parseRateHeaders(headers);
  if (buckets.length === 0) return;
  try {
    const all = readAll();
    all[provider] = { at: Date.now(), buckets };
    localStorage.setItem(RATE_LIMITS_KEY, JSON.stringify(all));
    window.dispatchEvent(new Event(RATE_LIMITS_EVENT));
  } catch {
    // Storage full or blocked: the page just shows the published limits.
  }
}

export function seenLimits(provider: LLMProviderType): SeenLimits | null {
  if (typeof window === "undefined") return null;
  return readAll()[provider] ?? null;
}

/** Groq's request headers count per day and token headers per minute. */
const PERIODS: Partial<Record<LLMProviderType, Record<string, string>>> = {
  groq: { requests: "today", tokens: "this minute" },
};

export function untilText(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((at - now) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/** "88 of 100 requests left today · refills in 3 h 12 min". A bucket already past its reset says so. */
export function bucketText(provider: LLMProviderType, bucket: RateBucket, now = Date.now()): string {
  const period = PERIODS[provider]?.[bucket.kind];
  const what = `${bucket.kind.replace(/-/g, " ")} left${period ? ` ${period}` : ""}`;
  const amount =
    bucket.remaining !== undefined && bucket.limit !== undefined
      ? `${bucket.remaining.toLocaleString()} of ${bucket.limit.toLocaleString()} ${what}`
      : bucket.remaining !== undefined
        ? `${bucket.remaining.toLocaleString()} ${what}`
        : `Limit: ${bucket.limit!.toLocaleString()} ${bucket.kind.replace(/-/g, " ")}${period ? ` ${period.replace("today", "a day").replace("this minute", "a minute")}` : ""}`;
  if (bucket.resetAt === undefined) return amount;
  return bucket.resetAt <= now ? `${amount} · refilled since` : `${amount} · refills in ${untilText(bucket.resetAt, now)}`;
}

// ---------------------------------------------------------------------------
// Services with an API that reports the key's limits

export interface LiveLimit {
  label: string;
  value: string;
}

export const hasLimitsApi = (provider: LLMProviderType) => provider === "open-router" || provider === "kobold-horde";

/** Asks /api/limits; returns rows to show, or an error message. */
export async function fetchLiveLimits(provider: LLMProviderType, config: Pick<ProviderConfig, "apiKey">): Promise<{ rows: LiveLimit[] } | { error: string }> {
  try {
    const response = await fetch("/api/limits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, apiKey: config.apiKey }),
    });
    const data = await readJson(response);
    if (!response.ok || data.error) return { error: extractErrorMessage(data.error) || `HTTP ${response.status}` };
    return { rows: Array.isArray(data.rows) ? data.rows : [] };
  } catch (error) {
    return { error: extractErrorMessage(error) };
  }
}
