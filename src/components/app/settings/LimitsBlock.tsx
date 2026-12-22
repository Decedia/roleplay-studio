"use client";

import { useEffect, useState } from "react";
import type { LLMProviderType } from "@/lib/types";
import {
  RATE_LIMITS_EVENT,
  bucketText,
  fetchLiveLimits,
  hasLimitsApi,
  publishedLimit,
  seenLimits,
  untilText,
  type LiveLimit,
  type SeenLimits,
} from "@/lib/service-limits";

type Live = { state: "idle" } | { state: "loading" } | { state: "done"; rows: LiveLimit[]; at: number } | { state: "error"; message: string };

/** "Limits" in the Connection card: what the key has left, then the published free limits. */
export function LimitsBlock({ provider, apiKey }: { provider: LLMProviderType; apiKey: string }) {
  const published = publishedLimit(provider);
  const canAsk = hasLimitsApi(provider) && (Boolean(apiKey) || provider === "kobold-horde");
  // Results belong to one service and key; another key shows nothing until checked.
  const current = `${provider}\n${apiKey}`;
  const [result, setResult] = useState<{ for: string; live: Live }>({ for: "", live: { state: "idle" } });
  const live: Live = canAsk && result.for === current ? result.live : { state: "idle" };
  const setLive = (next: Live, forKey = current) => setResult({ for: forKey, live: next });
  const [seen, setSeen] = useState<SeenLimits | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const ask = async () => {
    setLive({ state: "loading" });
    const result = await fetchLiveLimits(provider, { apiKey });
    setLive("error" in result ? { state: "error", message: result.error } : { state: "done", rows: result.rows, at: Date.now() });
  };

  // Limits from reply headers: read now, and again whenever a reply brings new ones.
  useEffect(() => {
    const read = () => {
      setSeen(seenLimits(provider));
      setNow(Date.now());
    };
    read();
    window.addEventListener(RATE_LIMITS_EVENT, read);
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      window.removeEventListener(RATE_LIMITS_EVENT, read);
      window.clearInterval(timer);
    };
  }, [provider]);

  // Ask the service once the key stops changing.
  useEffect(() => {
    if (!canAsk) return;
    let cancelled = false;
    const forKey = `${provider}\n${apiKey}`;
    const timer = window.setTimeout(async () => {
      setResult({ for: forKey, live: { state: "loading" } });
      const answer = await fetchLiveLimits(provider, { apiKey });
      if (cancelled) return;
      setResult({ for: forKey, live: "error" in answer ? { state: "error", message: answer.error } : { state: "done", rows: answer.rows, at: Date.now() } });
    }, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [provider, apiKey, canAsk]);

  return (
    <section aria-label="Limits" className="flex flex-col gap-2 border-t border-line pt-3.5">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-[13px] font-semibold text-fg">Limits</span>
        {canAsk && (
          <button onClick={ask} disabled={live.state === "loading"} className="h-8 px-3 rounded-full border border-line-strong text-[12.5px] font-semibold text-fg-soft hover:bg-sunken disabled:opacity-60">
            {live.state === "loading" ? "Checking…" : "Refresh"}
          </button>
        )}
      </div>

      {live.state === "done" && live.rows.length > 0 && (
        <dl className="m-0 rounded-xl bg-sunken px-3 py-2 flex flex-col gap-1">
          {live.rows.map((row) => (
            <div key={row.label} className="flex items-baseline gap-3">
              <dt className="flex-1 min-w-0 text-[13px] text-fg-soft">{row.label}</dt>
              <dd className="m-0 text-[13px] font-semibold text-fg text-right">{row.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {live.state === "error" && <p className="m-0 text-[12.5px] leading-snug text-pen">Couldn&apos;t check: {live.message}</p>}

      {seen && seen.buckets.length > 0 && (
        <div className="rounded-xl bg-sunken px-3 py-2 flex flex-col gap-0.5">
          {seen.buckets.map((b) => (
            <span key={b.kind} className="text-[13px] text-fg">{bucketText(provider, b, now)}</span>
          ))}
          <span className="text-[11.5px] text-fg-muted">From your last reply, {now - seen.at < 60_000 ? "just now" : `${untilText(now, seen.at)} ago`}</span>
        </div>
      )}

      <p className="m-0 text-[12.5px] leading-snug text-fg-muted">
        {published.text}
        {published.link && (
          <>
            {" "}
            <a href={published.link.href} target="_blank" rel="noopener noreferrer" className="text-pen font-semibold underline-offset-2 hover:underline">
              {published.link.label}
            </a>
          </>
        )}
      </p>
    </section>
  );
}
