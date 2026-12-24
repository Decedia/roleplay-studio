import { extractErrorMessage } from "./errorUtils";
import { readJson } from "./providers/request";

/**
 * Portrait drawing for characters, separate from the chat service.
 *
 * - AI Horde: free, queued; the browser polls /api/kobold-horde (image actions).
 * - Cloudflare Workers AI: FLUX.1 schnell through /api/cloudflare-image.
 * - Google Gemini: an image model, called from the browser like before.
 */

export type ImageService = "horde" | "cloudflare" | "google";
export type ImageStyle = "anime" | "painted" | "realistic";

export interface ImageSettings {
  service: ImageService;
  style: ImageStyle;
  /** Pictures per draw. */
  count: 1 | 2 | 4;
  /** Let the chat model turn a description into appearance only. */
  writeLooks: boolean;
  /** Gemini model for the Google service. */
  googleModel: string;
  /** AI Horde painters (workers) to send jobs to; used when hordeOnlyChosen is on. */
  hordeWorkers: HordeWorkerRef[];
  hordeOnlyChosen: boolean;
}

/** A painter the user picked; the name is kept to show it while it's offline. */
export interface HordeWorkerRef {
  id: string;
  name: string;
}

export const DEFAULT_IMAGE_SETTINGS: ImageSettings = {
  service: "horde",
  style: "painted",
  count: 4,
  writeLooks: true,
  googleModel: "gemini-2.5-flash-image",
  hordeWorkers: [],
  hordeOnlyChosen: false,
};

export const IMAGE_SETTINGS_KEY = "chat_image_settings";

export function loadImageSettings(): ImageSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(IMAGE_SETTINGS_KEY) || "{}");
    const workers = Array.isArray(saved.hordeWorkers)
      ? saved.hordeWorkers.filter((w: unknown): w is HordeWorkerRef => !!w && typeof (w as HordeWorkerRef).id === "string" && typeof (w as HordeWorkerRef).name === "string")
      : [];
    return { ...DEFAULT_IMAGE_SETTINGS, ...saved, hordeWorkers: workers.slice(0, MAX_HORDE_WORKERS) };
  } catch {
    return DEFAULT_IMAGE_SETTINGS;
  }
}

export const STYLE_NAMES: Record<ImageStyle, string> = { anime: "Anime", painted: "Painted", realistic: "Realistic" };

export const SERVICE_NAMES: Record<ImageService, string> = { horde: "AI Horde", cloudflare: "Cloudflare Workers AI", google: "Google Gemini" };
export const SERVICE_SHORT_NAMES: Record<ImageService, string> = { horde: "AI Horde", cloudflare: "Cloudflare", google: "Gemini" };

/** Words added to the looks for each style. */
const STYLE_PROMPTS: Record<ImageStyle, string> = {
  anime: "anime style character portrait, clean line art, soft cel shading, expressive eyes",
  painted: "digital painting character portrait, painterly brush strokes, rich colour, dramatic soft light",
  realistic: "realistic photograph portrait, natural skin texture, 85mm lens, soft studio light",
};

const PORTRAIT = "head and shoulders, looking at the viewer, centred face, simple background, high detail";
const NEGATIVE = "lowres, blurry, text, watermark, signature, deformed, extra fingers, cropped head, multiple people, nsfw, nude";

export function portraitPrompt(looks: string, style: ImageStyle): string {
  return `${STYLE_PROMPTS[style]}, ${PORTRAIT}. ${looks.trim()}`;
}

/** Messages that ask the chat model for appearance only. */
export function looksRequest(name: string, description: string) {
  return {
    system:
      "You write prompts for a portrait painter. From the character text, write ONE paragraph of under 60 words describing only what can be seen: " +
      "apparent age, body, face, hair, eyes, skin, clothes, notable marks, and a fitting backdrop. No name, no personality, no backstory, no story events, no quotes. " +
      "If the text says little about looks, invent plausible details that fit it. Answer with the paragraph only.",
    user: `Character: ${name.trim() || "Unnamed"}\n\n${description.trim()}`,
  };
}

/** Removes quotes or a "Prompt:" label a chat model may wrap the paragraph in. */
export function cleanLooks(text: string): string {
  return text.trim().replace(/^(prompt|description)\s*:\s*/i, "").replace(/^["'“]|["'”]$/g, "").trim();
}

export interface DrawKeys {
  hordeKey?: string;
  cloudflareToken?: string;
  cloudflareAccountId?: string;
  googleKey?: string;
}

export interface DrawOptions {
  settings: ImageSettings;
  style: ImageStyle;
  looks: string;
  keys: DrawKeys;
  signal?: AbortSignal;
  /** Queue or progress text while waiting; "" clears it. */
  onStatus?: (status: string) => void;
  /** AI Horde: called with the job id once it is queued, so the job can be picked up after a reload. */
  onJobId?: (id: string) => void;
}

/** Draws settings.count pictures; resolves to data URLs. Throws a readable error. */
export async function drawPortraits(options: DrawOptions): Promise<string[]> {
  if (!options.looks.trim()) throw new Error("Write how the character looks first.");
  switch (options.settings.service) {
    case "horde":
      return drawWithHorde(options);
    case "cloudflare":
      return drawWithCloudflare(options);
    case "google":
      return drawWithGoogle(options);
  }
}

// ---------------------------------------------------------------------------
// AI Horde

/** Preferred Horde models per style, best first; the first one online is used. */
export const HORDE_STYLE_MODELS: Record<ImageStyle, string[]> = {
  anime: ["AAM XL", "Animagine XL", "Anything Diffusion", "Counterfeit"],
  painted: ["AlbedoBase XL (SDXL)", "Dreamshaper", "Deliberate", "stable_diffusion"],
  realistic: ["Juggernaut XL", "AlbedoBase XL (SDXL)", "ICBINP - I Can't Believe It's Not Photography", "Realistic Vision"],
};

interface HordeModelStatus {
  name: string;
  count?: number;
}

/** Picks the style's model that has workers now, else the busiest model online. */
export function pickHordeModel(style: ImageStyle, online: HordeModelStatus[]): string | null {
  const live = online.filter((m) => (m.count ?? 0) > 0);
  const byName = new Map(live.map((m) => [m.name.toLowerCase(), m]));
  for (const name of HORDE_STYLE_MODELS[style]) {
    const hit = byName.get(name.toLowerCase());
    if (hit) return hit.name;
  }
  const busiest = [...live].sort((a, b) => (b.count ?? 0) - (a.count ?? 0))[0];
  return busiest?.name ?? null;
}

/** AI Horde takes at most this many named workers on one job. */
export const MAX_HORDE_WORKERS = 5;

/** An image worker as /v2/workers?type=image lists it (the fields used here). */
export interface HordeWorker {
  id: string;
  name: string;
  online: boolean;
  /** Busy with upkeep: takes no jobs. */
  maintenance: boolean;
  trusted: boolean;
  models: string[];
  /** Largest picture it draws, in pixels (width × height). */
  maxPixels: number;
  /** Megapixel-steps a second. */
  speed: number;
  fulfilled: number;
}

/** Online image workers, fastest first. */
export async function fetchHordeWorkers(signal?: AbortSignal): Promise<HordeWorker[]> {
  const data = await hordeCall({ action: "image-workers" }, signal);
  const list: Record<string, unknown>[] = Array.isArray(data) ? data : [];
  return list
    .filter((w) => typeof w.id === "string" && typeof w.name === "string")
    .map((w) => ({
      id: w.id as string,
      name: w.name as string,
      online: w.online !== false,
      maintenance: w.maintenance_mode === true || w.paused === true,
      trusted: w.trusted === true,
      models: Array.isArray(w.models) ? (w.models as unknown[]).filter((m): m is string => typeof m === "string") : [],
      maxPixels: Number(w.max_pixels) || 0,
      speed: parseFloat(String(w.performance ?? "")) || 0,
      fulfilled: Number(w.requests_fulfilled) || 0,
    }))
    .sort((a, b) => b.speed - a.speed);
}

/** Can the worker take a job now? */
export const workerReady = (w: HordeWorker) => w.online && !w.maintenance;

/** Does the worker run one of the style's preferred models? */
export function workerFitsStyle(w: HordeWorker, style: ImageStyle): boolean {
  const wanted = new Set(HORDE_STYLE_MODELS[style].map((m) => m.toLowerCase()));
  return w.models.some((m) => wanted.has(m.toLowerCase()));
}

/** Picture size and steps for a model: XL models want bigger pictures. */
export function hordeJobShape(model: string | null) {
  const xl = model ? /xl/i.test(model) : false;
  return { size: xl ? 832 : 512, steps: xl ? 25 : 28 };
}

/** About how long one picture takes on this worker, in seconds; null when it doesn't say. */
export function workerSeconds(w: HordeWorker, model: string | null = null): number | null {
  if (!w.speed) return null;
  const { size, steps } = hordeJobShape(model ?? w.models.find((m) => /xl/i.test(m)) ?? w.models[0] ?? null);
  return Math.max(1, Math.round(((size * size) / 1_000_000) * steps / w.speed));
}

/**
 * The model to ask the chosen workers for: the style's favourite that one of
 * them runs, else the model most of them share.
 */
export function pickModelForWorkers(style: ImageStyle, workers: HordeWorker[]): string | null {
  const counts = new Map<string, { name: string; count: number }>();
  for (const w of workers) {
    for (const m of w.models) {
      const key = m.toLowerCase();
      const entry = counts.get(key) ?? { name: m, count: 0 };
      entry.count++;
      counts.set(key, entry);
    }
  }
  return pickHordeModel(style, [...counts.values()]);
}

async function hordeCall(body: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch("/api/kobold-horde", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = await readJson(response);
  if (!response.ok || data.error) throw new Error(`AI Horde: ${extractErrorMessage(data.error ?? data.message) || `HTTP ${response.status}`}`);
  return data;
}

const POLL_MS = 4000;
const MAX_WAIT_MS = 10 * 60 * 1000;

const ordinal = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? `${n}st` : n % 10 === 2 && n % 100 !== 12 ? `${n}nd` : n % 10 === 3 && n % 100 !== 13 ? `${n}rd` : `${n}th`);

async function drawWithHorde({ settings, style, looks, keys, signal, onStatus, onJobId }: DrawOptions): Promise<string[]> {
  const apiKey = keys.hordeKey || undefined;
  let model: string | null = null;
  let workerIds: string[] | undefined;
  let size: number | undefined;
  if (settings.hordeOnlyChosen && settings.hordeWorkers.length > 0) {
    onStatus?.("Checking your painters…");
    const chosen = new Set(settings.hordeWorkers.map((w) => w.id));
    const ready = (await fetchHordeWorkers(signal)).filter((w) => chosen.has(w.id) && workerReady(w));
    if (ready.length === 0) throw new Error("None of your chosen painters is online. Choose others, or switch to Any painter.");
    model = pickModelForWorkers(style, ready);
    const serving = ready.filter((w) => model && w.models.some((m) => m.toLowerCase() === model!.toLowerCase()));
    workerIds = serving.map((w) => w.id);
    // A painter refuses pictures bigger than its limit; drop to the small size if none can take the big one.
    const shape = hordeJobShape(model);
    if (serving.every((w) => w.maxPixels > 0 && w.maxPixels < shape.size * shape.size)) size = 512;
  } else {
    onStatus?.("Finding a free painter…");
    try {
      const online = await hordeCall({ action: "image-models" }, signal);
      model = pickHordeModel(style, Array.isArray(online) ? online : []);
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  const shape = hordeJobShape(model);
  const side = size ?? shape.size;
  const { id } = await hordeCall(
    {
      action: "image-submit",
      apiKey,
      payload: {
        prompt: `${portraitPrompt(looks, style)} ### ${NEGATIVE}`,
        params: { width: side, height: side, steps: shape.steps, n: settings.count, cfg_scale: 6, sampler_name: "k_euler_a", karras: true },
        models: model ? [model] : undefined,
        workers: workerIds,
        nsfw: false,
        censor_nsfw: true,
        r2: false,
        shared: false,
      },
    },
    signal
  );
  if (!id) throw new Error("AI Horde didn't return a job id");
  onJobId?.(id);
  return waitForHordeJob(id, { apiKey, count: settings.count, chosenPainters: !!workerIds, signal, onStatus });
}

/**
 * Polls a queued AI Horde job until it is done, then fetches the pictures.
 * Also used to pick a job up again after a reload.
 */
export async function waitForHordeJob(
  id: string,
  { apiKey, count, chosenPainters = false, signal, onStatus }: { apiKey?: string; count: number; chosenPainters?: boolean; signal?: AbortSignal; onStatus?: (status: string) => void }
): Promise<string[]> {
  const cancel = () => {
    hordeCall({ action: "image-cancel", apiKey, id }).catch(() => {});
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const started = Date.now();
    let first = true;
    while (Date.now() - started < MAX_WAIT_MS) {
      if (!first) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      first = false;
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      let check: Record<string, any>;
      try {
        check = await hordeCall({ action: "image-check", apiKey, id }, signal);
      } catch (error) {
        if (signal?.aborted) throw error;
        if (error instanceof Error && /not found|404/i.test(error.message)) throw new Error("AI Horde no longer has this job. Draw again.");
        continue;
      }
      if (check.faulted) throw new Error("An AI Horde painter failed on this job. Try again.");
      if (check.is_possible === false) {
        cancel();
        throw new Error(chosenPainters ? "Your chosen painters can't take this job. Choose others, or switch to Any painter." : "No AI Horde painter can take this job right now. Try another style or service.");
      }
      if (check.done) break;
      const wait = Number(check.wait_time) || 0;
      const place = Number(check.queue_position) || 0;
      const done = Number(check.finished) || 0;
      onStatus?.(
        check.processing > 0 || done > 0
          ? `Painting… ${done} of ${count} done${wait ? ` · about ${wait} s` : ""}`
          : `${place > 0 ? `${ordinal(place)} in line` : "Waiting for a painter"}${wait ? ` · about ${wait} s` : ""}`
      );
    }
    const status = await hordeCall({ action: "image-status", apiKey, id }, signal);
    const generations: { img?: string; censored?: boolean }[] = status.generations ?? [];
    const images = generations
      .filter((g) => g.img && !g.censored)
      .map((g) => (g.img!.startsWith("data:") || g.img!.startsWith("http") ? g.img! : `data:image/webp;base64,${g.img}`));
    if (images.length === 0) {
      throw new Error(generations.some((g) => g.censored) ? "AI Horde's safety filter hid every picture. Change the looks a little and try again." : "AI Horde finished without pictures. Try again.");
    }
    return images;
  } finally {
    signal?.removeEventListener("abort", cancel);
    onStatus?.("");
  }
}

// ---------------------------------------------------------------------------
// Cloudflare Workers AI

async function drawWithCloudflare({ settings, style, looks, keys, signal, onStatus }: DrawOptions): Promise<string[]> {
  if (!keys.cloudflareToken || !keys.cloudflareAccountId) {
    throw new Error("Cloudflare needs your account ID and API token. Fill them in above.");
  }
  const prompt = portraitPrompt(looks, style);
  const images: string[] = [];
  for (let i = 0; i < settings.count; i++) {
    onStatus?.(`Drawing ${i + 1} of ${settings.count}…`);
    const response = await fetch("/api/cloudflare-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: keys.cloudflareToken, accountId: keys.cloudflareAccountId, prompt }),
      signal,
    });
    const data = await readJson(response);
    if (!response.ok || data.error) {
      onStatus?.("");
      // Keep what was drawn before a failure (e.g. the daily neurons ran out).
      if (images.length > 0) return images;
      throw new Error(`Cloudflare: ${extractErrorMessage(data.error) || `HTTP ${response.status}`}`);
    }
    images.push(data.image);
  }
  onStatus?.("");
  return images;
}

// ---------------------------------------------------------------------------
// Google Gemini

async function drawWithGoogle({ settings, style, looks, keys, signal, onStatus }: DrawOptions): Promise<string[]> {
  if (!keys.googleKey) throw new Error("Gemini needs a Google AI Studio key. Fill it in above.");
  const model = settings.googleModel || DEFAULT_IMAGE_SETTINGS.googleModel;
  const images: string[] = [];
  for (let i = 0; i < settings.count; i++) {
    onStatus?.(`Drawing ${i + 1} of ${settings.count}…`);
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": keys.googleKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: `Draw this square portrait: ${portraitPrompt(looks, style)}` }] }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
      }),
      signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      onStatus?.("");
      if (images.length > 0) return images;
      const message = extractErrorMessage(data?.error ?? `HTTP ${response.status}`);
      throw new Error(
        response.status === 429 ? `Google: no image quota on this key (free keys get none). ${message}` : `Google: ${message}`
      );
    }
    const parts: { inlineData?: { data?: string; mimeType?: string } }[] = data?.candidates?.[0]?.content?.parts ?? [];
    const image = parts.find((p) => p.inlineData?.data)?.inlineData;
    if (!image?.data) {
      onStatus?.("");
      if (images.length > 0) return images;
      throw new Error(`${model} sent no picture. Use a Gemini image model, such as ${DEFAULT_IMAGE_SETTINGS.googleModel}.`);
    }
    images.push(`data:${image.mimeType || "image/png"};base64,${image.data}`);
  }
  onStatus?.("");
  return images;
}

// ---------------------------------------------------------------------------
// Checking a connection

/** Checks the service's keys with a light call. Resolves to a short line to show; throws a readable error. */
export async function testImageService(service: ImageService, keys: DrawKeys): Promise<string> {
  if (service === "horde") {
    if (!keys.hordeKey) return "No key: you draw as anonymous, at the back of the queue.";
    const response = await fetch("/api/limits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "kobold-horde", apiKey: keys.hordeKey }),
    });
    const data = await readJson(response);
    if (!response.ok || data.error) throw new Error(extractErrorMessage(data.error) || `HTTP ${response.status}`);
    const rows: { label: string; value: string }[] = data.rows ?? [];
    return `Key works${rows.length ? `: ${rows.map((r) => `${r.label} ${r.value}`).join(" · ")}` : ""}.`;
  }
  if (service === "cloudflare") {
    if (!keys.cloudflareToken || !keys.cloudflareAccountId) throw new Error("Fill in the account ID and the API token.");
    const response = await fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "cloudflare", apiKey: keys.cloudflareToken, accountId: keys.cloudflareAccountId }),
    });
    const data = await readJson(response);
    if (!response.ok || data.error) throw new Error(extractErrorMessage(data.error) || `HTTP ${response.status}`);
    return "Token and account work.";
  }
  if (!keys.googleKey) throw new Error("Fill in the AI Studio key.");
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": keys.googleKey } });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(extractErrorMessage(data?.error ?? `HTTP ${response.status}`));
  }
  return "Key works. Image models need billing on the key.";
}

// ---------------------------------------------------------------------------
// Saving

export const AVATAR_SIZE = 512;

/**
 * Crops a picture to a centred square and shrinks it to 512 px WebP (JPEG
 * where WebP can't be written). Pictures live in browser storage, which
 * full-size images would fill quickly.
 */
export function toAvatar(src: string, size = AVATAR_SIZE): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      if (!side) {
        reject(new Error("That picture is empty"));
        return;
      }
      const out = Math.min(size, side);
      const canvas = document.createElement("canvas");
      canvas.width = out;
      canvas.height = out;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(src);
        return;
      }
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out);
      const webp = canvas.toDataURL("image/webp", 0.86);
      resolve(webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.88));
    };
    img.onerror = () => reject(new Error("Couldn't read that picture"));
    img.src = src;
  });
}
