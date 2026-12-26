"use client";

import { useMemo, useRef, useState } from "react";
import type { Character, Persona } from "@/lib/types";
import { ScriptText } from "@/components/chat/components/ScriptText";
import { PartPicks } from "./PartPicks";
import { partGroups, picksFor } from "@/lib/card-parts";
import { Avatar } from "./Avatar";
import { Sheet } from "./Sheet";
import { PersonaForm } from "./PersonasPage";

interface NewSceneProps {
  characters: Character[];
  personas: Persona[];
  initialCharacterId?: string;
  initialPersonaId?: string;
  onBack: () => void;
  /** castIds: the other characters of a group scene, in the order picked. */
  onStart: (character: Character, persona: Persona, opening: string, castIds: string[], partPicks?: Record<string, string[]>) => void;
  /** Adds a persona and returns it, so it can be picked right away. */
  onCreatePersona: (name: string, description: string) => Persona;
  onNewCharacter: () => void;
  /** Turns {{char}}/{{user}} into names. */
  fillNames: (text: string, persona: Persona | null, character: Character) => string;
}

/** Short line under a name: the first sentence of the description, without macros. */
function tagline(character: Character): string {
  const text = character.description.replace(/\{\{char\}\}/gi, character.name).replace(/\{\{user\}\}/gi, "you").replace(/\s+/g, " ").trim();
  const first = text.split(/(?<=[.!?])\s/)[0] ?? "";
  return first.length > 40 ? `${first.slice(0, 38).trimEnd()}…` : first;
}

const CHECK = <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m5 12 5 5 9-10" /></svg>;

export function NewScene({ characters, personas, initialCharacterId, initialPersonaId, onBack, onStart, onCreatePersona, onNewCharacter, fillNames }: NewSceneProps) {
  // Everyone picked, in order; the first one opens the scene.
  const [castIds, setCastIds] = useState<string[]>(() => {
    const first = initialCharacterId ?? (characters.length === 1 ? characters[0].id : undefined);
    return first ? [first] : [];
  });
  const characterId = castIds[0];
  const [personaId, setPersonaId] = useState(initialPersonaId ?? personas[0]?.id);
  const [openingIndex, setOpeningIndex] = useState(0);
  const [addingPersona, setAddingPersona] = useState(false);
  // Card parts picked for this story, by character id; untouched characters use their card's defaults.
  const [partPicks, setPartPicks] = useState<Record<string, string[]>>({});
  const openingsRef = useRef<HTMLDivElement>(null);

  const character = characters.find((c) => c.id === characterId) ?? null;
  const persona = personas.find((p) => p.id === personaId) ?? null;

  const openings = useMemo(() => {
    if (!character) return [];
    return [character.firstMessage, ...(character.alternateGreetings ?? [])].filter((t) => t?.trim());
  }, [character]);

  const pickCharacter = (id: string) => {
    const next = castIds.includes(id) ? castIds.filter((c) => c !== id) : [...castIds, id];
    if (next[0] !== castIds[0]) {
      setOpeningIndex(0);
      openingsRef.current?.scrollTo({ left: 0 });
    }
    setCastIds(next);
  };

  const goToOpening = (i: number) => {
    const box = openingsRef.current;
    if (!box) return;
    box.scrollTo({ left: i * box.clientWidth, behavior: "smooth" });
  };

  const canStart = Boolean(character && persona);
  const withParts = castIds.map((id) => characters.find((c) => c.id === id)).filter((c): c is Character => Boolean(c && partGroups(c).length));
  const startPicks = () => {
    const picks = Object.fromEntries(withParts.map((c) => [c.id, picksFor(c, partPicks)]));
    return Object.keys(picks).length ? picks : undefined;
  };

  return (
    <div className="min-h-full flex flex-col">
      <header className="sticky top-0 z-40 bg-page/95 backdrop-blur border-b border-line">
      <div className="mx-auto max-w-[760px] px-3 h-[60px] flex items-center gap-1">
        <button onClick={onBack} className="w-11 h-11 rounded-xl flex items-center justify-center text-fg-soft hover:bg-sunken" aria-label="Back to stories">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6" /></svg>
        </button>
        <h1 className="m-0 font-story text-[24px] font-medium text-fg">New scene</h1>
      </div>
    </header>
    <div className="mx-auto w-full max-w-[760px] px-5 pb-32 lg:pb-16 pt-5 flex flex-col gap-7">

      <section className="flex flex-col gap-3" aria-labelledby="ns-who">
        <div className="flex items-baseline justify-between">
          <h2 id="ns-who" className="m-0 label-mono">1 · Who&apos;s in it</h2>
          <span className="text-[13px] text-fg-muted truncate">
            {!character ? "Pick one or more" : castIds.length === 1 ? character.name : `${castIds.length} picked · ${character.name.split(" ")[0]} opens`}
          </span>
        </div>
        {characters.length > 1 && <p className="m-0 -mt-1 text-[13px] text-fg-muted">Pick more than one for a group scene. The first one picked opens it.</p>}
        {characters.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line-strong px-5 py-6 text-center flex flex-col items-center gap-3">
            <p className="m-0 text-[15px] text-fg-muted">No characters yet.</p>
            <button onClick={onNewCharacter} className="btn-quiet">Create a character</button>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5" role="group" aria-labelledby="ns-who">
            {characters.map((c) => {
              const order = castIds.indexOf(c.id);
              const on = order >= 0;
              return (
                <button
                  key={c.id}
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => pickCharacter(c.id)}
                  className={`relative rounded-2xl bg-raised px-2 pt-4 pb-3 flex flex-col items-center gap-1.5 text-center transition-colors ${
                    on ? "border-2 border-fg" : "border border-line hover:border-line-strong"
                  }`}
                >
                  {on && (
                    <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-fg text-page flex items-center justify-center text-[12px] font-semibold">
                      {castIds.length > 1 ? order + 1 : CHECK}
                    </span>
                  )}
                  <Avatar name={c.name} src={c.avatar} size={44} />
                  <span className="w-full font-story text-[16px] leading-tight text-fg truncate">{c.name}</span>
                  <span className="w-full text-[12px] text-fg-muted truncate">{tagline(c) || "\u00A0"}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {withParts.map((c) => (
        <section key={c.id} className="flex flex-col gap-3" aria-label={`${c.name} in this story`}>
          <h2 className="m-0 label-mono">{c.name.split(" ")[0]} in this story</h2>
          <PartPicks character={c} picks={picksFor(c, partPicks)} onChange={(picks) => setPartPicks((prev) => ({ ...prev, [c.id]: picks }))} />
        </section>
      ))}

      <section className="flex flex-col gap-3" aria-labelledby="ns-you">
        <h2 id="ns-you" className="m-0 label-mono">2 · You play as</h2>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="ns-you">
          {personas.map((p) => {
            const on = p.id === personaId;
            return (
              <button
                key={p.id}
                role="radio"
                aria-checked={on}
                onClick={() => setPersonaId(p.id)}
                className={`h-12 pl-1.5 pr-4 rounded-full flex items-center gap-2.5 text-[15px] font-medium transition-colors ${
                  on ? "border-2 border-you bg-you-tint text-fg" : "border border-line-strong bg-raised text-fg hover:bg-sunken"
                }`}
              >
                <Avatar name={p.name} src={p.avatar} size={34} color={on ? "#2F5BD3" : "#5E5E66"} />
                {p.name}
              </button>
            );
          })}
          <button onClick={() => setAddingPersona(true)} className="h-12 px-4 rounded-full border border-line-strong bg-raised text-[15px] font-medium text-fg hover:bg-sunken">
            + New
          </button>
        </div>
        {personas.length === 0 && <p className="m-0 text-[13px] text-fg-muted">Make a persona first: it is who you are in the story.</p>}
      </section>

      {character && openings.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="ns-open">
          <div className="flex items-baseline justify-between">
            <h2 id="ns-open" className="m-0 label-mono">3 · Opening</h2>
            <span className="font-mono text-[11px] text-fg-muted">{openingIndex + 1} OF {openings.length}</span>
          </div>
          <div
            ref={openingsRef}
            onScroll={(e) => {
              const box = e.currentTarget;
              setOpeningIndex(Math.round(box.scrollLeft / Math.max(1, box.clientWidth)));
            }}
            className="flex overflow-x-auto snap-x snap-mandatory rounded-2xl border border-line bg-raised [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {openings.map((text, i) => (
              <div key={i} className="snap-start flex-shrink-0 w-full px-5 py-4 max-h-[280px] overflow-y-auto" aria-hidden={i !== openingIndex}>
                <ScriptText content={fillNames(text, persona, character)} speaker={character.name} mainCharacter={character.name} />
              </div>
            ))}
          </div>
          {openings.length > 1 && (
            <div className="flex items-center justify-center gap-1">
              {openings.map((_, i) => (
                <button
                  key={i}
                  onClick={() => goToOpening(i)}
                  aria-label={`Opening ${i + 1}`}
                  aria-current={i === openingIndex}
                  className="w-8 h-8 flex items-center justify-center"
                >
                  <span className={`block h-1.5 rounded-full transition-all ${i === openingIndex ? "w-5 bg-fg" : "w-1.5 bg-line-strong"}`} />
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {addingPersona && (
        <Sheet label="New persona" onClose={() => setAddingPersona(false)}>
          <h3 className="m-0 mb-3 font-story text-[22px] font-medium text-fg">Who do you play?</h3>
          <PersonaForm
            autoFocus
            submitLabel="Add and pick"
            onSubmit={(name, description) => {
              setPersonaId(onCreatePersona(name, description).id);
              setAddingPersona(false);
            }}
            onCancel={() => setAddingPersona(false)}
          />
        </Sheet>
      )}

      <div className="fixed lg:static bottom-0 left-0 right-0 z-50 px-5 lg:px-0 py-3 lg:py-0 bg-page lg:bg-transparent border-t border-line lg:border-0">
        <button
          disabled={!canStart}
          onClick={() => character && persona && onStart(character, persona, openings[openingIndex] ?? character.firstMessage, castIds.slice(1), startPicks())}
          className="btn-pen w-full h-[52px] text-[16px]"
        >
          Start scene
        </button>
      </div>
    </div>
    </div>
  );
}
