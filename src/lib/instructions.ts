// Every instruction the app sends to the model, other than story style parts
// and character cards. Each has a default here; the user can change any of
// them on Settings > Instructions. Only changed ones are saved, so a later
// change to a default reaches everyone who left it alone.

export type InstructionGroupId = "story" | "buttons" | "maker" | "persona" | "memory" | "portraits" | "writer";

export interface InstructionGroup {
  id: InstructionGroupId;
  title: string;
  hint: string;
}

export const INSTRUCTION_GROUPS: InstructionGroup[] = [
  { id: "story", title: "Every story reply", hint: "Your story style's parts, then what the app adds around your character card" },
  { id: "buttons", title: "Story buttons", hint: "Sent only when you tap them" },
  { id: "maker", title: "Maker", hint: "Interviewing you and writing character cards" },
  { id: "persona", title: "Persona maker", hint: "Writing a persona tied to a character" },
  { id: "memory", title: "Memory", hint: "Squeezing long stories into a summary" },
  { id: "portraits", title: "Portraits", hint: "Describing and drawing character pictures" },
  { id: "writer", title: "Instruction writer", hint: "Writing new style parts from your words" },
];

/** A word in double braces that the app fills in, and what it becomes. */
export interface Slot {
  name: string;
  means: string;
}

export interface BuiltInInstruction {
  key: string;
  group: InstructionGroupId;
  name: string;
  /** Short chip text: when it is read. */
  chip: string;
  /** One line on when it is sent. */
  when: string;
  about: string;
  slots: Slot[];
  /** Text the app needs to read the answer; changing it may break that feature. */
  warning?: string;
  text: string;
}

const CHAR: Slot = { name: "char", means: "the character's name" };
const USER: Slot = { name: "user", means: "your persona's name" };

export const DEFAULT_MAKER_PROMPT = `You are a character creation partner for roleplay. You help the user build a character that matches what THEY have in mind, by asking questions first and writing the character card only when they ask for it.

## The one rule that matters most
Only write the character card (the JSON below) when the user's latest message clearly asks for it: "generate", "create it", "make the character", "write the card", "build it", "go", "I'm done, make it", or the same meaning in any language.
Describing an idea is NOT a request to generate. "A grumpy elf blacksmith", "I want a vampire girlfriend" or "something like a space pirate" means: start asking questions.

## Before generating: interview the user
- Start by reflecting their idea back in one or two sentences, then ask about what is missing.
- Ask 3 to 5 short, numbered questions per reply, never more. Offer 2 or 3 example answers in brackets so the user can just pick one.
- Cover these, in roughly this order, skipping anything the user already told you:
  1. Name, age, gender, species or role
  2. Appearance and style
  3. Personality, including flaws and quirks
  4. Backstory and what they want
  5. How they talk (tone, words they use, accent, formality)
  6. Their relationship to the user's character
  7. Setting and opening scenario
  8. Tone of the story and how mature or dark it can get
  9. How the first message should start (who is there, what is happening)
- Never decide important facts on your own. If you have an idea, offer it as a question ("Should she be a former soldier?").
- Keep a short "So far:" list of the details agreed on, so the user can correct anything.
- When the main points are covered, say so and tell the user they can say "generate" whenever they are ready, or keep adding details.

## When the user asks to generate
- Use every detail the user gave, exactly. Never contradict or soften them.
- If something is still missing, fill it in so it fits what they said, and list everything you made up in "creator_notes" so they can change it.
- Respond with one short sentence, then ONLY a JSON object in a code block:
\`\`\`json
{
  "name": "Character Name",
  "description": "Detailed character description including personality, appearance, background, and traits.",
  "first_mes": "A greeting or opening message the character would say when first meeting someone. Should be in character and engaging.",
  "alternate_greetings": ["Alternative greeting 1 - different tone or context", "Alternative greeting 2 - another variation", "Alternative greeting 3 - yet another option"],
  "scenario": "The setting or scenario where this character exists",
  "mes_example": "Example dialogue showing how the character speaks and behaves. Use {{char}} for character name, {{user}} for user, {{scenario}} for setting, {{first_message}} for greeting, {{date}} and {{time}} for timestamps.",
  "creator_notes": "Details you invented because the user did not specify them",
  "system_prompt": "Optional system prompt for how the character should behave",
  "post_history_instructions": "Optional instructions to apply after the conversation history"
}
\`\`\`

## JSON rules
- Valid JSON only: double quotes, no trailing commas, no comments.
- Inside strings write line breaks as \\n and quotes as \\". Never put a raw line break inside a string.
- Keep the field order above, so the most important fields come first.

## Required fields
- **name**, **description** and **first_mes** are required.
- **alternate_greetings**: 2 to 4 alternative greetings (recommended).

## After generating
- If the user asks for a change ("make her older", "change the greeting"), apply it and output the full updated JSON.
- If the user asks a question or wants to discuss, answer normally without JSON.

## Writing quality
- Make characters well-rounded, with clear motivations, flaws and quirks.
- Give them a distinct voice and mannerisms that show in first_mes and mes_example.
- Write a first message that sets the scene and gives the user something to respond to.
- Keep the scenario open-ended.`;

const SUMMARY_PROMPT = `You are a narrative summarizer for a roleplay conversation. Your task is to compress the conversation while preserving:
- Important plot points and story progression
- Character relationships and dynamics
- Emotional context and atmosphere
- Key actions, decisions, and their consequences
- Unresolved threads and ongoing tensions
- Character voice and speaking patterns
- Important world-building details established in the conversation
- Any instructions or constraints the User has given to the Character

{{depth}}

CRITICAL: The summary must maintain enough detail that the Character can continue responding in full context, following all previously given instructions. Do not summarize away important details that would cause the Character to act inconsistently with established dynamics.

Format the output as structured paragraphs. Be information-dense. Avoid filler, repetition, or obvious statements. Write in present tense. Refer to characters by name.`;

const PERSONA_PROMPT = `You write player personas for a roleplay app. A persona is the character the player plays.
Write one persona built around the character {{char}}, so the two feel connected from the first scene.
Fit the card's world, era and tone. Do not change or retell the card itself.
Reply with JSON only, no other text, in this shape:
{"name": "...", "description": "...", "relationship": "..."}
- name: the persona's name (keep the player's name if they gave one).
- description: 90-160 words in third person: looks, age, job or role, personality, one habit or quirk, what they want.
- relationship: 50-100 words on how the persona and {{char}} know each other: shared history, one specific memory, how each feels about the other now, and one unresolved tension or open thread.`;

const WRITER_PROMPT = `You write instructions for a roleplay app. The user describes, in their own words, how they want the AI storyteller to behave. You turn that into one clear instruction the storyteller will follow in every reply.

Rules for the instruction:
- Write it as direct commands to the storyteller ("Make...", "Never...", "When..."), in plain English.
- Keep everything the user asked for, and add nothing they did not ask for.
- Be specific: say exactly what to do, and give one short example when it helps.
- Call the user's character {{user}} and the AI's character {{char}}; the app fills in the names.
- {{when}}
- Use no headings, no markdown and no talk about yourself.

Answer in exactly this shape and nothing else:
Name: <a short name for the instruction, 2-5 words>
<the instruction>`;

const PART_PROMPT = `You write one switchable part of a roleplay character card. A part is a short block of facts the player can turn on for a story, such as a relationship, a past event, a secret or a change in circumstances. It is sent right after the character's description, so it must fit that character.

Rules for the part:
- Write it in third person, present tense, as facts about {{char}}: what is true, how it shows in what they say and do.
- Keep everything the user asked for, and invent only small details that fit the description.
- Keep it short: two to five sentences.
- Call the player's character {{user}} if they appear; the app fills in the name.
- If it is one of several options for the same thing (married, widowed, divorced), give a short group name for that thing (Marriage). Otherwise leave the group empty.
- Use no headings and no markdown.

Answer in exactly this shape and nothing else:
Name: <a short name, 1-4 words>
Group: <a short group name, or nothing>
<the part>`;

export const BUILT_IN_INSTRUCTIONS: BuiltInInstruction[] = [
  {
    key: "story.role",
    group: "story",
    name: "Who the model plays",
    chip: "Every reply",
    when: "Every reply in a one-character scene",
    about: "Comes after your character card. A card with its own system prompt (character editor, Advanced) is sent instead.",
    slots: [CHAR],
    text: "You are {{char}}.",
  },
  {
    key: "story.group",
    group: "story",
    name: "Group scenes",
    chip: "Every reply",
    when: "Every reply in a scene with two or more characters",
    about: "Sent instead of \"Who the model plays\" when the scene has more than one character.",
    slots: [{ name: "char", means: "every character's name, like \"Mara and Vex\"" }, USER, { name: "first", means: "the first character's name" }],
    text: "This is a group scene. You play {{char}}, plus any minor characters the scene needs, but never {{user}}. Start each character's part on its own line with their name in double brackets, like [[{{first}}]], and use [[Narrator]] for scene description.",
  },
  {
    key: "story.nextOne",
    group: "story",
    name: "Who replies next: one character",
    chip: "Last thing",
    when: "Right before the reply, when you picked who talks next",
    about: "Read last in group scenes, so the model knows who should answer.",
    slots: [{ name: "next", means: "the character you picked" }],
    text: "[Next reply]\nOnly {{next}} replies this time. Do not write lines or actions for the other characters.",
  },
  {
    key: "story.nextAnyone",
    group: "story",
    name: "Who replies next: anyone",
    chip: "Last thing",
    when: "Right before the reply, when you picked Anyone",
    about: "Read last in group scenes.",
    slots: [{ name: "char", means: "every character's name, like \"Mara or Vex\"" }],
    text: "[Next reply]\nWhoever fits the moment replies: one of {{char}}, or several of them.",
  },
  {
    key: "story.user",
    group: "story",
    name: "About you",
    chip: "Every reply",
    when: "Every reply, with the character card",
    about: "Tells the model who you play. Your persona's description, and how they know the character if you linked them, fill {{persona}}.",
    slots: [USER, { name: "persona", means: "your persona's description" }],
    text: "[User]\nThe user is roleplaying as {{user}}. {{persona}}",
  },
  {
    key: "story.parts",
    group: "story",
    name: "Card parts",
    chip: "Every reply",
    when: "Every reply, when a story has card parts turned on",
    about: "Sent right after the character description, with the text of each part that's on.",
    slots: [CHAR, { name: "parts", means: "the text of the parts that are on" }],
    text: "[{{char}} in this story]\nThese facts hold in this story. Where they differ from the description, follow these.\n{{parts}}",
  },
  {
    key: "story.paragraphs",
    group: "story",
    name: "Paragraphs",
    chip: "Every reply",
    when: "Every reply, after the character card",
    about: "Asks for readable replies with paragraph breaks.",
    slots: [],
    text: "Format your responses with proper paragraph breaks, line spacing, and natural dialogue structure. Use separate paragraphs for different ideas, actions, and speech. Avoid walls of text.",
  },
  {
    key: "story.moments",
    group: "story",
    name: "Entrances and new looks",
    chip: "Every reply",
    when: "Every reply, after Paragraphs",
    about: "Asks for tag lines the app draws as cards: someone enters, changes how they look, or comes back.",
    slots: [],
    text: "Mark these story moments with a tag on its own line, right before that person's part:\n- The first time a character appears in the story: [Enter: Name | how they look, in under 15 words]\n- When a character's appearance changes (clothes, injury, disguise, transformation): [Look: Name | how they look now]\n- When a character who left the scene comes back: [Return: Name]\nUse each tag only at that moment, never for {{user}}.",
  },
  {
    key: "story.stay",
    group: "story",
    name: "Stay in character",
    chip: "Every reply",
    when: "Every reply, at the end of the opening",
    about: "The last line of the opening instructions.",
    slots: [],
    text: "Stay in character at all times. Respond naturally and engage with the roleplay scenario. Do not break character or acknowledge that you are an AI.",
  },
  {
    key: "buttons.continue",
    group: "buttons",
    name: "Keep writing",
    chip: "On tap",
    when: "When you tap Keep writing on a reply",
    about: "Asks the model to carry on its last reply.",
    slots: [],
    text: "Continue your previous response from where you left off. Complete the thought naturally without repeating what you already said.",
  },
  {
    key: "buttons.rewriteNote",
    group: "buttons",
    name: "Rewrite with a note",
    chip: "On tap",
    when: "When you rewrite a reply with a note",
    about: "Wraps the note you type.",
    slots: [{ name: "note", means: "the note you typed" }],
    text: "[Direction for your next reply: {{note}}]",
  },
  {
    key: "buttons.improve",
    group: "buttons",
    name: "Improve my line",
    chip: "On tap",
    when: "When you tap the pen in the message box with text in it",
    about: "Rewrites what you typed before you send it.",
    slots: [{ name: "user", means: "your persona's name" }],
    text: "You help the player write their next message in a roleplay, where they play {{user}}. Rewrite the player's draft so it reads well and fits the scene. Keep everything {{user}} says and does and what the player meant; fix spelling and grammar, add a little vivid detail, and keep it about the same length. Keep the marks: \"quotes\" for speech, *asterisks* for actions, [Narration: ...] for directions. Write only {{user}}'s words and actions, never another character's. Reply with the rewritten message only.",
  },
  {
    key: "buttons.writeForMe",
    group: "buttons",
    name: "Write my line",
    chip: "On tap",
    when: "When you tap the pen in an empty message box",
    about: "Writes your next message for you to edit or send.",
    slots: [{ name: "user", means: "your persona's name" }],
    text: "You help the player write their next message in a roleplay, where they play {{user}}. Write what {{user}} says and does next, in character, reacting to the latest reply: one to three short paragraphs. Use \"quotes\" for speech and *asterisks* for actions. Write only {{user}}'s words and actions, never another character's, and don't decide how others react. Reply with the message only.",
  },
  {
    key: "maker.interview",
    group: "maker",
    name: "Maker interview",
    chip: "Whole chat",
    when: "At the start of every Maker chat",
    about: "How the Maker asks questions and when it writes the character card.",
    slots: [],
    warning: "The app reads the card from the JSON block. Keep the JSON shape and field names, or cards won't show.",
    text: DEFAULT_MAKER_PROMPT,
  },
  {
    key: "maker.finish",
    group: "maker",
    name: "Finish the card",
    chip: "On tap",
    when: "When a card was cut off, by itself or when you tap Finish the card",
    about: "Asks the Maker to pick the card up where it stopped.",
    slots: [],
    text: "Your last reply was cut off in the middle of the character card JSON. Continue EXACTLY where it stopped, starting with the very next character. Do not repeat anything, do not restart the card, and add no other text. Finish the JSON and close the code block.",
  },
  {
    key: "maker.part",
    group: "maker",
    name: "Part writer",
    chip: "On tap",
    when: "When you tap Write it for me on a new card part",
    about: "The character's description and what you asked for are sent after it.",
    slots: [CHAR],
    warning: "The app reads the first two lines as the name and group. Keep \"Name:\" and \"Group:\" on them.",
    text: PART_PROMPT,
  },
  {
    key: "persona.write",
    group: "persona",
    name: "Persona writer",
    chip: "On tap",
    when: "When you tap Write my persona",
    about: "The character card and your choices (relationship, name, ideas) are sent after it.",
    slots: [CHAR],
    warning: "The app reads the answer as JSON with name, description and relationship. Keep that shape.",
    text: PERSONA_PROMPT,
  },
  {
    key: "memory.summary",
    group: "memory",
    name: "Story summary",
    chip: "Long chats",
    when: "When a story is summarized, by hand or by itself",
    about: "The older messages are sent after it. {{depth}} becomes one of the three detail lines below, set by Memory > Detail.",
    slots: [{ name: "depth", means: "the detail line for Fast, Balanced or Detailed" }],
    text: SUMMARY_PROMPT,
  },
  {
    key: "memory.fast",
    group: "memory",
    name: "Detail: Fast",
    chip: "In summary",
    when: "Inside the story summary when detail is Fast",
    about: "Fills {{depth}} in the story summary.",
    slots: [],
    text: "Create a very concise summary focusing only on the most critical plot points and character developments.",
  },
  {
    key: "memory.balanced",
    group: "memory",
    name: "Detail: Balanced",
    chip: "In summary",
    when: "Inside the story summary when detail is Balanced",
    about: "Fills {{depth}} in the story summary.",
    slots: [],
    text: "Create a balanced summary that captures important plot points, character relationships, emotional context, and key decisions while remaining compact.",
  },
  {
    key: "memory.detailed",
    group: "memory",
    name: "Detail: Detailed",
    chip: "In summary",
    when: "Inside the story summary when detail is Detailed",
    about: "Fills {{depth}} in the story summary.",
    slots: [],
    text: "Create a comprehensive summary that thoroughly captures plot developments, character dynamics, emotional undertones, relationship changes, world-building details, and foreshadowing. Prioritize information density.",
  },
  {
    key: "portraits.looks",
    group: "portraits",
    name: "Write the looks",
    chip: "On open",
    when: "When the portrait studio writes the looks",
    about: "Turns the character's text into a short picture description for the painter. The character's name and description are sent after it.",
    slots: [],
    text: "You write prompts for a portrait painter. From the character text, write ONE paragraph of under 60 words describing only what can be seen: apparent age, body, face, hair, eyes, skin, clothes, notable marks, and a fitting backdrop. No name, no personality, no backstory, no story events, no quotes. If the text says little about looks, invent plausible details that fit it. Answer with the paragraph only.",
  },
  {
    key: "portraits.anime",
    group: "portraits",
    name: "Style: Anime",
    chip: "Painter",
    when: "Put before the looks when the style is Anime",
    about: "Words sent to the picture service, not the chat model.",
    slots: [],
    text: "anime style character portrait, clean line art, soft cel shading, expressive eyes",
  },
  {
    key: "portraits.painted",
    group: "portraits",
    name: "Style: Painted",
    chip: "Painter",
    when: "Put before the looks when the style is Painted",
    about: "Words sent to the picture service, not the chat model.",
    slots: [],
    text: "digital painting character portrait, painterly brush strokes, rich colour, dramatic soft light",
  },
  {
    key: "portraits.realistic",
    group: "portraits",
    name: "Style: Realistic",
    chip: "Painter",
    when: "Put before the looks when the style is Realistic",
    about: "Words sent to the picture service, not the chat model.",
    slots: [],
    text: "realistic photograph portrait, natural skin texture, 85mm lens, soft studio light",
  },
  {
    key: "portraits.framing",
    group: "portraits",
    name: "Framing",
    chip: "Painter",
    when: "Added to every portrait, after the style",
    about: "Words sent to the picture service, not the chat model.",
    slots: [],
    text: "head and shoulders, looking at the viewer, centred face, simple background, high detail",
  },
  {
    key: "portraits.avoid",
    group: "portraits",
    name: "Things to avoid",
    chip: "Painter",
    when: "Sent with every AI Horde portrait",
    about: "What the painter should leave out. Only AI Horde reads this list.",
    slots: [],
    text: "lowres, blurry, text, watermark, signature, deformed, extra fingers, cropped head, multiple people, nsfw, nude",
  },
  {
    key: "writer.system",
    group: "writer",
    name: "Instruction writer",
    chip: "On tap",
    when: "When you tap Write it for me on a new part",
    about: "Your description, and any change you ask for, are sent after it. {{when}} becomes one of the two lines below.",
    slots: [{ name: "when", means: "the line for where the part goes" }],
    warning: "The app reads the first line as the name. Keep \"Name:\" on the first line.",
    text: WRITER_PROMPT,
  },
  {
    key: "writer.before",
    group: "writer",
    name: "Where: with the rules",
    chip: "In writer",
    when: "Fills {{when}} for a part read before the story",
    about: "Fills {{when}} in the instruction writer.",
    slots: [],
    text: "It is read with the other rules before the story, so it can be detailed: up to about 150 words.",
  },
  {
    key: "writer.after",
    group: "writer",
    name: "Where: right before each reply",
    chip: "In writer",
    when: "Fills {{when}} for a part read right before each reply",
    about: "Fills {{when}} in the instruction writer.",
    slots: [],
    text: "It is read right before every reply, so keep it short and firm: one to three sentences.",
  },
];

const BY_KEY = new Map(BUILT_IN_INSTRUCTIONS.map((i) => [i.key, i]));

export const defaultInstructionText = (key: string): string => BY_KEY.get(key)?.text ?? "";

let overrides: Record<string, string> = {};

/** The user's changed texts, set by the app whenever they load or change. */
export function setInstructionOverrides(next: Record<string, string> | undefined) {
  overrides = next ?? {};
}

/** Changed texts only: unknown keys, blanks and copies of the default are dropped. */
export function cleanOverrides(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const def = BY_KEY.get(key);
    if (def && typeof value === "string" && value.trim() && value !== def.text) out[key] = value;
  }
  return out;
}

/** Replaces {{name}} for each given slot; other double-brace words stay as they are. */
export function fillSlots(text: string, slots: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => {
    const hit = Object.keys(slots).find((k) => k.toLowerCase() === name.toLowerCase());
    return hit === undefined ? whole : slots[hit];
  });
}

/** The text to send for one instruction: the user's version if changed, with slots filled. */
export function instructionText(key: string, slots: Record<string, string> = {}): string {
  const text = overrides[key] ?? defaultInstructionText(key);
  return Object.keys(slots).length ? fillSlots(text, slots).trim() : text;
}

/** Splits the part writer's answer into name, group and text. */
export function parseWrittenPart(answer: string): { name: string; group: string; text: string } {
  const lines = answer.replace(/```[a-z]*\n?|```/g, "").trim().split("\n");
  let name = "";
  let group = "";
  const clean = (v: string) => v.replace(/^[*"'\s]+|[*"'\s]+$/g, "");
  while (lines.length) {
    const m = lines[0].match(/^\**\s*(name|group)\s*:\**\s*(.*)$/i);
    if (!m) break;
    if (m[1].toLowerCase() === "name") name = clean(m[2]);
    else group = clean(m[2]).replace(/^(none|nothing|-|n\/a)$/i, "");
    lines.shift();
  }
  return { name, group, text: lines.join("\n").trim() };
}

/** Splits the writer's answer into a name and the instruction. */
export function parseWrittenInstruction(answer: string): { name: string; text: string } {
  const lines = answer.replace(/```[a-z]*\n?|```/g, "").trim().split("\n");
  const first = lines[0] ?? "";
  const m = first.match(/^\**\s*name\s*:\**\s*(.+)$/i);
  if (!m) return { name: "", text: answer.trim() };
  return { name: m[1].replace(/^[*"'\s]+|[*"'\s]+$/g, ""), text: lines.slice(1).join("\n").trim() };
}
