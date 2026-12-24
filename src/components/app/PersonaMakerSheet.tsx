"use client";

import { useRef, useState } from "react";
import type { Character } from "@/lib/types";
import { RELATIONS, type PersonaDraft, type PersonaRequest } from "@/lib/persona-maker";
import { Sheet } from "./Sheet";

const field = "w-full rounded-xl border border-line-strong bg-raised px-3.5 py-3 text-[15px] leading-relaxed text-fg placeholder:text-fg-muted focus:outline-none focus:border-you";

interface PersonaMakerSheetProps {
  character: Character;
  /** Asks the connected model; throws a readable message on failure. */
  generate: (request: PersonaRequest, signal: AbortSignal) => Promise<PersonaDraft>;
  /** Saves and returns the new persona's id. */
  onSave: (draft: PersonaDraft) => string;
  onStartScene: (personaId: string) => void;
  onClose: () => void;
}

/** "Make a persona for X": who you are to them, then an AI draft you can edit and save. */
export function PersonaMakerSheet({ character, generate, onSave, onStartScene, onClose }: PersonaMakerSheetProps) {
  const [relation, setRelation] = useState<string>(RELATIONS[0]);
  const [ownRelation, setOwnRelation] = useState("");
  const [name, setName] = useState("");
  const [ideas, setIdeas] = useState("");
  const [draft, setDraft] = useState<PersonaDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; name: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const isOwn = relation === "own";

  const run = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    try {
      const result = await generate({ relation: isOwn ? ownRelation.trim() : relation, name, ideas }, controller.signal);
      if (!controller.signal.aborted) setDraft(result);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setBusy(false);
      }
    }
  };

  const close = () => {
    abortRef.current?.abort();
    onClose();
  };

  const canAsk = !busy && (!isOwn || ownRelation.trim().length > 0);

  return (
    <Sheet label={`Make a persona for ${character.name}`} onClose={close}>
      <div className="label-mono mb-1">New persona</div>
      <h2 className="m-0 font-story text-[22px] font-medium text-fg">Who are you to {character.name}?</h2>

      {saved ? (
        <div className="flex flex-col gap-3 mt-3">
          <p className="m-0 text-[15px] text-fg-soft">{saved.name} is saved on the You page and connected to {character.name}.</p>
          <button onClick={() => onStartScene(saved.id)} className="btn-pen w-full h-12 text-[15px]">Start a scene as {saved.name}</button>
          <button onClick={close} className="btn-quiet w-full h-11">Done</button>
        </div>
      ) : !draft ? (
        <div className="flex flex-col gap-4 mt-3">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`Who you are to ${character.name}`}>
            {[...RELATIONS, "own"].map((r) => {
              const on = relation === r;
              return (
                <button
                  key={r}
                  role="radio"
                  aria-checked={on}
                  onClick={() => setRelation(r)}
                  className={`h-9 px-3.5 rounded-full text-[14px] transition-colors ${on ? "bg-fg text-page font-medium" : "border border-line-strong bg-raised text-fg hover:bg-sunken"}`}
                >
                  {r === "own" ? "Something else" : r}
                </button>
              );
            })}
          </div>
          {isOwn && (
            <input value={ownRelation} onChange={(e) => setOwnRelation(e.target.value)} className={field} placeholder="e.g. the bodyguard she hired last week" autoFocus />
          )}
          <label className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between">
              <span className="text-[14px] font-semibold text-fg">Name</span>
              <span className="text-[12.5px] text-fg-muted">Optional</span>
            </span>
            <input value={name} onChange={(e) => setName(e.target.value)} className={field} placeholder="Leave empty and the AI picks one" />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between">
              <span className="text-[14px] font-semibold text-fg">Anything else?</span>
              <span className="text-[12.5px] text-fg-muted">Optional</span>
            </span>
            <textarea value={ideas} onChange={(e) => setIdeas(e.target.value)} rows={3} className={`${field} resize-y`} placeholder="Looks, job, a secret, how you met..." />
          </label>
          {error && <p role="alert" className="m-0 rounded-xl border border-pen-line bg-pen-tint px-3.5 py-2.5 text-[14px] text-pen">{error}</p>}
          <button onClick={() => void run()} disabled={!canAsk} className="btn-pen w-full h-12 text-[15px]">
            {busy ? "Writing your persona..." : "Write my persona"}
          </button>
          <p className="m-0 -mt-2 text-[12.5px] text-fg-muted text-center">Uses your connected model and {character.name}&apos;s card.</p>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4 mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.name.trim()) return;
            const id = onSave({ name: draft.name.trim(), description: draft.description.trim(), relationship: draft.relationship.trim() });
            setSaved({ id, name: draft.name.trim() });
          }}
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-[14px] font-semibold text-fg">Name</span>
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={field} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[14px] font-semibold text-fg">Who you are</span>
            <textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} rows={6} className={`${field} resize-y`} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between">
              <span className="text-[14px] font-semibold text-fg">You and {character.name}</span>
              <span className="text-[12.5px] text-fg-muted">{character.name} knows this</span>
            </span>
            <textarea value={draft.relationship} onChange={(e) => setDraft({ ...draft, relationship: e.target.value })} rows={5} className={`${field} resize-y`} />
          </label>
          {error && <p role="alert" className="m-0 rounded-xl border border-pen-line bg-pen-tint px-3.5 py-2.5 text-[14px] text-pen">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => void run()} disabled={busy} className="btn-quiet h-12 flex-1">
              {busy ? "Writing..." : "Try again"}
            </button>
            <button type="submit" disabled={busy || !draft.name.trim()} className="btn-pen h-12 flex-[2] text-[15px]">Save persona</button>
          </div>
          <button type="button" onClick={() => setDraft(null)} disabled={busy} className="self-center text-[13.5px] font-medium text-fg-soft hover:text-fg">Change my answers</button>
        </form>
      )}
    </Sheet>
  );
}
