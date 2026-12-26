// Character card import and export (SillyTavern card V1 and V2).

import { Character, Message, GlobalInstructions, CharacterBook, CharacterBookEntry } from "./types";
import { replaceMacrosSimple } from "@/components/chat/utils/macroUtils";
import { instructionText } from "./instructions";
import { parseParts, pickedParts } from "./card-parts";

// Generate a unique ID
export const generateId = (): string => {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
};

const str = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value : undefined;

const strings = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const list = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim());
  return list.length ? list : undefined;
};

const POSITIONS = new Set(["before_char", "after_char", "before_example", "after_example"]);

/** Reads a card's character_book (snake_case, V2 spec) into the app's lorebook shape. */
export const parseCharacterBook = (value: unknown): CharacterBook | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const book = value as Record<string, unknown>;
  if (!Array.isArray(book.entries)) return undefined;
  const entries: CharacterBookEntry[] = book.entries
    .filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
    .map((e, index) => ({
      id: typeof e.id === "number" ? e.id : index,
      keys: strings(e.keys) ?? [],
      secondaryKeys: strings(e.secondary_keys ?? e.secondaryKeys),
      content: typeof e.content === "string" ? e.content : "",
      enabled: e.enabled !== false,
      insertionOrder: typeof (e.insertion_order ?? e.insertionOrder) === "number" ? ((e.insertion_order ?? e.insertionOrder) as number) : index,
      caseSensitive: typeof (e.case_sensitive ?? e.caseSensitive) === "boolean" ? ((e.case_sensitive ?? e.caseSensitive) as boolean) : undefined,
      name: str(e.name),
      priority: typeof e.priority === "number" ? e.priority : undefined,
      position: typeof e.position === "string" && POSITIONS.has(e.position) ? (e.position as CharacterBookEntry["position"]) : undefined,
      constant: typeof e.constant === "boolean" ? e.constant : undefined,
      comment: str(e.comment),
    }))
    .filter((e) => e.content.trim() || e.keys.length);
  if (!entries.length) return undefined;
  return {
    entries,
    scanDepth: typeof (book.scan_depth ?? book.scanDepth) === "number" ? ((book.scan_depth ?? book.scanDepth) as number) : undefined,
    tokenBudget: typeof (book.token_budget ?? book.tokenBudget) === "number" ? ((book.token_budget ?? book.tokenBudget) as number) : undefined,
    recursiveScanning: typeof (book.recursive_scanning ?? book.recursiveScanning) === "boolean" ? ((book.recursive_scanning ?? book.recursiveScanning) as boolean) : undefined,
  };
};

/**
 * Parses a V1 (flat) or V2 ({ spec, data }) character card. Keeps every field
 * the app uses: personality goes under the description because the app has
 * one description field.
 */
export const parseSillyTavernCard = (json: unknown): Character | null => {
  if (!json || typeof json !== "object") return null;
  const card = json as Record<string, unknown>;
  const data = (card.spec === "chara_card_v2" || card.spec === "chara_card_v3") && card.data && typeof card.data === "object"
    ? (card.data as Record<string, unknown>)
    : card;
  const name = str(data.name);
  if (!name) return null;

  const description = str(data.description) ?? "";
  const personality = str(data.personality);
  return {
    id: generateId(),
    name: name.trim(),
    description: personality && !description.includes(personality)
      ? `${description}${description ? "\n\n" : ""}Personality: ${personality}`
      : description,
    firstMessage: str(data.first_mes) ?? "",
    scenario: str(data.scenario),
    systemPrompt: str(data.system_prompt),
    postHistoryInstructions: str(data.post_history_instructions),
    mesExample: str(data.mes_example),
    creatorNotes: str(data.creator_notes),
    tags: strings(data.tags),
    alternateGreetings: strings(data.alternate_greetings),
    characterBook: parseCharacterBook(data.character_book),
    parts: parseParts((data.extensions as Record<string, unknown> | undefined)?.roleplay_studio_parts),
    createdAt: Date.now(),
  };
};

/** A V2 character card as JSON text, readable by SillyTavern and by this app. */
export const exportToSillyTavern = (character: Character): string => {
  const book = character.characterBook?.entries.length
    ? {
        scan_depth: character.characterBook.scanDepth,
        token_budget: character.characterBook.tokenBudget,
        recursive_scanning: character.characterBook.recursiveScanning,
        extensions: {},
        entries: character.characterBook.entries.map((e, index) => ({
          id: e.id ?? index,
          keys: e.keys,
          secondary_keys: e.secondaryKeys ?? [],
          content: e.content,
          extensions: e.extensions ?? {},
          enabled: e.enabled,
          insertion_order: e.insertionOrder,
          case_sensitive: e.caseSensitive,
          name: e.name ?? "",
          priority: e.priority,
          position: e.position,
          constant: e.constant,
          comment: e.comment ?? "",
        })),
      }
    : undefined;
  const card = {
    spec: "chara_card_v2",
    spec_version: "2.0",
    data: {
      name: character.name,
      description: character.description,
      personality: "",
      scenario: character.scenario ?? "",
      first_mes: character.firstMessage,
      mes_example: character.mesExample ?? "",
      creator_notes: character.creatorNotes ?? "",
      system_prompt: character.systemPrompt ?? "",
      post_history_instructions: character.postHistoryInstructions ?? "",
      alternate_greetings: character.alternateGreetings ?? [],
      tags: character.tags ?? [],
      creator: "",
      character_version: "",
      character_book: book,
      extensions: character.parts?.length ? { roleplay_studio_parts: character.parts } : {},
    },
  };
  return JSON.stringify(card, null, 2);
};

// Validate if JSON is a valid character card
export const isValidSillyTavernCard = (json: unknown): boolean => parseSillyTavernCard(json) !== null;

// Read and parse JSON file
export const readCharacterFile = async (
  file: File
): Promise<Character | { error: string }> => {
  return new Promise((resolve) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const content = e.target?.result as string;
        const json = JSON.parse(content);

        if (!isValidSillyTavernCard(json)) {
          resolve({ error: "Invalid character card format. Expected a JSON with 'name' field." });
          return;
        }

        const character = parseSillyTavernCard(json);
        if (character) {
          resolve(character);
        } else {
          resolve({ error: "Failed to parse character card" });
        }
      } catch {
        resolve({ error: "Invalid JSON file" });
      }
    };

    reader.onerror = () => {
      resolve({ error: "Failed to read file" });
    };

    reader.readAsText(file);
  });
};

// Scan messages for lorebook keyword matches
const scanForLorebookEntries = (
  messages: Message[],
  characterBook: CharacterBook | undefined,
  personaName: string,
  characterName: string
): string[] => {
  if (!characterBook?.entries?.length) return [];
  
  const scanDepth = characterBook.scanDepth || 2;
  const messagesToScan = messages.slice(-scanDepth);
  
  // Combine message content for scanning
  const recentText = replaceMacrosSimple(messagesToScan.map(m => m.content).join(" "), personaName, characterName);
  const recentTextLower = recentText.toLowerCase();
  
  const matchedContents: string[] = [];
  
  for (const entry of characterBook.entries) {
    if (!entry.enabled) continue;
    
    // Constant entries are always included
    if (entry.constant) {
      const content = replaceMacrosSimple(entry.content, personaName, characterName);
      matchedContents.push(content);
      continue;
    }
    
    // Check for keyword matches
    const keys = entry.keys || [];
    const secondaryKeys = entry.secondaryKeys || [];
    
    let primaryMatch = false;
    let secondaryMatch = false;
    
    // Check primary keys
    for (const key of keys) {
      const searchKey = entry.caseSensitive ? key : key.toLowerCase();
      const searchText = entry.caseSensitive ? recentText : recentTextLower;
      if (searchText.includes(searchKey)) {
        primaryMatch = true;
        break;
      }
    }
    
    // Check secondary keys if primary matched
    if (primaryMatch && secondaryKeys.length > 0) {
      for (const key of secondaryKeys) {
        const searchKey = entry.caseSensitive ? key : key.toLowerCase();
        const searchText = entry.caseSensitive ? recentText : recentTextLower;
        if (searchText.includes(searchKey)) {
          secondaryMatch = true;
          break;
        }
      }
      // If secondary keys exist but none matched, skip this entry
      if (!secondaryMatch) continue;
    }
    
    if (primaryMatch) {
      const content = replaceMacrosSimple(entry.content, personaName, characterName);
      matchedContents.push(content);
    }
  }
  
  // Sort by insertion order
  matchedContents.sort((a, b) => {
    // We can't access insertionOrder from here, but entries are already sorted
    return 0;
  });
  
  return matchedContents;
};

/** Names a before/after instruction message: a style part or an app instruction. */
export interface SentLabel {
  label: string;
  partId?: string;
  key?: string;
}

/** One piece of the opening system message. */
export interface OpeningPart {
  text: string;
  label: string;
  source: "card" | "app" | "memory";
  /** Key of the app instruction it comes from (lib/instructions.ts). */
  key?: string;
}

// Build full system prompt with lorebook support
// Follows guideline: [Formatting] [Context] [Main instructions] [Negative constraints at end]
// Always returns an object with systemPrompt string, characterContext, and separate before/after instructions
export const buildFullSystemPrompt = (
  character: Character,
  personaName: string,
  personaDescription: string,
  messages: Message[],
  globalInstructions?: GlobalInstructions,
  summaryMemory?: string,
  /** Group scene: the other characters, and who replies next (unset: anyone). */
  group?: { others: Character[]; nextName?: string },
  /** Card parts the story turned on, by character id (unset: each card's defaults). */
  partPicks?: Record<string, string[]>
): {
  systemPrompt: string;
  characterContext: Message;
  beforeContextInstructions: Message[];
  afterContextInstructions: Message[];
  inlineInstructions: Array<{ message: Message; index: number }>;
  /** Names of the messages in beforeContextInstructions and afterContextInstructions, for "See what's sent". */
  labels: { before: SentLabel[]; after: SentLabel[] };
  /** The pieces of systemPrompt, in order, for "See what's sent". */
  opening: OpeningPart[];
} => {
  const others = group?.others ?? [];
  const cast = [character, ...others];
  const isGroup = others.length > 0;
  const castNames = cast.map((c) => c.name);
  const namesText = castNames.length > 1 ? `${castNames.slice(0, -1).join(", ")} and ${castNames[castNames.length - 1]}` : character.name;
  // In instructions {{char}} means everyone the model plays.
  const charLabel = isGroup ? namesText : character.name;
  // The opening system message, in order: card and persona, who the model plays, then the closing rules.
  const opening: OpeningPart[] = [];
  const add = (text: string, label: string, source: OpeningPart["source"], key?: string) => opening.push({ text, label, source, key });

  // === PROCESS INSTRUCTION LIST (SillyTavern-style) ===
  
  const beforeContextInstructions: Message[] = [];
  const afterContextInstructions: Message[] = [];
  const inlineInstructions: Array<{ message: Message; index: number }> = [];
  const labels: { before: SentLabel[]; after: SentLabel[] } = { before: [], after: [] };
  
  if (globalInstructions?.instructions && globalInstructions.instructions.length > 0) {
    // Sort instructions by position and order
    const sortedInstructions = [...globalInstructions.instructions]
      .filter(inst => inst.enabled)
      .sort((a, b) => {
        if (a.position !== b.position) {
          return a.position === "before_context" ? -1 : 1;
        }
        return a.order - b.order;
      });
    
    for (const instruction of sortedInstructions) {
      const msg: Message = {
        role: instruction.role,
        content: replaceMacrosSimple(instruction.content, personaName, charLabel),
      };

      if (instruction.position === "before_context") {
        beforeContextInstructions.push(msg);
        labels.before.push({ label: instruction.name || "Untitled part", partId: instruction.id });
      } else if (instruction.position === "after_context") {
        afterContextInstructions.push(msg);
        labels.after.push({ label: instruction.name || "Untitled part", partId: instruction.id });
      } else if (instruction.position === "inline_with_message") {
        // For inline positioning, use the inlineIndex (default to 0 if not set)
        const index = instruction.inlineIndex ?? 0;
        inlineInstructions.push({ message: msg, index });
      }
    }
  }

  // Keep character system prompt separate from instruction messages
  // (will be created after context is built)

  // === CONTEXT AND SOURCE MATERIAL ===

  // Character cards use {{char}} and {{user}}; the model must see real names.
  const fill = (text: string) => replaceMacrosSimple(text, personaName, character.name);

  // Character description (one block per character in a group scene)
  if (isGroup) {
    for (const member of cast) {
      const fillMember = (text: string) => replaceMacrosSimple(text, personaName, member.name);
      add(`[Character: ${member.name}]\n${member.description ? fillMember(member.description) : "(no description)"}`, member.name, "card");
    }
  } else if (character.description) {
    add(`[Character Description]\n${fill(character.description)}`, "Character description", "card");
  }
  
  // Card parts this story turned on, right after the description they add to
  for (const member of cast) {
    const parts = pickedParts(member, partPicks);
    if (!parts.length) continue;
    const fillMember = (text: string) => replaceMacrosSimple(text, personaName, member.name);
    add(
      instructionText("story.parts", { char: member.name, parts: parts.map((part) => fillMember(part.text.trim())).join("\n\n") }),
      `Card parts: ${parts.map((part) => part.name || "Untitled").join(", ")}`,
      "app",
      "story.parts"
    );
  }

  // Scenario
  if (character.scenario) {
    add(`[Scenario]\n${fill(character.scenario)}`, "Scenario", "card");
  }
  
  // User persona info
  add(instructionText("story.user", { user: personaName, persona: personaDescription ? fill(personaDescription) : "" }), "About you", "app", "story.user");
  
  // Example messages (dialogue examples)
  for (const member of cast) {
    if (!member.mesExample) continue;
    const exampleText = replaceMacrosSimple(member.mesExample, personaName, member.name);
    add(isGroup ? `[Example Dialogue: ${member.name}]\n${exampleText}` : `[Example Dialogue]\n${exampleText}`, "Example lines", "card");
  }
  
  // Lorebook content (world knowledge) - part of context
  const lorebookContent = cast.flatMap((member) =>
    member.characterBook ? scanForLorebookEntries(messages, member.characterBook, personaName, member.name) : []
  );
  if (lorebookContent.length > 0) {
    add(`[World Knowledge]\n${lorebookContent.join("\n\n")}`, "Lorebook", "card");
  }
  
  // === MAIN TASK INSTRUCTIONS ===
  
  // Main system prompt - use character override or default
  if (isGroup) {
    add(instructionText("story.group", { char: namesText, user: personaName, first: character.name }), "Group scenes", "app", "story.group");
  } else if (character.systemPrompt) {
    add(fill(character.systemPrompt), "Character's system prompt", "card");
  } else {
    add(instructionText("story.role", { char: character.name, user: personaName }), "Who the model plays", "app", "story.role");
  }
  
  // Post-history instructions go after the chat, as the card format intends:
  // the model reads them last, right before it replies.
  if (character.postHistoryInstructions) {
    afterContextInstructions.push({
      role: "system",
      content: `[Instructions]\n${fill(character.postHistoryInstructions)}`,
    });
    labels.after.push({ label: "Character's own instructions" });
  }
  
  // Who replies next in a group scene, read right before the reply.
  if (isGroup) {
    afterContextInstructions.push({
      role: "system",
      content: group?.nextName
        ? instructionText("story.nextOne", { next: group.nextName, user: personaName })
        : instructionText("story.nextAnyone", { char: namesText, user: personaName }),
    });
    labels.after.push(group?.nextName ? { label: "Who replies next: one character", key: "story.nextOne" } : { label: "Who replies next: anyone", key: "story.nextAnyone" });
  }

  // === NEGATIVE AND FORMATTING CONSTRAINTS (at the end) ===
  
  // Formatting instructions - ensures proper paragraph breaks and readability
  add(instructionText("story.paragraphs", { char: charLabel, user: personaName }), "Paragraphs", "app", "story.paragraphs");
  
  // Tag lines for entrances, new looks and returns, drawn as cards in the chat
  add(instructionText("story.moments", { char: charLabel, user: personaName }), "Entrances and new looks", "app", "story.moments");

    // Final instruction - core constraint at the very end
  add(instructionText("story.stay", { char: charLabel, user: personaName }), "Stay in character", "app", "story.stay");
  
  // Combine: Formatting -> Context -> Instructions -> Constraints
  const basePrompt = opening.map((part) => part.text).filter((text) => text.trim()).join("\n\n");
  
  // Prepend summary memory if available
  const systemPromptContent = summaryMemory
    ? `[Conversation Summary]\n${summaryMemory}\n\n${basePrompt}`
    : basePrompt;
  
  // Create system message
  const systemMessage: Message = {
    role: "system",
    content: systemPromptContent,
  };
  
  // Always return object with character context and separate before/after instructions
  return {
    systemPrompt: systemPromptContent,
    characterContext: systemMessage,
    beforeContextInstructions,
    afterContextInstructions,
    inlineInstructions,
    labels,
    opening: summaryMemory ? [{ text: `[Conversation Summary]\n${summaryMemory}`, label: "Story summary so far", source: "memory" }, ...opening] : opening,
  };
};
