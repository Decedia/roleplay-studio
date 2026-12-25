// Writes a persona for the player that is built around one character card:
// who they are to the character, a shared history, and how each sees the other.

import type { Character, Message, Persona } from "./types";
import { instructionText } from "./instructions";

export const RELATIONS = ["Friend", "Rival", "Sibling", "Partner", "Coworker", "Stranger"] as const;

export interface PersonaRequest {
  /** One of RELATIONS, or the player's own words. */
  relation: string;
  name?: string;
  ideas?: string;
}

export interface PersonaDraft {
  name: string;
  description: string;
  relationship: string;
}

const fill = (text: string, charName: string) =>
  text.replace(/\{\{char\}\}/gi, charName).replace(/\{\{user\}\}/gi, "the player");

export function personaPromptMessages(character: Character, req: PersonaRequest): Message[] {
  const card = [
    `Name: ${character.name}`,
    character.description && `Description:\n${fill(character.description, character.name)}`,
    character.scenario && `Scenario:\n${fill(character.scenario, character.name)}`,
    character.firstMessage && `Opening message:\n${fill(character.firstMessage, character.name).slice(0, 1500)}`,
  ].filter(Boolean).join("\n\n");

  const system = instructionText("persona.write", { char: character.name });

  const user = [
    `Character card:\n${card}`,
    `Who the player is to ${character.name}: ${req.relation}`,
    req.name?.trim() && `Persona name: ${req.name.trim()}`,
    req.ideas?.trim() && `Player's ideas: ${req.ideas.trim()}`,
  ].filter(Boolean).join("\n\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** Reads the model's JSON reply; tolerates code fences and text around it. */
export function parsePersonaReply(text: string): PersonaDraft | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const data = JSON.parse(text.slice(start, end + 1));
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const description = typeof data.description === "string" ? data.description.trim() : "";
    const relationship = typeof data.relationship === "string" ? data.relationship.trim() : "";
    if (!name || !description) return null;
    return { name, description, relationship };
  } catch {
    return null;
  }
}

/**
 * What the story is told about the player. A persona connected to a character in
 * the scene brings its relationship along, so that character treats them that way.
 */
export function personaContextText(persona: Pick<Persona, "description" | "characterId" | "relationship" | "name">, cast: (Character | null | undefined)[]): string {
  const linked = persona.characterId ? cast.find((c) => c?.id === persona.characterId) : undefined;
  if (!linked || !persona.relationship?.trim()) return persona.description;
  return `${persona.description}\n\n${persona.name} and ${linked.name}: ${persona.relationship.trim()}`;
}
