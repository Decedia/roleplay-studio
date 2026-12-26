"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Character, CharacterBookEntry, CharacterPart } from "@/lib/types";
import { exportToSillyTavern } from "@/lib/character-import";
import { ScriptText } from "@/components/chat/components/ScriptText";
import { Avatar } from "./Avatar";
import { PortraitStudio, type PortraitTools } from "./PortraitStudio";
import { toAvatar } from "@/lib/image-gen";
import { partGroups } from "@/lib/card-parts";
import { PartWriter, type WritePart } from "./PartWriter";

export type EditorTab = Tab;
type Tab = "basics" | "voice" | "parts" | "openings" | "lorebook" | "advanced";
const TABS: { id: Tab; label: string }[] = [
  { id: "basics", label: "Basics" },
  { id: "voice", label: "Voice" },
  { id: "parts", label: "Parts" },
  { id: "openings", label: "Openings" },
  { id: "lorebook", label: "Lorebook" },
  { id: "advanced", label: "Advanced" },
];

interface CharacterEditorProps {
  /** The saved character, or a draft for a new one (e.g. from Maker). */
  initial: Character;
  /** False until the character exists in the cast. */
  isSaved: boolean;
  onSave: (character: Character) => void;
  onBack: () => void;
  onPlay: (character: Character) => void;
  /** Portrait drawing (the Portrait studio page). */
  portrait?: PortraitTools;
  /** Open with the Portrait studio showing (from the Activity list). */
  openPortrait?: boolean;
  /** Writes a card part with the chat model; unset when no model is connected. */
  writePart?: WritePart;
  /** Open on this tab (e.g. Parts, from "Add a part"). */
  initialTab?: Tab;
}

const field = "w-full rounded-xl border border-line-strong bg-raised px-3.5 py-3 text-[15px] leading-relaxed text-fg placeholder-fg-muted focus:outline-none focus:border-you";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[14px] font-semibold text-fg">{label}</span>
        {hint && <span className="text-[12.5px] text-fg-muted text-right">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function Area({ value, onChange, rows = 4, placeholder, mono }: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; mono?: boolean }) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={rows}
      placeholder={placeholder}
      className={`${field} resize-y ${mono ? "font-mono text-[13.5px]" : ""}`}
    />
  );
}

/** First line the character says in the example dialogue, for the Voice preview. */
function sampleLine(mesExample: string, name: string): string {
  for (const raw of mesExample.split("\n")) {
    const m = raw.match(/^\s*(\{\{char\}\}|[^:{}\n]{1,40}):\s*(.+)$/i);
    if (m && (m[1].toLowerCase() === "{{char}}" || m[1].trim().toLowerCase() === name.toLowerCase())) return m[2].trim();
  }
  return "";
}

const TRASH = <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>;

export function CharacterEditor({ initial, isSaved, onSave, onBack, onPlay, portrait, openPortrait = false, writePart, initialTab = "basics" }: CharacterEditorProps) {
  const [draft, setDraft] = useState<Character>(initial);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [writingPart, setWritingPart] = useState(false);
  const [tagText, setTagText] = useState((initial.tags ?? []).join(", "));
  const [savedAt, setSavedAt] = useState<number | null>(() => (isSaved ? Date.now() : null));
  const [dirty, setDirty] = useState(false);
  const [showPortrait, setShowPortrait] = useState(openPortrait);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  const canSave = draft.name.trim().length > 0;

  // Autosave: half a second after the last change, once the character has a name.
  useEffect(() => {
    if (!dirty || !canSave) return;
    const timer = setTimeout(() => {
      onSaveRef.current({ ...draft, name: draft.name.trim() });
      setSavedAt(Date.now());
      setDirty(false);
    }, 500);
    return () => clearTimeout(timer);
  }, [draft, dirty, canSave]);

  const update = (patch: Partial<Character>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };

  const greetings = draft.alternateGreetings ?? [];
  const entries = draft.characterBook?.entries ?? [];
  const setEntries = (next: CharacterBookEntry[]) =>
    update({ characterBook: next.length ? { ...(draft.characterBook ?? {}), entries: next } : undefined });
  const updateEntry = (index: number, patch: Partial<CharacterBookEntry>) =>
    setEntries(entries.map((e, i) => (i === index ? { ...e, ...patch } : e)));

  const parts = draft.parts ?? [];
  const setParts = (next: CharacterPart[]) => update({ parts: next.length ? next : undefined });
  const updatePart = (id: string, patch: Partial<CharacterPart>) => setParts(parts.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const groupOf = (part: CharacterPart) => part.group?.trim().toLowerCase() || "";
  // In a group only one part starts on, so marking one clears the others.
  const setPartOn = (part: CharacterPart, on: boolean) => {
    const group = groupOf(part);
    setParts(parts.map((p) => (p.id === part.id ? { ...p, on: on || undefined } : on && group && groupOf(p) === group ? { ...p, on: undefined } : p)));
  };
  const groupNames = partGroups(draft).map((g) => g.name).filter(Boolean);

  // Uploads are shrunk like drawn portraits: full-size photos fill browser storage.
  const pickImage = (file: File | undefined) => {
    if (!file) return;
    setImageError(null);
    const reader = new FileReader();
    reader.onload = () => {
      toAvatar(reader.result as string)
        .then((avatar) => update({ avatar }))
        .catch((e) => setImageError(e instanceof Error ? e.message : String(e)));
    };
    reader.readAsDataURL(file);
  };

  const exportCard = () => {
    const blob = new Blob([exportToSillyTavern(draft)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${draft.name.trim().replace(/[^\w\- ]+/g, "").replace(/\s+/g, "_") || "character"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const status = !canSave
    ? "Add a name to save"
    : dirty
    ? "Saving…"
    : savedAt
    ? "Saved to your cast"
    : "";

  const sample = sampleLine(draft.mesExample ?? "", draft.name);
  const firstName = draft.name.trim().split(/\s+/)[0] || "them";

  return (
    <div className="min-h-full flex flex-col">
      <header className="sticky top-0 z-40 bg-page/95 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-[760px] px-3 sm:px-5 pt-3 flex items-center gap-1">
          <button onClick={onBack} className="w-11 h-11 rounded-xl flex items-center justify-center text-fg-soft hover:bg-sunken" aria-label="Back">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6" /></svg>
          </button>
          <h1 className="flex-1 min-w-0 m-0 font-story text-[24px] font-medium text-fg truncate">{draft.name.trim() || "New character"}</h1>
          <button onClick={() => onPlay(draft)} disabled={!canSave} className="btn-quiet h-11">Play</button>
        </div>
        <div role="tablist" aria-label="Character sections" className="mx-auto max-w-[760px] px-4 sm:px-6 flex gap-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`h-11 flex-shrink-0 border-b-2 text-[14px] transition-colors ${tab === t.id ? "border-pen text-fg font-semibold" : "border-transparent text-fg-muted hover:text-fg"}`}
            >
              {t.label}
              {t.id === "parts" && parts.length > 0 && <span className="ml-1 font-mono text-[11px] text-fg-muted">{parts.length}</span>}
              {t.id === "lorebook" && entries.length > 0 && <span className="ml-1 font-mono text-[11px] text-fg-muted">{entries.length}</span>}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 mx-auto w-full max-w-[760px] px-5 sm:px-6 pt-5 pb-24 flex flex-col gap-5" role="tabpanel">
        {tab === "basics" && (
          <>
            <div className="flex gap-4 items-start">
              <div className="flex flex-col items-center gap-2">
                <Avatar name={draft.name || "?"} src={draft.avatar} size={84} />
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0])} />
              </div>
              <div className="flex-1 min-w-0">
                <Field label="Name">
                  <input value={draft.name} onChange={(e) => update({ name: e.target.value })} placeholder="e.g. Mira Vance" className={field} autoFocus={!isSaved} />
                </Field>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 -mt-2">
              <button onClick={() => fileRef.current?.click()} className="btn-quiet">{draft.avatar ? "Change picture" : "Add picture"}</button>
              {draft.avatar && <button onClick={() => update({ avatar: undefined })} className="btn-quiet">Remove</button>}
              {portrait && (
                <button onClick={() => setShowPortrait(true)} disabled={!draft.description.trim()} className="btn-quiet" title={draft.description.trim() ? "Draw a portrait from the description" : "Write a description first"}>
                  Draw portrait
                </button>
              )}
            </div>
            {imageError && <p className="m-0 -mt-2 text-[13px] text-pen">{imageError}</p>}
            {showPortrait && portrait && (
              <PortraitStudio
                characterId={draft.id}
                name={draft.name}
                description={draft.description}
                tools={portrait}
                onUse={(avatar) => update({ avatar })}
                onClose={() => setShowPortrait(false)}
              />
            )}
            <Field label="Description" hint="Looks, personality, background">
              <Area value={draft.description} onChange={(v) => update({ description: v })} rows={6} placeholder="Who they are and how they act. {{char}} is their name, {{user}} is you." />
            </Field>
            <Field label="Scenario" hint="Where stories start">
              <Area value={draft.scenario ?? ""} onChange={(v) => update({ scenario: v || undefined })} rows={3} placeholder="Harbour office, night. A letter must reach a ship before midnight." />
            </Field>
            <Field label="Tags" hint="Comma separated, for Cast filters">
              <input
                value={tagText}
                onChange={(e) => {
                  setTagText(e.target.value);
                  const tags = e.target.value.split(",").map((t) => t.trim()).filter(Boolean);
                  update({ tags: tags.length ? tags : undefined });
                }}
                placeholder="noir, harbour"
                className={field}
              />
            </Field>
          </>
        )}

        {tab === "voice" && (
          <>
            <p className="m-0 text-[14px] text-fg-muted">Example lines teach the model how {firstName} talks. Write a few exchanges in the form <span className="font-mono text-[13px]">{"{{char}}: line"}</span> and <span className="font-mono text-[13px]">{"{{user}}: line"}</span>.</p>
            <Field label="Example dialogue">
              <Area value={draft.mesExample ?? ""} onChange={(v) => update({ mesExample: v || undefined })} rows={9} mono placeholder={'{{user}}: Whose seal is this?\n{{char}}: *She snatches it back.* "Ask me again and I\'ll forget I like you."'} />
            </Field>
            {sample && (
              <div className="rounded-2xl border border-line bg-raised px-4 py-3.5">
                <div className="label-mono mb-2">How {firstName} sounds</div>
                <ScriptText content={sample.replace(/\{\{char\}\}/gi, draft.name).replace(/\{\{user\}\}/gi, "you")} speaker={draft.name} mainCharacter={draft.name} />
              </div>
            )}
          </>
        )}

        {tab === "parts" && (
          <>
            <p className="m-0 text-[14px] text-fg-muted">Parts are extra facts you turn on per story, in New scene or the story panel. Parts in the same group are pick-one, like Married or Widow. The ones marked on start every new story.</p>
            {partGroups(draft).map((group) => (
              <section key={group.name.toLowerCase() || "loose"} className="flex flex-col gap-2.5">
                <h2 className="m-0 label-mono">{group.name ? `${group.name} · pick one` : "On or off"}</h2>
                {group.parts.map((part) => (
                  <div key={part.id} className="rounded-2xl border border-line bg-raised p-4 flex flex-col gap-3">
                    <div className="flex items-center gap-2">
                      <input
                        value={part.name}
                        onChange={(e) => updatePart(part.id, { name: e.target.value })}
                        placeholder="Part name"
                        aria-label="Part name"
                        className="flex-1 min-w-0 bg-transparent font-story text-[18px] text-fg placeholder-fg-muted focus:outline-none"
                      />
                      <label className="flex items-center gap-2 text-[13px] text-fg-muted">
                        <input type="checkbox" checked={Boolean(part.on)} onChange={(e) => setPartOn(part, e.target.checked)} className="w-4 h-4 accent-pen" />
                        {group.name ? "Default" : "On at start"}
                      </label>
                      <button onClick={() => setParts(parts.filter((p) => p.id !== part.id))} className="w-9 h-9 rounded-lg flex items-center justify-center text-pen hover:bg-sunken" aria-label={`Delete ${part.name || "part"}`}>{TRASH}</button>
                    </div>
                    <Area value={part.text} onChange={(v) => updatePart(part.id, { text: v })} rows={3} placeholder={`What's true about ${firstName} when this is on.`} />
                    <label className="flex items-center gap-2">
                      <span className="text-[13px] text-fg-muted flex-shrink-0">Group</span>
                      <input
                        // Saved on leaving the field: regrouping while typing would move the card under your finger.
                        key={`${part.id}-${part.group ?? ""}`}
                        defaultValue={part.group ?? ""}
                        onBlur={(e) => {
                          const next = e.target.value.trim() || undefined;
                          if (next !== part.group) updatePart(part.id, { group: next, on: undefined });
                        }}
                        placeholder="None: on or off"
                        list="card-part-groups"
                        className="flex-1 min-w-0 h-9 rounded-lg border border-line bg-page px-2.5 text-[14px] text-fg placeholder-fg-muted focus:outline-none focus:border-you"
                      />
                    </label>
                  </div>
                ))}
              </section>
            ))}
            <datalist id="card-part-groups">
              {groupNames.map((g) => <option key={g} value={g} />)}
            </datalist>
            <div className="rounded-2xl border border-dashed border-line-strong p-4 flex flex-col gap-3">
              <span className="label-mono">New part</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setWritingPart(true)}
                  disabled={!writePart || !draft.name.trim()}
                  title={writePart ? undefined : "Connect a model first"}
                  className="h-11 rounded-xl bg-fg text-page text-[14px] font-semibold disabled:opacity-40"
                >
                  ✎ Write it for me
                </button>
                <button onClick={() => setParts([...parts, { id: crypto.randomUUID(), name: "", text: "" }])} className="btn-quiet h-11">I&apos;ll write it</button>
              </div>
            </div>
            {writingPart && writePart && (
              <PartWriter
                characterId={draft.id}
                name={draft.name}
                groups={groupNames}
                write={(_, ask, signal, change) => writePart(draft.id, ask, signal, change, draft)}
                onAdd={(part) => setParts([...parts, part])}
                onClose={() => setWritingPart(false)}
              />
            )}
          </>
        )}

        {tab === "openings" && (
          <>
            <p className="m-0 text-[14px] text-fg-muted">The first line of a new story. Add more openings to choose between them in New scene.</p>
            <Field label="Opening 1">
              <Area value={draft.firstMessage} onChange={(v) => update({ firstMessage: v })} rows={5} placeholder={'*The harbour office smells of tar.* "You\'re late, {{user}}."'} />
            </Field>
            {greetings.map((g, i) => (
              <div key={i} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-semibold text-fg">Opening {i + 2}</span>
                  <button onClick={() => update({ alternateGreetings: greetings.filter((_, j) => j !== i) })} className="w-9 h-9 rounded-lg flex items-center justify-center text-pen hover:bg-sunken" aria-label={`Remove opening ${i + 2}`}>{TRASH}</button>
                </div>
                <Area value={g} onChange={(v) => update({ alternateGreetings: greetings.map((x, j) => (j === i ? v : x)) })} rows={4} />
              </div>
            ))}
            <button onClick={() => update({ alternateGreetings: [...greetings, ""] })} className="btn-quiet self-start">+ Add opening</button>
          </>
        )}

        {tab === "lorebook" && (
          <>
            <p className="m-0 text-[14px] text-fg-muted">Facts the model only sees when a keyword comes up in the last few lines. Good for places, people and history that would crowd the description.</p>
            {entries.map((entry, i) => (
              <section key={entry.id ?? i} className="rounded-2xl border border-line bg-raised p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <input
                    value={entry.name ?? ""}
                    onChange={(e) => updateEntry(i, { name: e.target.value || undefined })}
                    placeholder={`Entry ${i + 1}`}
                    aria-label="Entry name"
                    className="flex-1 min-w-0 bg-transparent font-story text-[18px] text-fg placeholder-fg-muted focus:outline-none"
                  />
                  <label className="flex items-center gap-2 text-[13px] text-fg-muted">
                    <input type="checkbox" checked={entry.enabled} onChange={(e) => updateEntry(i, { enabled: e.target.checked })} className="w-4 h-4 accent-pen" />
                    On
                  </label>
                  <button onClick={() => setEntries(entries.filter((_, j) => j !== i))} className="w-9 h-9 rounded-lg flex items-center justify-center text-pen hover:bg-sunken" aria-label="Delete entry">{TRASH}</button>
                </div>
                <Field label="Keywords" hint="Comma separated">
                  <input
                    defaultValue={entry.keys.join(", ")}
                    onChange={(e) => updateEntry(i, { keys: e.target.value.split(",").map((k) => k.trim()).filter(Boolean) })}
                    placeholder="docks, harbour"
                    className={field}
                  />
                </Field>
                <Field label="What the model learns">
                  <Area value={entry.content} onChange={(v) => updateEntry(i, { content: v })} rows={3} />
                </Field>
                <label className="flex items-center gap-2 text-[13px] text-fg-muted">
                  <input type="checkbox" checked={Boolean(entry.constant)} onChange={(e) => updateEntry(i, { constant: e.target.checked || undefined })} className="w-4 h-4 accent-pen" />
                  Always include, even without a keyword
                </label>
              </section>
            ))}
            <button
              onClick={() => setEntries([...entries, { id: Math.max(-1, ...entries.map((e) => e.id ?? 0)) + 1, keys: [], content: "", enabled: true, insertionOrder: entries.length }])}
              className="btn-quiet self-start"
            >
              + Add entry
            </button>
          </>
        )}

        {tab === "advanced" && (
          <>
            <Field label="System prompt" hint="Replaces the default 'You are …' prompt">
              <Area value={draft.systemPrompt ?? ""} onChange={(v) => update({ systemPrompt: v || undefined })} rows={5} mono />
            </Field>
            <Field label="After-history note" hint="Sent after the chat, every reply">
              <Area value={draft.postHistoryInstructions ?? ""} onChange={(v) => update({ postHistoryInstructions: v || undefined })} rows={3} mono />
            </Field>
            <Field label="Creator notes" hint="For you; not sent to the model">
              <Area value={draft.creatorNotes ?? ""} onChange={(v) => update({ creatorNotes: v || undefined })} rows={3} />
            </Field>
          </>
        )}
      </div>

      <footer className="fixed bottom-0 left-0 right-0 z-40 bg-page border-t border-line">
        <div className="mx-auto max-w-[760px] px-5 sm:px-6 py-3 flex items-center gap-3">
          <span className="flex-1 text-[13px] text-fg-muted" aria-live="polite">{status}</span>
          <button onClick={exportCard} disabled={!canSave} className="btn-quiet">Export card</button>
        </div>
      </footer>
    </div>
  );
}
