"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Sheet } from "./Sheet";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import {
  DEFAULT_IMAGE_SETTINGS,
  MAX_HORDE_WORKERS,
  SERVICE_SHORT_NAMES,
  STYLE_NAMES,
  fetchHordeWorkers,
  pickModelForWorkers,
  toAvatar,
  workerFitsStyle,
  workerReady,
  workerSeconds,
  type DrawKeys,
  type HordeWorker,
  type HordeWorkerRef,
  type ImageService,
  type ImageSettings,
  type ImageStyle,
} from "@/lib/image-gen";
import { clearPortraitJob, startPortraitJob, stopPortraitJob, usePortraitJob } from "@/lib/portrait-jobs";
import { markActivitySeen } from "@/lib/activity";

/** What the portrait studio needs from the app; built in Chat.tsx. */
export interface PortraitTools {
  settings: ImageSettings;
  setSettings: (patch: Partial<ImageSettings>) => void;
  /** Keys from the services saved in Connection. */
  keys: DrawKeys;
  /** Writes a key into the service's Connection profile (shared with chat). */
  setKey: (service: ImageService, patch: { apiKey?: string; accountId?: string }) => void;
  /** Turns the description into looks with the chat model. Absent when no chat model is set. */
  writeLooks?: (name: string, description: string, signal: AbortSignal) => Promise<string>;
  draw: (style: ImageStyle, looks: string, signal: AbortSignal, onStatus: (status: string) => void, onJobId: (id: string) => void) => Promise<string[]>;
  test: (service: ImageService) => Promise<string>;
}

const STYLES: ImageStyle[] = ["anime", "painted", "realistic"];
const SERVICES: { id: ImageService; free: boolean }[] = [
  { id: "horde", free: true },
  { id: "cloudflare", free: true },
  { id: "google", free: false },
];

const SERVICE_BLURBS: Record<ImageService, string> = {
  horde: "Volunteers draw it, 30 s to a few minutes. No key needed; a free key from aihorde.net moves you up the queue.",
  cloudflare: "FLUX.1 schnell on your Cloudflare account, a few seconds a picture. About 60 of your 10,000 free daily neurons each.",
  google: "A Gemini image model. Paid: Google gives free keys no image quota.",
};

const KEY_LINKS: Record<ImageService, { href: string; label: string }> = {
  horde: { href: "https://aihorde.net/register", label: "Get a free key" },
  cloudflare: { href: "https://dash.cloudflare.com/profile/api-tokens", label: "Get a token" },
  google: { href: "https://aistudio.google.com/apikey", label: "Get a key" },
};

const input = "w-full h-[42px] rounded-[10px] border border-line-strong bg-raised px-3 text-[13.5px] text-fg placeholder-fg-muted focus:outline-none focus:border-you";

function Label({ children }: { children: ReactNode }) {
  return <h2 className="m-0 mb-2 label-mono">{children}</h2>;
}

function Segment<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-xl bg-sunken p-1">
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`flex-1 h-10 rounded-lg text-[13.5px] transition-colors ${value === o.id ? "bg-raised text-fg font-semibold shadow-sm" : "text-fg-muted hover:text-fg"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const speedText = (seconds: number | null) => (seconds === null ? "speed ?" : `~${seconds} s`);

/**
 * Full-screen page for drawing a character's portrait: looks, style, who
 * draws it, then pick one. The drawing itself is a background job
 * (portrait-jobs.ts): closing the page doesn't stop it.
 */
export function PortraitStudio({ characterId, name, description, tools, onUse, onClose }: {
  characterId: string;
  name: string;
  description: string;
  tools: PortraitTools;
  onUse: (avatar: string) => void;
  onClose: () => void;
}) {
  const { settings, keys } = tools;
  const service = settings.service;
  const canWrite = !!tools.writeLooks && settings.writeLooks;
  const [looks, setLooks] = useState(() => (canWrite ? "" : description.trim().slice(0, 600)));
  const [writing, setWriting] = useState(false);
  const [wrote, setWrote] = useState(false);
  const job = usePortraitJob(characterId);
  const drawing = job?.state === "running";
  const status = drawing ? job.status : "";
  const images = useMemo(() => (job?.state === "done" ? job.images : []), [job]);
  const [picked, setPicked] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState<{ service: ImageService; state: "busy" | "ok" | "fail"; text: string } | null>(null);
  const [workers, setWorkers] = useState<HordeWorker[] | null>(null);
  const [workersError, setWorkersError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const { writeLooks } = tools;
  const write = useCallback(async () => {
    if (!writeLooks) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setWriting(true);
    setError(null);
    try {
      setLooks(await writeLooks(name, description, controller.signal));
      setWrote(true);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(`Couldn't write the looks: ${e instanceof Error ? e.message : String(e)}. Write them yourself, or try again.`);
      setLooks((current) => current || description.trim().slice(0, 600));
    } finally {
      if (abortRef.current === controller) setWriting(false);
    }
  }, [writeLooks, name, description]);

  // Write the looks once on open; stop any work on close.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (canWrite) void write();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadWorkers = useCallback(async (signal?: AbortSignal) => {
    setWorkersError(null);
    try {
      const list = await fetchHordeWorkers(signal);
      if (!signal?.aborted) setWorkers(list);
    } catch (e) {
      if (!signal?.aborted) setWorkersError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  // The painter list shows who is online now, so load it while AI Horde is picked.
  useEffect(() => {
    if (service !== "horde" || workers) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadWorkers(controller.signal), 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [service, workers, loadWorkers]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !choosing) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, choosing]);

  const chosenIds = useMemo(() => new Set(settings.hordeWorkers.map((w) => w.id)), [settings.hordeWorkers]);
  const chosenLive = useMemo(() => (workers ?? []).filter((w) => chosenIds.has(w.id) && workerReady(w)), [workers, chosenIds]);
  const onlyChosen = settings.hordeOnlyChosen && settings.hordeWorkers.length > 0;
  const chosenModel = onlyChosen && chosenLive.length ? pickModelForWorkers(settings.style, chosenLive) : null;

  // Pictures that finished while you're here count as seen; show them.
  const ready = job?.state === "done";
  useEffect(() => {
    if (!ready) return;
    markActivitySeen((a) => a.target.view === "portrait" && a.target.characterId === characterId);
    const timer = window.setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    return () => window.clearTimeout(timer);
  }, [ready, characterId]);

  const draw = () => {
    setError(null);
    setPicked(0);
    const { style, count } = settings;
    startPortraitJob(characterId, name, count, `${STYLE_NAMES[style]} · ${SERVICE_SHORT_NAMES[service]} · starting…`, (signal, onStatus, onJobId) =>
      tools.draw(style, looks, signal, onStatus, onJobId)
    );
  };

  const stop = () => stopPortraitJob(characterId);

  const use = async () => {
    const chosen = images[picked];
    if (!chosen) return;
    setSaving(true);
    try {
      onUse(await toAvatar(chosen));
      clearPortraitJob(characterId);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  const runTest = async () => {
    const target = service;
    setTest({ service: target, state: "busy", text: "Checking…" });
    try {
      const text = await tools.test(target);
      setTest({ service: target, state: "ok", text });
    } catch (e) {
      setTest({ service: target, state: "fail", text: e instanceof Error ? e.message : String(e) });
    }
  };

  const setKey = (patch: { apiKey?: string; accountId?: string }) => {
    tools.setKey(service, patch);
    if (test?.service === service) setTest(null);
  };

  const who = name.trim() || "this character";
  const missing =
    service === "cloudflare" ? (!keys.cloudflareToken || !keys.cloudflareAccountId ? "Fill in the account ID and token to draw." : null)
    : service === "google" ? (!keys.googleKey ? "Fill in your AI Studio key to draw." : null)
    : onlyChosen && workers && chosenLive.length === 0 ? "None of your painters is online." : null;

  const footNote = drawing
    ? status || "Drawing…"
    : missing ??
      (service === "horde"
        ? onlyChosen
          ? `${chosenLive.length} of ${settings.hordeWorkers.length} painters online${chosenModel ? ` · ${chosenModel}` : ""}`
          : "Any free painter · model picked for the style"
        : `${SERVICE_SHORT_NAMES[service]} · ${settings.count} ${settings.count === 1 ? "picture" : "pictures"}`);

  return (
    <div className="fixed inset-0 z-[70] bg-page overflow-y-auto" role="dialog" aria-modal="true" aria-label="Portrait studio">
      <header className="sticky top-0 z-10 bg-page/95 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-[640px] px-3 sm:px-5 h-[60px] flex items-center gap-1">
          <button onClick={onClose} className="w-11 h-11 rounded-xl flex items-center justify-center text-fg-soft hover:bg-sunken" aria-label="Back">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6" /></svg>
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="m-0 font-story text-[21px] leading-tight font-medium text-fg truncate">Portrait studio</h1>
            <p className="m-0 text-[12px] text-fg-muted truncate">{name.trim() || "Unnamed"}</p>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[640px] px-5 pt-5 pb-40 flex flex-col gap-6">
        <section>
          <Label>Looks</Label>
          <div className="rounded-2xl border border-line bg-raised p-3.5">
            <textarea
              aria-label={`How ${who} looks`}
              value={looks}
              onChange={(e) => setLooks(e.target.value)}
              rows={4}
              disabled={writing}
              placeholder={writing ? "Writing from the description…" : "Age, face, hair, clothes, backdrop"}
              className="w-full rounded-xl border border-line-strong bg-raised px-3 py-2.5 text-[14px] leading-relaxed text-fg placeholder-fg-muted resize-y focus:outline-none focus:border-you disabled:opacity-70"
            />
            <div className="flex items-center gap-2 mt-1.5 text-[12px] text-fg-muted">
              <span className="flex-1">{writing ? "Your chat model is writing this…" : wrote ? "Written by your chat model from the description. Edit freely." : "From the description. Edit freely."}</span>
              {tools.writeLooks && (
                <button onClick={() => void write()} disabled={writing || drawing} className="text-pen font-semibold text-[12.5px] py-2 disabled:opacity-50">Write again</button>
              )}
            </div>
            {tools.writeLooks && (
              <div className="flex items-center gap-3 pt-2 mt-1 border-t border-line text-[13px] text-fg-soft">
                <label htmlFor="studio-write-looks" className="flex-1">Write looks when the studio opens</label>
                <ToggleSwitch id="studio-write-looks" checked={settings.writeLooks} onCheckedChange={(v) => tools.setSettings({ writeLooks: v })} />
              </div>
            )}
          </div>
        </section>

        <section>
          <Label>Style</Label>
          <Segment label="Style" value={settings.style} options={STYLES.map((s) => ({ id: s, label: STYLE_NAMES[s] }))} onChange={(style) => tools.setSettings({ style })} />
        </section>

        <section>
          <Label>Draw with</Label>
          <div role="radiogroup" aria-label="Drawing service" className="flex gap-1.5 mb-2.5">
            {SERVICES.map((s) => {
              const on = service === s.id;
              return (
                <button
                  key={s.id}
                  role="radio"
                  aria-checked={on}
                  onClick={() => tools.setSettings({ service: s.id })}
                  className={`flex-1 min-h-[48px] rounded-xl border text-[13.5px] leading-tight ${on ? "border-fg bg-raised text-fg font-semibold" : "border-line-strong text-fg-muted hover:text-fg"}`}
                >
                  {SERVICE_SHORT_NAMES[s.id]}
                  <span className={`block text-[10.5px] font-medium font-mono ${s.free ? "text-ok" : "text-fg-muted"}`}>{s.free ? "FREE" : "PAID"}</span>
                </button>
              );
            })}
          </div>
          <div className="rounded-2xl border border-line bg-raised p-3.5">
            <p className="m-0 text-[13px] leading-snug text-fg-muted">{SERVICE_BLURBS[service]}</p>

            {service === "cloudflare" && (
              <label className="block mt-3">
                <span className="block text-[12.5px] font-semibold text-fg mb-1">Account ID</span>
                <input value={keys.cloudflareAccountId ?? ""} onChange={(e) => setKey({ accountId: e.target.value.trim() })} placeholder="0123456789abcdef0123456789abcdef" className={`${input} font-mono text-[12.5px]`} />
                <span className="block text-[11.5px] text-fg-muted mt-1">Dashboard › Workers AI › Use REST API.</span>
              </label>
            )}
            <label className="block mt-3">
              <span className="block text-[12.5px] font-semibold text-fg mb-1">{service === "cloudflare" ? "API token" : service === "horde" ? "AI Horde key (optional)" : "AI Studio key"}</span>
              <input
                type="password"
                autoComplete="off"
                value={(service === "horde" ? keys.hordeKey : service === "cloudflare" ? keys.cloudflareToken : keys.googleKey) ?? ""}
                onChange={(e) => setKey({ apiKey: e.target.value.trim() })}
                placeholder={service === "horde" ? "Blank draws as anonymous" : "Paste it here"}
                className={`${input} font-mono text-[12.5px]`}
              />
              {service === "cloudflare" && <span className="block text-[11.5px] text-fg-muted mt-1">Needs the Workers AI permission.</span>}
            </label>
            {service === "google" && (
              <label className="block mt-3">
                <span className="block text-[12.5px] font-semibold text-fg mb-1">Gemini image model</span>
                <input value={settings.googleModel} onChange={(e) => tools.setSettings({ googleModel: e.target.value.trim() || DEFAULT_IMAGE_SETTINGS.googleModel })} className={`${input} font-mono text-[12.5px]`} />
              </label>
            )}
            <div className="flex gap-2 mt-3">
              <button onClick={() => void runTest()} disabled={test?.service === service && test.state === "busy"} className="btn-quiet flex-1 h-10">Test</button>
              <a href={KEY_LINKS[service].href} target="_blank" rel="noopener noreferrer" className="btn-quiet flex-1 h-10 inline-flex items-center justify-center gap-1">{KEY_LINKS[service].label} <span aria-hidden="true">↗</span></a>
            </div>
            {test?.service === service && (
              <p role="status" className={`m-0 mt-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-[12.5px] leading-snug ${test.state === "fail" ? "border-pen bg-pen-tint text-fg" : test.state === "ok" ? "border-ok bg-[#E9F5EE] text-fg" : "border-line-strong bg-sunken text-fg-soft"}`}>
                {test.state === "fail" ? <><b>Didn&apos;t work:</b> {test.text}</> : test.text}
              </p>
            )}
            {service !== "horde" && <p className="m-0 mt-2 text-[11.5px] text-fg-muted">Shared with your chat connection: changing it here changes it there too.</p>}

            {service === "horde" && (
              <div className="mt-3.5 pt-3.5 border-t border-line">
                <div className="flex items-baseline gap-2">
                  <span className="flex-1 text-[13.5px] font-semibold text-fg">Painters</span>
                  <span className="text-[12px] text-fg-muted">{settings.hordeWorkers.length} of up to {MAX_HORDE_WORKERS} picked</span>
                </div>
                <div className="mt-2">
                  <Segment
                    label="Painters"
                    value={onlyChosen ? "chosen" : "any"}
                    options={[{ id: "any", label: "Any painter" }, { id: "chosen", label: "Only these" }]}
                    onChange={(v) => {
                      if (v === "chosen" && settings.hordeWorkers.length === 0) setChoosing(true);
                      else tools.setSettings({ hordeOnlyChosen: v === "chosen" });
                    }}
                  />
                </div>
                {settings.hordeWorkers.length > 0 && (
                  <ul className={`m-0 mt-2.5 p-0 list-none flex flex-col gap-1.5 ${onlyChosen ? "" : "opacity-60"}`}>
                    {settings.hordeWorkers.map((ref) => {
                      const live = workers?.find((w) => w.id === ref.id);
                      const ready = live ? workerReady(live) : false;
                      return (
                        <li key={ref.id} className="flex items-center gap-2 text-[13px]">
                          <span aria-hidden="true" className={`w-2 h-2 rounded-full flex-shrink-0 ${ready ? "bg-ok" : "bg-line-strong"}`} />
                          <span className="flex-1 min-w-0 truncate">
                            {ref.name}
                            <span className="text-fg-muted"> · {live ? (ready ? live.models.slice(0, 2).join(", ") : "resting") : workers ? "offline" : "checking…"}</span>
                          </span>
                          {live && ready && <span className="text-[12px] text-fg-muted">{speedText(workerSeconds(live, chosenModel))}</span>}
                        </li>
                      );
                    })}
                  </ul>
                )}
                <button onClick={() => setChoosing(true)} className="btn-quiet w-full h-10 mt-2.5">Choose painters</button>
                {onlyChosen && chosenModel && <p className="m-0 mt-1.5 text-[11.5px] text-fg-muted">The model follows your painters: {chosenModel}.</p>}
                {workersError && <p className="m-0 mt-1.5 text-[12px] text-pen">Couldn&apos;t load painters: {workersError}</p>}
              </div>
            )}
          </div>
        </section>

        <section>
          <Label>How many</Label>
          <Segment
            label="How many"
            value={String(settings.count) as "1" | "2" | "4"}
            options={[{ id: "1", label: "1" }, { id: "2", label: "2" }, { id: "4", label: "4" }]}
            onChange={(v) => tools.setSettings({ count: Number(v) as 1 | 2 | 4 })}
          />
        </section>

        {(error || job?.state === "failed") && <p role="alert" className="m-0 text-[13px] leading-snug text-pen">{error ?? job?.error}</p>}

        {images.length > 0 && (
          <section ref={resultsRef} className="scroll-mt-20">
            <Label>Pick one</Label>
            <div className={`grid gap-2.5 ${images.length === 1 ? "grid-cols-1 max-w-[260px] mx-auto w-full" : "grid-cols-2"}`}>
              {images.map((src, i) => (
                <button
                  key={i}
                  onClick={() => setPicked(i)}
                  aria-pressed={i === picked}
                  aria-label={`Picture ${i + 1}${i === picked ? " (picked)" : ""}`}
                  className={`relative aspect-square rounded-2xl overflow-hidden bg-sunken ${i === picked ? "ring-[3px] ring-pen" : ""}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" className="w-full h-full object-cover" />
                  {i === picked && (
                    <span aria-hidden="true" className="absolute top-2 right-2 w-[26px] h-[26px] rounded-full bg-pen text-white flex items-center justify-center">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="m5 12 5 5 9-10" /></svg>
                    </span>
                  )}
                </button>
              ))}
            </div>
            <p className="m-0 mt-2 text-[11.5px] text-fg-muted text-center">Saved square at 512 px, so your browser storage doesn&apos;t fill up.</p>
          </section>
        )}
      </div>

      <div className="fixed left-0 right-0 bottom-0 z-10 bg-page/95 backdrop-blur border-t border-line pt-2.5">
        <div className="mx-auto max-w-[640px] px-5 pb-5">
          <p className={`m-0 mb-2 text-center text-[12px] ${missing && !drawing ? "text-pen" : "text-fg-muted"}`} aria-live="polite">{footNote}</p>
          {drawing && <p className="m-0 -mt-1 mb-2 text-center text-[11.5px] text-fg-muted">You can leave this page. The bell tells you when it&apos;s done.</p>}
          {drawing ? (
            <button onClick={stop} className="btn-quiet w-full h-[50px] text-[15px]">Stop</button>
          ) : images.length > 0 ? (
            <div className="flex gap-2">
              <button onClick={draw} disabled={!!missing} className="btn-quiet flex-1 h-[50px]">Draw again</button>
              <button onClick={() => void use()} disabled={saving} className="btn-pen flex-[2] h-[50px] text-[15px]">{saving ? "Saving…" : "Use this picture"}</button>
            </div>
          ) : (
            <button onClick={draw} disabled={writing || !looks.trim() || !!missing} className="btn-pen w-full h-[50px] text-[15px]">
              Draw {settings.count === 1 ? "a picture" : `${settings.count} pictures`}
            </button>
          )}
        </div>
      </div>

      {choosing && (
        <PainterSheet
          style={settings.style}
          workers={workers}
          error={workersError}
          chosen={settings.hordeWorkers}
          onReload={() => void loadWorkers()}
          onDone={(picked) => {
            tools.setSettings({ hordeWorkers: picked, hordeOnlyChosen: picked.length > 0 });
            setChoosing(false);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </div>
  );
}

/** Pick up to five AI Horde painters, with search and filters. */
function PainterSheet({ style, workers, error, chosen, onReload, onDone, onClose }: {
  style: ImageStyle;
  workers: HordeWorker[] | null;
  error: string | null;
  chosen: HordeWorkerRef[];
  onReload: () => void;
  onDone: (picked: HordeWorkerRef[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<HordeWorkerRef[]>(chosen);
  const [query, setQuery] = useState("");
  const [fits, setFits] = useState(true);
  const [trusted, setTrusted] = useState(false);

  const pickedIds = new Set(picked.map((w) => w.id));
  const q = query.trim().toLowerCase();
  const shown = (workers ?? []).filter(
    (w) =>
      workerReady(w) &&
      (!fits || workerFitsStyle(w, style)) &&
      (!trusted || w.trusted) &&
      (!q || w.name.toLowerCase().includes(q) || w.models.some((m) => m.toLowerCase().includes(q)))
  );
  // Picked painters that went offline stay listed so they can be removed.
  const gone = picked.filter((ref) => !(workers ?? []).some((w) => w.id === ref.id && workerReady(w)));
  const full = picked.length >= MAX_HORDE_WORKERS;

  const toggle = (ref: HordeWorkerRef) =>
    setPicked((prev) => (prev.some((w) => w.id === ref.id) ? prev.filter((w) => w.id !== ref.id) : prev.length >= MAX_HORDE_WORKERS ? prev : [...prev, ref]));

  const chip = (on: boolean) => `h-8 px-3 rounded-full border text-[12.5px] whitespace-nowrap ${on ? "border-fg bg-fg text-page font-semibold" : "border-line-strong bg-raised text-fg-soft"}`;

  return (
    <Sheet label="Choose painters" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="flex-1 m-0 font-story text-[22px] font-medium text-fg">Choose painters</h2>
          <span className="text-[12.5px] text-fg-muted">{picked.length} of {MAX_HORDE_WORKERS}</span>
        </div>
        <p className="m-0 -mt-1.5 text-[12.5px] leading-snug text-fg-muted">AI Horde sends your job only to these. Fewer painters can mean a longer wait.</p>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search painter or model" aria-label="Search painter or model" className={input} />
        <div className="flex gap-1.5 overflow-x-auto">
          <button aria-pressed={fits} onClick={() => setFits(!fits)} className={chip(fits)}>Fits {STYLE_NAMES[style]}</button>
          <button aria-pressed={trusted} onClick={() => setTrusted(!trusted)} className={chip(trusted)}>Trusted only</button>
          <button onClick={onReload} className={chip(false)}>Refresh</button>
        </div>

        <div className="flex flex-col">
          {gone.map((ref) => (
            <WorkerRow key={ref.id} name={ref.name} detail="Offline now" checked onToggle={() => toggle(ref)} />
          ))}
          {workers === null && !error && <p className="m-0 py-4 text-center text-[13px] text-fg-muted">Loading painters…</p>}
          {error && <p className="m-0 py-3 text-[13px] text-pen">Couldn&apos;t load painters: {error}</p>}
          {workers && shown.length === 0 && <p className="m-0 py-4 text-center text-[13px] text-fg-muted">No painter matches. Loosen the filters.</p>}
          {shown.map((w) => {
            const checked = pickedIds.has(w.id);
            return (
              <WorkerRow
                key={w.id}
                name={w.name}
                trusted={w.trusted}
                detail={w.models.length > 2 ? `${w.models.slice(0, 2).join(", ")} +${w.models.length - 2}` : w.models.join(", ")}
                speed={speedText(workerSeconds(w))}
                done={w.fulfilled ? `${w.fulfilled >= 1000 ? `${Math.round(w.fulfilled / 1000)}k` : w.fulfilled} done` : undefined}
                checked={checked}
                disabled={!checked && full}
                onToggle={() => toggle({ id: w.id, name: w.name })}
              />
            );
          })}
        </div>

        <div className="sticky bottom-0 -mx-5 px-5 pt-2 pb-1 bg-page flex gap-2">
          <button onClick={() => setPicked([])} className="btn-quiet flex-1 h-12">Clear</button>
          <button onClick={() => onDone(picked)} className="btn-pen flex-[2] h-12">{picked.length ? `Use ${picked.length} ${picked.length === 1 ? "painter" : "painters"}` : "Use any painter"}</button>
        </div>
      </div>
    </Sheet>
  );
}

function WorkerRow({ name, detail, trusted, speed, done, checked, disabled, onToggle }: {
  name: string;
  detail: string;
  trusted?: boolean;
  speed?: string;
  done?: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className="flex items-center gap-3 py-2.5 border-b border-line text-left disabled:opacity-45"
    >
      <span aria-hidden="true" className={`w-[22px] h-[22px] flex-shrink-0 rounded-md border-[1.5px] flex items-center justify-center ${checked ? "border-fg bg-fg text-page" : "border-line-strong bg-raised"}`}>
        {checked && <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="m5 12 5 5 9-10" /></svg>}
      </span>
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-1.5 text-[14px] font-medium text-fg">
          <span className="truncate">{name}</span>
          {trusted && <span className="flex-shrink-0 font-mono text-[9.5px] font-semibold text-ok border border-ok rounded-full px-1.5">TRUSTED</span>}
        </span>
        <span className="block text-[12px] text-fg-muted truncate">{detail || "No models listed"}</span>
      </span>
      {(speed || done) && (
        <span className="text-right text-[12px] text-fg-muted flex-shrink-0">
          {speed && <span className="block text-fg font-semibold">{speed}</span>}
          {done}
        </span>
      )}
    </button>
  );
}
