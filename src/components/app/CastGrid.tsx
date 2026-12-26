"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { Character } from "@/lib/types";
import { avatarColor } from "./Avatar";
import { Sheet, SheetRow } from "./Sheet";
import { PersonaMakerSheet } from "./PersonaMakerSheet";
import type { PersonaDraft, PersonaRequest } from "@/lib/persona-maker";
import { ActivityBell } from "./Activity";

type SortOrder = "added" | "lastChat" | "name";

interface CastGridProps {
  characters: Character[];
  /** Last time each character was in a story, by id. */
  lastPlayed: Record<string, number>;
  sortOrder: SortOrder;
  onSortOrder: (order: SortOrder) => void;
  onCreate: () => void;
  onImport: () => void;
  onStartScene: (character: Character) => void;
  onEdit: (character: Character) => void;
  onDelete: (character: Character) => void;
  generatePersona: (character: Character, request: PersonaRequest, signal: AbortSignal) => Promise<PersonaDraft>;
  /** Saves a persona made for this character and returns its id. */
  onSavePersona: (character: Character, draft: PersonaDraft) => string;
  onStartSceneAs: (character: Character, personaId: string) => void;
  /** Opens the part writer for this character ("Add a part"). */
  onAddPart?: (character: Character) => void;
  /** Import result or error, shown above the grid. */
  notice?: ReactNode;
}

const SORT_LABEL: Record<SortOrder, string> = { lastChat: "Last played", added: "Newest", name: "Name" };

function plain(text: string, name: string): string {
  return text.replace(/\{\{char\}\}/gi, name).replace(/\{\{user\}\}/gi, "you").replace(/[*_"]/g, "").replace(/\s+/g, " ").trim();
}

export function CastGrid({ characters, lastPlayed, sortOrder, onSortOrder, onCreate, onImport, onStartScene, onEdit, onDelete, generatePersona, onSavePersona, onStartSceneAs, onAddPart, notice }: CastGridProps) {
  const [personaFor, setPersonaFor] = useState<Character | null>(null);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<Character | null>(null);

  // Most used tags first, so the chips are useful filters.
  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of characters) for (const t of c.tags ?? []) {
      const key = t.trim().toLowerCase();
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12).map(([t]) => t);
  }, [characters]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return characters
      .filter((c) => !tag || (c.tags ?? []).some((t) => t.trim().toLowerCase() === tag))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.tags ?? []).some((t) => t.toLowerCase().includes(q)) || c.description.toLowerCase().includes(q))
      .sort((a, b) => {
        if (sortOrder === "name") return a.name.localeCompare(b.name);
        if (sortOrder === "lastChat") return (lastPlayed[b.id] ?? 0) - (lastPlayed[a.id] ?? 0);
        return (b.createdAt ?? 0) - (a.createdAt ?? 0);
      });
  }, [characters, query, tag, sortOrder, lastPlayed]);

  const chip = (label: string, on: boolean, onClick: () => void) => (
    <button
      key={label}
      onClick={onClick}
      aria-pressed={on}
      className={`h-9 px-4 rounded-full text-[14px] whitespace-nowrap flex-shrink-0 transition-colors ${
        on ? "bg-fg text-page font-medium" : "border border-line-strong bg-raised text-fg hover:bg-sunken"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="mx-auto w-full max-w-[1160px] px-5 lg:px-10 pt-3 lg:pt-9 pb-28 lg:pb-12 flex flex-col gap-4">
      <header className="sticky top-0 z-30 -mx-5 px-5 py-2 bg-page/95 backdrop-blur lg:-mx-10 lg:px-10 flex items-center gap-1">
        <h1 className="flex-1 m-0 font-story text-[30px] lg:text-[40px] font-medium tracking-[-0.01em] text-fg">Cast</h1>
        <ActivityBell className="lg:hidden" />
        <button onClick={onImport} className="w-11 h-11 rounded-xl flex items-center justify-center text-fg-soft hover:bg-sunken" aria-label="Import a character file" title="Import character (.json or .png card)">
          <svg className="w-[22px] h-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M5 4h14M12 20V9m-5 5 5-5 5 5" /></svg>
        </button>
        <button onClick={onCreate} className="w-11 h-11 rounded-xl flex items-center justify-center text-fg-soft hover:bg-sunken" aria-label="Create a character" title="Create character">
          <svg className="w-[22px] h-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
        </button>
      </header>

      {notice}

      {characters.length === 0 ? (
        <section className="rounded-3xl border border-line bg-raised px-6 py-10 text-center flex flex-col items-center gap-3">
          <h2 className="m-0 font-story text-[24px] font-medium text-fg">No characters yet</h2>
          <p className="m-0 max-w-sm text-[15px] text-fg-muted">A character is who the AI plays. Make one, import a card, or describe an idea in Maker.</p>
          <div className="flex gap-2 mt-2">
            <button onClick={onImport} className="btn-quiet">Import</button>
            <button onClick={onCreate} className="btn-pen h-10 px-5 text-sm">Create character</button>
          </div>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap lg:flex-nowrap items-center gap-3">
            <label className="flex-1 lg:flex-none min-w-0 flex items-center gap-2 h-12 px-3.5 rounded-xl border border-line-strong bg-raised text-fg-muted lg:w-[340px]">
              <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="m20 20-3.5-3.5" /></svg>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or tag" aria-label="Search cast" className="flex-1 min-w-0 bg-transparent text-[15px] text-fg placeholder-fg-muted focus:outline-none focus-visible:outline-none" />
            </label>
            <div className="order-last lg:order-none w-full lg:w-auto flex gap-2 overflow-x-auto -mx-5 px-5 lg:mx-0 lg:px-0 lg:flex-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {chip(`All ${characters.length}`, tag === null, () => setTag(null))}
              {tags.map((t) => chip(t, tag === t, () => setTag(tag === t ? null : t)))}
            </div>
            <label className="flex items-center gap-2 text-[13px] text-fg-muted">
              <span className="sr-only lg:not-sr-only">Sort</span>
              <select
                aria-label="Sort cast"
                value={sortOrder}
                onChange={(e) => onSortOrder(e.target.value as SortOrder)}
                className="h-12 lg:h-9 rounded-xl lg:rounded-lg border border-line-strong bg-raised px-2 text-[13px] text-fg focus:outline-none"
              >
                {(Object.keys(SORT_LABEL) as SortOrder[]).map((o) => (
                  <option key={o} value={o}>{SORT_LABEL[o]}</option>
                ))}
              </select>
            </label>
          </div>

          {shown.length === 0 ? (
            <p className="m-0 py-6 text-[15px] text-fg-muted">No one matches. Try another name or tag.</p>
          ) : (
            <ul className="m-0 p-0 list-none grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 lg:gap-4">
              {shown.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => setMenuFor(c)}
                    className="w-full h-full rounded-2xl border border-line bg-raised overflow-hidden text-left flex flex-col hover:border-line-strong transition-colors"
                  >
                    <span className="relative block h-[104px] w-full" style={{ background: avatarColor(c.name) }}>
                      {c.avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.avatar} alt="" className="absolute inset-0 w-full h-full object-cover" />
                      ) : (
                        <span className="absolute left-4 bottom-2 font-story text-[46px] leading-none text-white" aria-hidden="true">{c.name.trim().charAt(0).toUpperCase()}</span>
                      )}
                    </span>
                    <span className="flex-1 flex flex-col gap-1 px-3.5 pt-3 pb-3.5">
                      <span className="font-story text-[17px] leading-tight text-fg truncate">{c.name}</span>
                      <span className="text-[13px] leading-snug text-fg-muted line-clamp-2">{plain(c.description, c.name) || "No description"}</span>
                      {(c.tags?.length ?? 0) > 0 && (
                        <span className="flex flex-wrap gap-1 mt-1">
                          {c.tags!.slice(0, 2).map((t) => (
                            <span key={t} className="px-1.5 py-0.5 rounded-md bg-sunken font-mono text-[10.5px] text-fg-soft truncate max-w-full">{t}</span>
                          ))}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {menuFor && (
        <Sheet label={menuFor.name} onClose={() => setMenuFor(null)}>
          <div className="label-mono mb-1">Character</div>
          <h3 className="m-0 font-story text-[22px] font-medium text-fg">{menuFor.name}</h3>
          <p className="m-0 mt-1 mb-3 text-[14px] text-fg-muted line-clamp-3">{plain(menuFor.description, menuFor.name)}</p>
          <button onClick={() => { onStartScene(menuFor); setMenuFor(null); }} className="btn-pen w-full h-12 text-[15px] mb-2">
            Start a scene
          </button>
          <SheetRow
            icon={<svg fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9l-4-4L4 16z" /></svg>}
            title="Edit character"
            hint="Description, greetings, lore"
            onClick={() => { onEdit(menuFor); setMenuFor(null); }}
          />
          <SheetRow
            icon={<svg fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5" /><path strokeLinecap="round" d="M3 20a6 6 0 0 1 12 0M18 8v6M15 11h6" /></svg>}
            title={`Make a persona for ${menuFor.name}`}
            hint="AI writes who you are to them"
            onClick={() => { setPersonaFor(menuFor); setMenuFor(null); }}
          />
          {onAddPart && (
            <SheetRow
              icon={<svg fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /><path strokeLinecap="round" d="M16.5 4v6M13.5 7h6" /></svg>}
              title="Add a part"
              hint={`AI writes a switchable part, like married or widowed${menuFor.parts?.length ? ` · has ${menuFor.parts.length}` : ""}`}
              onClick={() => { onAddPart(menuFor); setMenuFor(null); }}
            />
          )}
          <SheetRow
            danger
            icon={<svg fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>}
            title="Delete character"
            hint="Also removes their stories. You can undo for a few seconds."
            onClick={() => { onDelete(menuFor); setMenuFor(null); }}
          />
        </Sheet>
      )}
      {personaFor && (
        <PersonaMakerSheet
          character={personaFor}
          generate={(request, signal) => generatePersona(personaFor, request, signal)}
          onSave={(draft) => onSavePersona(personaFor, draft)}
          onStartScene={(personaId) => { onStartSceneAs(personaFor, personaId); setPersonaFor(null); }}
          onClose={() => setPersonaFor(null)}
        />
      )}
    </div>
  );
}
