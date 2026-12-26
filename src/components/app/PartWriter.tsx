"use client";

import { useRef, useState } from "react";
import type { Character, CharacterPart } from "@/lib/types";
import { Sheet } from "./Sheet";

export interface WrittenPart {
  name: string;
  group: string;
  text: string;
}

/** Writes a part with the chat model; `change` asks for a new version of the last one. */
export type WritePart = (
  characterId: string,
  ask: string,
  signal: AbortSignal,
  change?: { previous: WrittenPart; request: string },
  /** The card as edited, when it may not be saved yet (the character editor). */
  draft?: Character
) => Promise<WrittenPart>;

interface PartWriterProps {
  characterId: string;
  name: string;
  /** Groups the card already has, offered as quick picks. */
  groups: string[];
  write: WritePart;
  onAdd: (part: CharacterPart) => void;
  onClose: () => void;
}

const field = "w-full rounded-xl border border-line-strong bg-raised px-3.5 py-3 text-[15px] leading-relaxed text-fg placeholder-fg-muted focus:outline-none focus:border-you";

/** "Write it for me": a short ask becomes a named part the player can edit before adding. */
export function PartWriter({ characterId, name, groups, write, onAdd, onClose }: PartWriterProps) {
  const [ask, setAsk] = useState("");
  const [result, setResult] = useState<WrittenPart | null>(null);
  const [changeAsk, setChangeAsk] = useState("");
  const [askingChange, setAskingChange] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const firstName = name.trim().split(/\s+/)[0] || "them";

  const run = async (change?: { previous: WrittenPart; request: string }) => {
    if (!ask.trim() || busy) return;
    const c = new AbortController();
    controller.current = c;
    setBusy(true);
    setError(null);
    try {
      const written = await write(characterId, ask.trim(), c.signal, change);
      if (c.signal.aborted) return;
      // A group the player typed or picked wins over the model's guess.
      setResult((prev) => ({ ...written, group: prev?.group && change ? prev.group : written.group }));
      setAskingChange(false);
      setChangeAsk("");
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (controller.current === c) setBusy(false);
    }
  };

  const close = () => {
    controller.current?.abort();
    onClose();
  };

  const add = () => {
    if (!result || !result.text.trim()) return;
    onAdd({
      id: crypto.randomUUID(),
      name: result.name.trim() || "New part",
      text: result.text.trim(),
      group: result.group.trim() || undefined,
    });
    onClose();
  };

  return (
    <Sheet label={`New part for ${firstName}`} onClose={close}>
      <h3 className="m-0 mb-3 font-story text-[22px] font-medium text-fg">New part for {firstName}</h3>
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-[14px] font-semibold text-fg">What should it add?</span>
          <textarea
            value={ask}
            onChange={(e) => setAsk(e.target.value)}
            rows={2}
            autoFocus
            placeholder="she's a widow, her husband drowned last winter"
            className={`${field} resize-y`}
          />
        </label>

        {!result && (
          <button type="button" onClick={() => run()} disabled={!ask.trim() || busy} className="btn-pen h-12">
            {busy ? "Writing…" : "Write it"}
          </button>
        )}

        {result && (
          <>
            <div className="flex gap-3">
              <label className="flex-1 min-w-0 flex flex-col gap-1.5">
                <span className="text-[14px] font-semibold text-fg">Name</span>
                <input value={result.name} onChange={(e) => setResult({ ...result, name: e.target.value })} className={field} />
              </label>
              <label className="flex-1 min-w-0 flex flex-col gap-1.5">
                <span className="text-[14px] font-semibold text-fg">Group</span>
                <input value={result.group} onChange={(e) => setResult({ ...result, group: e.target.value })} placeholder="None: on or off" className={field} list="part-writer-groups" />
                <datalist id="part-writer-groups">
                  {groups.map((g) => <option key={g} value={g} />)}
                </datalist>
              </label>
            </div>
            <p className="m-0 -mt-2 text-[12.5px] text-fg-muted">Parts in the same group are pick-one, like Married or Widow. Leave it empty for a part you turn on or off.</p>
            <label className="flex flex-col gap-1.5">
              <span className="label-mono text-pen">Written · edit freely</span>
              <textarea value={result.text} onChange={(e) => setResult({ ...result, text: e.target.value })} rows={6} className={`${field} resize-y`} />
            </label>
            {askingChange ? (
              <div className="flex gap-2">
                <input
                  value={changeAsk}
                  onChange={(e) => setChangeAsk(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && changeAsk.trim()) run({ previous: result, request: changeAsk.trim() }); }}
                  placeholder="make it sadder, she has a son"
                  aria-label="What to change"
                  autoFocus
                  className={`${field} flex-1 min-w-0`}
                />
                <button type="button" onClick={() => run({ previous: result, request: changeAsk.trim() })} disabled={!changeAsk.trim() || busy} className="btn-quiet h-12">
                  {busy ? "…" : "Change"}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setAskingChange(true)} disabled={busy} className="btn-quiet h-11">Ask for a change</button>
                <button type="button" onClick={() => run()} disabled={busy} className="btn-quiet h-11">{busy ? "Writing…" : "Write again"}</button>
              </div>
            )}
            <button type="button" onClick={add} disabled={busy || !result.text.trim()} className="btn-pen h-12">Add to {firstName}</button>
          </>
        )}
        {error && <p className="m-0 text-[13px] text-pen">{error}</p>}
      </div>
    </Sheet>
  );
}
