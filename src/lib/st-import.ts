import type { Instruction, InstructionPosition, InstructionRole } from "@/lib/types";

/**
 * Turns a SillyTavern preset file into a story style.
 *
 * Accepted files:
 * - Chat Completion presets (a "prompts" list and a "prompt_order"), the
 *   kind most shared presets are.
 * - System prompt files ({ name, content, post_history }).
 * - Master exports, which hold a system prompt next to text-completion
 *   templates.
 * - Very old presets with main_prompt / nsfw_prompt / jailbreak_prompt.
 * - This app's own exported styles.
 *
 * SillyTavern fills some prompt slots itself (character description, chat
 * history, world info...). This app does the same on its own, so those slots
 * are skipped and listed in the result.
 */

export interface StyleImport {
  name: string;
  parts: Instruction[];
  /** Prompts that were left out, each with the reason, in plain words. */
  skipped: string[];
  /** Other things the user should know, such as macros this app doesn't fill. */
  notes: string[];
}

interface StPrompt {
  identifier?: string;
  name?: string;
  content?: string;
  role?: string;
  marker?: boolean;
  enabled?: boolean;
  injection_position?: number;
  injection_depth?: number;
  injection_trigger?: string[];
}

interface StOrderEntry {
  identifier: string;
  enabled?: boolean;
}

/** Slots SillyTavern fills with the chat itself; this app fills them its own way. */
const APP_FILLED: Record<string, string> = {
  chatHistory: "the chat",
  dialogueExamples: "the character's example dialogue",
  charDescription: "the character's description",
  charPersonality: "the character's personality",
  scenario: "the scenario",
  personaDescription: "your persona",
  worldInfoBefore: "the lorebook",
  worldInfoAfter: "the lorebook",
};

/** Macros this app fills in when it sends a part. */
const SUPPORTED_MACROS = new Set(["char", "user"]);

const str = (v: unknown) => (typeof v === "string" ? v : "");

let counter = 0;
const partId = () => `instruction_st_${Date.now()}_${counter++}`;

/**
 * Cleans SillyTavern-only macros: {{// comments}} and {{trim}} go, {{newline}}
 * becomes a line break. Returns the text and the macros left that this app
 * doesn't fill.
 */
export function cleanMacros(text: string): { text: string; unknown: string[] } {
  const cleaned = text
    .replace(/\{\{\/\/[\s\S]*?\}\}/g, "")
    .replace(/\{\{trim\}\}/gi, "")
    .replace(/\{\{newline\}\}/gi, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const unknown = new Set<string>();
  for (const match of cleaned.matchAll(/\{\{\s*([a-zA-Z_][\w]*)/g)) {
    const name = match[1].toLowerCase();
    if (!SUPPORTED_MACROS.has(name)) unknown.add(`{{${match[1]}}}`);
  }
  return { text: cleaned, unknown: [...unknown] };
}

const roleOf = (role: unknown): InstructionRole => (role === "user" || role === "assistant" ? role : "system");

/**
 * SillyTavern counts in-chat depth in messages from the end (0 = after the
 * last message). This app counts your messages: 0 = after your last message,
 * 1 = after the one before it. With replies in between, that is about half.
 */
export const depthToIndex = (depth: number) => Math.max(0, Math.round(depth / 2));

function fromPromptManager(json: Record<string, unknown>, result: StyleImport, unknownMacros: Set<string>) {
  const prompts = (json.prompts as StPrompt[]).filter((p) => p && typeof p === "object");
  const byId = new Map(prompts.filter((p) => p.identifier).map((p) => [p.identifier!, p]));

  // prompt_order has one list per character; 100001 is the shared list in
  // current versions and 100000 in older ones.
  const orders = Array.isArray(json.prompt_order) ? (json.prompt_order as { character_id?: number; order?: StOrderEntry[] }[]) : [];
  const orderList =
    orders.find((o) => o.character_id === 100001)?.order ??
    orders.find((o) => o.character_id === 100000)?.order ??
    orders[0]?.order ??
    prompts.map((p) => ({ identifier: p.identifier ?? "", enabled: p.enabled ?? true }));

  const hasHistory = orderList.some((o) => o.identifier === "chatHistory");
  let afterHistory = false;
  const inChat: Instruction[] = [];

  for (const entry of orderList) {
    if (entry.identifier === "chatHistory") {
      afterHistory = true;
      continue;
    }
    const prompt = byId.get(entry.identifier);
    if (!prompt) continue;
    const label = str(prompt.name) || entry.identifier;

    if (APP_FILLED[entry.identifier] || prompt.marker) {
      const what = APP_FILLED[entry.identifier];
      result.skipped.push(what ? `${label}: this app adds ${what} itself` : `${label}: filled by SillyTavern, not by a preset`);
      continue;
    }
    const triggers = Array.isArray(prompt.injection_trigger) ? prompt.injection_trigger : [];
    if (triggers.length > 0 && !triggers.includes("normal")) {
      result.skipped.push(`${label}: only used for ${triggers.join(", ")}`);
      continue;
    }
    const { text, unknown } = cleanMacros(str(prompt.content));
    if (!text) {
      result.skipped.push(`${label}: empty`);
      continue;
    }
    unknown.forEach((m) => unknownMacros.add(m));

    const enabled = entry.enabled !== false;
    // Without a chat history slot, SillyTavern still puts Post-History
    // Instructions after the chat.
    const after = hasHistory ? afterHistory : entry.identifier === "jailbreak";
    const absolute = prompt.injection_position === 1;
    const position: InstructionPosition = absolute ? "inline_with_message" : after ? "after_context" : "before_context";
    const part: Instruction = {
      id: partId(),
      name: label,
      content: text,
      role: roleOf(prompt.role),
      position,
      enabled,
      order: 0,
      ...(absolute ? { inlineIndex: depthToIndex(Number(prompt.injection_depth) || 0) } : {}),
    };
    if (absolute) inChat.push(part);
    else result.parts.push(part);
  }

  // In-chat parts are listed last, in the preset's order.
  result.parts.push(...inChat);
  if (inChat.length > 0) {
    result.notes.push("Parts placed inside the chat use your messages to count how far back they go, so their spot can differ by one reply from SillyTavern.");
  }

  if (str(json.assistant_prefill).trim()) {
    result.notes.push("The preset's start-of-reply text (prefill) was left out. Not every service here supports it.");
  }
}

function addSystemPrompt(sys: Record<string, unknown>, result: StyleImport, unknownMacros: Set<string>) {
  const pieces: [string, string, InstructionPosition][] = [
    ["System prompt", str(sys.content), "before_context"],
    ["Post-history instructions", str(sys.post_history), "after_context"],
  ];
  for (const [name, raw, position] of pieces) {
    const { text, unknown } = cleanMacros(raw);
    if (!text) continue;
    unknown.forEach((m) => unknownMacros.add(m));
    result.parts.push({ id: partId(), name, content: text, role: "system", position, enabled: true, order: 0 });
  }
}

/** Reads a parsed preset file. Throws an Error with a plain message when the file isn't a preset. */
export function importStyleFile(json: unknown, fileName = ""): StyleImport {
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    throw new Error("This file isn't a preset.");
  }
  const data = json as Record<string, unknown>;
  const fallbackName = fileName.replace(/\.[^.]+$/, "").trim() || "Imported style";
  const result: StyleImport = { name: str(data.name).trim() || fallbackName, parts: [], skipped: [], notes: [] };
  const unknownMacros = new Set<string>();

  if (data.type === "roleplay-studio-style" && Array.isArray(data.instructions)) {
    // This app's own export: keep it as it was.
    result.parts = (data.instructions as Instruction[]).map((p) => ({ ...p, id: partId() }));
  } else if (Array.isArray(data.prompts)) {
    fromPromptManager(data, result, unknownMacros);
  } else if (data.sysprompt && typeof data.sysprompt === "object") {
    // Master export
    const sys = data.sysprompt as Record<string, unknown>;
    result.name = str(sys.name).trim() || fallbackName;
    addSystemPrompt(sys, result, unknownMacros);
    if (data.instruct || data.context) {
      result.notes.push("Instruct and context templates were left out. They format prompts for text-completion models; the services in this app take chat messages and need neither.");
    }
  } else if (typeof data.content === "string" && ("post_history" in data || "name" in data)) {
    // System prompt file
    addSystemPrompt(data, result, unknownMacros);
  } else if (typeof data.main_prompt === "string" || typeof data.jailbreak_prompt === "string") {
    // Very old Chat Completion preset
    const old: [string, string, InstructionPosition][] = [
      ["Main prompt", str(data.main_prompt), "before_context"],
      ["Auxiliary prompt", str(data.nsfw_prompt), "before_context"],
      ["Post-history instructions", str(data.jailbreak_prompt), "after_context"],
    ];
    for (const [name, raw, position] of old) {
      const { text, unknown } = cleanMacros(raw);
      if (!text) continue;
      unknown.forEach((m) => unknownMacros.add(m));
      result.parts.push({ id: partId(), name, content: text, role: "system", position, enabled: true, order: 0 });
    }
  } else if (data.input_sequence !== undefined || data.story_string !== undefined) {
    throw new Error("This is an instruct or context template. Those only format text-completion models, so there are no instructions in it to import. Import a Chat Completion preset or a system prompt instead.");
  } else {
    throw new Error("This file isn't a SillyTavern preset this app can read.");
  }

  result.parts = result.parts.map((p, order) => ({ ...p, order }));
  if (result.parts.length === 0) {
    throw new Error(`No instructions found in this preset${result.skipped.length ? ` (${result.skipped.length} slots are filled by the app itself)` : ""}.`);
  }
  if (unknownMacros.size > 0) {
    result.notes.push(`Left as plain text, because this app only fills {{char}} and {{user}}: ${[...unknownMacros].join(", ")}.`);
  }
  return result;
}
