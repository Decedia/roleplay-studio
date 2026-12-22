"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Sheet } from "./Sheet";
import { SERVICE_NAMES, STYLE_NAMES, toAvatar, type ImageSettings, type ImageStyle } from "@/lib/image-gen";

/** What the character editor needs to draw portraits; built in Chat.tsx. */
export interface PortraitTools {
  settings: ImageSettings;
  /** Remembers the last style picked. */
  setStyle: (style: ImageStyle) => void;
  /** Turns the description into looks with the chat model. Absent when that's off or no chat service works. */
  writeLooks?: (name: string, description: string, signal: AbortSignal) => Promise<string>;
  draw: (style: ImageStyle, looks: string, signal: AbortSignal, onStatus: (status: string) => void) => Promise<string[]>;
  openSettings: () => void;
}

const SERVICE_HINTS: Record<ImageSettings["service"], string> = {
  horde: "Free · volunteers draw it · 30 s to a few minutes",
  cloudflare: "Free daily neurons · a few seconds",
  google: "Paid Gemini image model",
};

const STYLES: ImageStyle[] = ["anime", "painted", "realistic"];

/** Draw a portrait: looks, style, draw, then pick one. */
export function PortraitSheet({ name, description, tools, onUse, onClose }: {
  name: string;
  description: string;
  tools: PortraitTools;
  onUse: (avatar: string) => void;
  onClose: () => void;
}) {
  const { settings } = tools;
  const [looks, setLooks] = useState(() => (tools.writeLooks ? "" : description.trim().slice(0, 600)));
  const [writing, setWriting] = useState(false);
  const [style, setStyle] = useState<ImageStyle>(settings.style);
  const [status, setStatus] = useState("");
  const [drawing, setDrawing] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [picked, setPicked] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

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
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(`Couldn't write the looks: ${e instanceof Error ? e.message : String(e)}. Write them yourself, or try again.`);
      setLooks((current) => current || description.trim().slice(0, 600));
    } finally {
      if (abortRef.current === controller) setWriting(false);
    }
  }, [writeLooks, name, description]);

  // Write the looks once when the sheet opens; stop any work when it closes.
  useEffect(() => {
    const timer = window.setTimeout(() => void write(), 0);
    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draw = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setDrawing(true);
    setError(null);
    setImages([]);
    setPicked(0);
    try {
      const result = await tools.draw(style, looks, controller.signal, setStatus);
      if (!controller.signal.aborted) setImages(result);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (abortRef.current === controller) {
        setDrawing(false);
        setStatus("");
      }
    }
  };

  const stop = () => {
    abortRef.current?.abort();
    setDrawing(false);
    setStatus("");
  };

  const use = async () => {
    const chosen = images[picked];
    if (!chosen) return;
    setSaving(true);
    try {
      onUse(await toAvatar(chosen));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  const pickStyle = (s: ImageStyle) => {
    setStyle(s);
    tools.setStyle(s);
  };

  const who = name.trim() || "this character";

  if (images.length > 0) {
    return (
      <Sheet label="Pick a portrait" onClose={onClose}>
        <div className="flex flex-col gap-3.5">
          <div className="flex items-baseline gap-2">
            <h2 className="flex-1 m-0 font-story text-[22px] font-medium text-fg">Pick one</h2>
            <span className="text-[12px] text-fg-muted">{STYLE_NAMES[style]} · {SERVICE_NAMES[settings.service]}</span>
          </div>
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
          {error && <p className="m-0 text-[13px] text-pen">{error}</p>}
          <button onClick={use} disabled={saving} className="btn-pen h-[50px] text-[15px]">{saving ? "Saving…" : "Use this picture"}</button>
          <div className="flex gap-2">
            <button onClick={draw} className="btn-quiet flex-1 h-11">Draw {settings.count === 1 ? "another" : `${settings.count} more`}</button>
            <button onClick={() => setImages([])} className="btn-quiet flex-1 h-11">Change looks</button>
          </div>
          <p className="m-0 text-[11.5px] text-fg-muted text-center">Saved square at 512 px, so your browser storage doesn&apos;t fill up.</p>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet label="Draw a portrait" onClose={onClose}>
      <div className="flex flex-col gap-3.5">
        <h2 className="m-0 font-story text-[22px] font-medium text-fg">Draw a portrait</h2>

        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-fg">How {who} looks</span>
          <textarea
            value={looks}
            onChange={(e) => setLooks(e.target.value)}
            rows={4}
            disabled={writing}
            placeholder={writing ? "Writing from the description…" : "Age, face, hair, clothes, backdrop"}
            className="w-full rounded-xl border border-line-strong bg-raised px-3 py-2.5 text-[14px] leading-relaxed text-fg placeholder-fg-muted resize-y focus:outline-none focus:border-you disabled:opacity-70"
          />
        </label>
        <div className="flex items-center gap-2 -mt-2 text-[12px] text-fg-muted">
          <span className="flex-1">{tools.writeLooks ? (writing ? "Your chat model is writing this…" : "Written from the description by your chat model. Edit freely.") : "From the description. Edit freely."}</span>
          {tools.writeLooks && (
            <button onClick={() => void write()} disabled={writing || drawing} className="text-pen font-semibold text-[12.5px] py-1.5 disabled:opacity-50">Write again</button>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-fg">Style</span>
          <div role="radiogroup" aria-label="Style" className="flex gap-1 rounded-xl bg-sunken p-1">
            {STYLES.map((s) => (
              <button
                key={s}
                role="radio"
                aria-checked={style === s}
                onClick={() => pickStyle(s)}
                className={`flex-1 h-10 rounded-lg text-[13.5px] transition-colors ${style === s ? "bg-raised text-fg font-semibold shadow-sm" : "text-fg-muted hover:text-fg"}`}
              >
                {STYLE_NAMES[s]}
              </button>
            ))}
          </div>
        </div>

        <button onClick={tools.openSettings} className="min-h-[56px] rounded-[14px] border border-line bg-raised px-3 py-2 flex items-center gap-2.5 text-left hover:bg-sunken/60">
          <span className="flex-1 min-w-0">
            <span className="block text-[14.5px] font-medium text-fg">{SERVICE_NAMES[settings.service]}</span>
            <span className="block text-[12px] text-fg-muted">{SERVICE_HINTS[settings.service]}</span>
          </span>
          <span className="text-[13px] font-semibold text-pen">Change</span>
        </button>

        {error && <p role="alert" className="m-0 text-[13px] leading-snug text-pen">{error}</p>}
        {drawing ? (
          <div className="flex items-center gap-3">
            <span className="flex-1 text-[13.5px] text-fg-soft" aria-live="polite">{status || "Drawing…"}</span>
            <button onClick={stop} className="btn-quiet h-11 px-4">Stop</button>
          </div>
        ) : (
          <button onClick={draw} disabled={writing || !looks.trim()} className="btn-pen h-[50px] text-[15px]">
            Draw {settings.count === 1 ? "a picture" : `${settings.count} pictures`}
          </button>
        )}
      </div>
    </Sheet>
  );
}
