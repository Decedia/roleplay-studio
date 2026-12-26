"use client";

import type { Character } from "@/lib/types";
import { partGroups, togglePick } from "@/lib/card-parts";

interface PartPicksProps {
  character: Character;
  /** Ids of the parts that are on. */
  picks: string[];
  onChange: (picks: string[]) => void;
}

const chip = (on: boolean) =>
  `h-10 px-4 rounded-full text-[14px] font-medium transition-colors ${on ? "bg-fg text-page border border-fg" : "border border-line-strong bg-raised text-fg hover:bg-sunken"}`;

/** Which card parts a story uses: pick-one chips per group, then on/off chips. */
export function PartPicks({ character, picks, onChange }: PartPicksProps) {
  const groups = partGroups(character);
  if (!groups.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {groups.map((group) => (
        <div key={group.name || "loose"} className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-fg-soft">{group.name || "Extras"}</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label={group.name ? `${group.name}, pick one or none` : "Extras, on or off"}>
            {group.parts.map((part) => {
              const on = picks.includes(part.id);
              return (
                <button
                  key={part.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange(togglePick(character, picks, part.id))}
                  className={chip(on)}
                  title={part.text}
                >
                  {group.name ? "" : on ? "✓ " : "+ "}
                  {part.name || "Untitled"}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
