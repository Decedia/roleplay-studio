// Switchable parts of a character card: extra text the player turns on per story.
// Parts that share a group are pick-one (Married / Widow); parts with no group are on/off.

import type { Character, CharacterPart } from "./types";

const groupKey = (part: CharacterPart) => part.group?.trim().toLowerCase() || "";

/** The parts a story starts with: every part marked on, one per group at most. */
export const defaultPicks = (character: Character): string[] => {
  const seen = new Set<string>();
  const picks: string[] = [];
  for (const part of character.parts ?? []) {
    if (!part.on) continue;
    const group = groupKey(part);
    if (group && seen.has(group)) continue;
    if (group) seen.add(group);
    picks.push(part.id);
  }
  return picks;
};

/** The parts a story uses for a character: its own picks, else the card's defaults. */
export const pickedParts = (character: Character, picks?: Record<string, string[]>): CharacterPart[] => {
  const ids = picks?.[character.id] ?? defaultPicks(character);
  const chosen = new Set(ids);
  return (character.parts ?? []).filter((part) => chosen.has(part.id) && part.text.trim());
};

/**
 * Turns a part on or off in a list of picks. Turning on a part in a group turns the
 * group's other parts off; tapping the part that is on turns it off (none of the group).
 */
export const togglePick = (character: Character, ids: string[], partId: string): string[] => {
  const parts = character.parts ?? [];
  const part = parts.find((p) => p.id === partId);
  if (!part) return ids;
  if (ids.includes(partId)) return ids.filter((id) => id !== partId);
  const group = groupKey(part);
  const sameGroup = new Set(group ? parts.filter((p) => groupKey(p) === group).map((p) => p.id) : []);
  return [...ids.filter((id) => !sameGroup.has(id)), partId];
};

/** Picks for a character inside a story's map, with the card's defaults filled in. */
export const picksFor = (character: Character, picks?: Record<string, string[]>): string[] =>
  picks?.[character.id] ?? defaultPicks(character);

/** Groups in card order: named groups first as they appear, then the on/off parts. */
export const partGroups = (character: Character): { name: string; parts: CharacterPart[] }[] => {
  const groups: { name: string; key: string; parts: CharacterPart[] }[] = [];
  const loose: CharacterPart[] = [];
  for (const part of character.parts ?? []) {
    const key = groupKey(part);
    if (!key) { loose.push(part); continue; }
    const found = groups.find((g) => g.key === key);
    if (found) found.parts.push(part);
    else groups.push({ name: part.group!.trim(), key, parts: [part] });
  }
  return [...groups.map(({ name, parts }) => ({ name, parts })), ...(loose.length ? [{ name: "", parts: loose }] : [])];
};

/** Reads parts saved in a card's extensions, dropping anything malformed. */
export const parseParts = (value: unknown): CharacterPart[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const parts = value
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .map((p, index) => ({
      id: typeof p.id === "string" && p.id ? p.id : `part-${index}`,
      name: typeof p.name === "string" ? p.name.trim() : "",
      text: typeof p.text === "string" ? p.text : "",
      group: typeof p.group === "string" && p.group.trim() ? p.group.trim() : undefined,
      on: p.on === true ? true : undefined,
    }))
    .filter((p) => p.name || p.text.trim());
  return parts.length ? parts : undefined;
};
