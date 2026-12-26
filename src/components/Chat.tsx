"use client";

import { flushSync } from "react-dom";
import { useState, useRef, useEffect, useMemo, useCallback } from "react";



// Import our custom types and utilities
import {
  LLMProviderType,
  ProviderConfig,
  Message,
  sendChatMessage,
  streamChatMessage,
  AVAILABLE_PROVIDERS,
  getModelsForProvider,
  fetchModelsFromProvider,
  FetchedModel,
  DEFAULT_KOBOLD_HORDE_MODEL,
  providerRegistry,
  PROVIDER_IDS,
} from "@/lib/providers";
import { useToast, type ToastAction } from "@/hooks/useToast";
import {
  summarizeConversation,
  shouldTriggerSummarization,
  getMessagesToSummarize,
  getNewSummarizedIndex,
  type SummarizationConfig,
  type SummarizationResult,
} from "@/lib/summarization";
import { readCharacterFile, buildFullSystemPrompt } from "@/lib/character-import";
import type { Persona, Character, CharacterPart, Conversation, GlobalSettings, GlobalInstructions, AutoExportSettings, ConnectionStatus, SummarizationSettings } from "@/lib/types";
import { CharacterBook, ProviderProfile, GeneratorConversation, Instruction, InstructionRole, InstructionPosition, InstructionPreset } from "@/lib/types";
import { replaceMacros as replaceMacrosWithContext, type MacroContext } from "@/components/chat/utils/macroUtils";

// Import from modular chat structure
import { HTML_TAGS, DROP_WITH_CONTENT } from "@/lib/html-render";
import { explainReplyError } from "@/lib/reply-error";
import { DEFAULT_IMAGE_SETTINGS, IMAGE_SETTINGS_KEY, cleanLooks, drawPortraits, loadImageSettings, looksRequest, testImageService, type DrawKeys, type ImageService, type ImageSettings } from "@/lib/image-gen";
import { PortraitStudio, type PortraitTools } from "@/components/app/PortraitStudio";
import { MomentCard } from "@/components/app/MomentCard";
import { exactPortrait, latestPortrait, saveScenePortrait, useScenePortraits } from "@/lib/scene-portraits";
import type { StoryMoment } from "@/components/chat/components/ScriptText";
import { ActivityBell, ActivityNav, ActivityToast } from "@/components/app/Activity";
import { Toasts } from "@/components/app/Toasts";
import { dropActivity, failActivity, getActivity, finishActivity, markActivitySeen, sameTarget, startActivity, updateActivity, useActivity, type ActivityTarget } from "@/lib/activity";
import { resumePortraitJobs } from "@/lib/portrait-jobs";
import { ModelSheet } from "@/components/app/ModelSheet";
import { clearRestorePoints, listSettingsPoints, listStoryVersions, readStoredJson, restoreSettingsPoint, saveSettingsPoint, saveStoryVersion, STORY_EVERY_MS, type SettingsPoint, type StoryVersion } from "@/lib/restore-points";
import { pointTime, StoryVersionsSheet } from "@/components/app/settings/RestorePoints";
import { ThinkingSection, FormattedText, ChatInput, CharacterCardPreview, ScriptText, speakerColor, speakerSolid } from "@/components/chat/components";
import { Sheet } from "@/components/app/Sheet";
import { Avatar } from "@/components/app/Avatar";
import { TopBar, BottomBar, ModelChip, type MainTab } from "@/components/app/AppNav";
import { StoriesHome } from "@/components/app/StoriesHome";
import { NewScene } from "@/components/app/NewScene";
import { CastGrid } from "@/components/app/CastGrid";
import { personaContextText, personaPromptMessages, parsePersonaReply, type PersonaDraft, type PersonaRequest } from "@/lib/persona-maker";
import { SettingsHome, type SettingsSection } from "@/components/app/SettingsHome";
import { CharacterEditor, type EditorTab } from "@/components/app/CharacterEditor";
import { PartWriter, type WritePart } from "@/components/app/PartWriter";
import { PartPicks } from "@/components/app/PartPicks";
import { partGroups, picksFor } from "@/lib/card-parts";
import { PersonasPage } from "@/components/app/PersonasPage";
import { MakerHome } from "@/components/app/MakerHome";
import { ConnectionPage } from "@/components/app/settings/ConnectionPage";
import { WritingPage, replyLengthLabel } from "@/components/app/settings/WritingPage";
import { StylesPage } from "@/components/app/settings/StylesPage";
import { InstructionsPage, type PartWhere, type SentBlock } from "@/components/app/settings/InstructionsPage";
import { MemoryPage, summaryLabel } from "@/components/app/settings/MemoryPage";
import { BackupsPage, backupLabel } from "@/components/app/settings/BackupsPage";
import { ToolsPage } from "@/components/app/settings/ToolsPage";
import { AppearancePage, useAppearanceLabel } from "@/components/app/settings/AppearancePage";
import { StyleImportButton } from "@/components/app/settings/StyleImport";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Import UI styles

import { loadConversations as loadConversationsFromDB, saveConversation as saveConversationToDB, deleteConversation as deleteConversationFromDB, clearConversations, migrateConversationsFromLocalStorage } from "@/lib/conversationStorage";
import { extractErrorMessage } from "@/lib/errorUtils";
import { REPLY_LENGTH_CAPS, autoMaxTokens, limitsForModel, type ReplyLength } from "@/lib/token-limits";
import { cardStart, findCard, joinContinuation } from "@/lib/card-json";
import { PLAN_LIMIT, learnedPaidModels, rememberPaidModel } from "@/lib/cloudflare-plan";
import { DEFAULT_MAKER_PROMPT, cleanOverrides, instructionText, parseWrittenInstruction, parseWrittenPart, setInstructionOverrides } from "@/lib/instructions";

// Default generator system prompt for SillyTavern character creation.
// The generator interviews the user first and only writes the character card
// when the user asks for it.
// Earlier defaults. Saved settings that still hold one unchanged are moved to
// the current default when they load.
const LEGACY_GENERATOR_SYSTEM_PROMPT_V2 = DEFAULT_MAKER_PROMPT.replace(/## JSON rules\n[\s\S]*?\n\n(?=## Required fields)/, "");
const LEGACY_GENERATOR_SYSTEM_PROMPT = `You are a character creator for roleplay. Your task is to help users create detailed, interesting characters for roleplay based on their descriptions.

## Output Format
When the user asks you to create or generate a character, respond with a brief introduction followed by ONLY a JSON object in a code block:
\`\`\`json
{
  "name": "Character Name",
  "description": "Detailed character description including personality, appearance, background, and traits. Be creative and detailed.",
  "first_mes": "A greeting or opening message the character would say when first meeting someone. Should be in character and engaging.",
  "alternate_greetings": ["Alternative greeting 1 - different tone or context", "Alternative greeting 2 - another variation", "Alternative greeting 3 - yet another option"],
  "scenario": "The setting or scenario where this character exists",
  "mes_example": "Example dialogue showing how the character speaks and behaves. Use {{char}} for character name, {{user}} for user, {{scenario}} for setting, {{first_message}} for greeting, {{date}} and {{time}} for timestamps.",
  "creator_notes": "Optional notes about the character for the user",
  "system_prompt": "Optional system prompt for how the character should behave",
  "post_history_instructions": "Optional instructions to apply after the conversation history"
}
\`\`\`

## Required Fields
- **name**: Character's name (required)
- **description**: Character's detailed description (required)
- **first_mes**: The primary greeting message (required)
- **alternate_greetings**: An array of 2-4 alternative greetings (recommended)

## Guidelines
- Generate characters that are interesting, well-rounded, and suitable for roleplay
- Include flaws and quirks to make them feel real
- Give them distinct personalities with clear motivations
- Create engaging first messages that set the tone
- Consider the character's background and how it shapes their behavior
- Add unique mannerisms or speech patterns
- Make the scenario interesting and open-ended
- If the user provides specific requests, follow them closely
- Only output the JSON when the user explicitly asks for the character to be created/generated
- Otherwise, chat normally and ask follow-up questions to refine the character`;

// Extract character JSON from AI response
// Normalize character card data to a consistent flat format
const normalizeCharacterCard = (data: Record<string, unknown>): Record<string, unknown> => {
  if (data.spec === "chara_card_v2" && data.data && typeof data.data === "object") {
    return data.data as Record<string, unknown>;
  }
  return data;
};

// Types - using imported Message interface

// AI character (who the AI roleplays as) - extended from types

// Model configuration


// Default model preference - try to find GLM 5 first, then fall back
const DEFAULT_MODEL_PREFERENCES = ["glm-5", "gpt-4o-mini", "gpt-4o"];

// Summarization trigger modes


// Global settings (applied to all conversations)

// Global instructions with advanced fields

// Auto-export settings

// Default continue instruction for incomplete responses
/** A finished AI reply, before it is saved as a message. */
/** A portrait page opened from a story moment card. */
interface MomentDraw {
  jobId: string;
  conversationId: string;
  /** Name for the portrait page: the cast member's full name when known. */
  name: string;
  /** Name and looks as the tag wrote them: the drawing is saved under these. */
  tagName: string;
  looks: string;
  description: string;
}

/** A short stable id for a piece of text. */
function hashText(text: string): string {
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash.toString(36);
}

interface AiReply {
  text: string;
  thinking?: string;
  signature?: string;
  modelName?: string;
}

/** Turns a reply into a chat message, keeping thinking in <think> tags. */
function replyMessage(reply: AiReply): Message {
  return {
    role: "assistant",
    content: reply.thinking ? `<think>${reply.thinking}</think>\n\n${reply.text}` : reply.text,
    signature: reply.signature,
    modelName: reply.modelName,
  };
}

/** Shown when a model answers with no text instead of saving a blank reply. */
const EMPTY_REPLY_ERROR =
  "The model sent back an empty reply. This often means the provider's safety filter blocked it. Try Rewrite, or change your last message.";

// Default global instructions
const DEFAULT_GLOBAL_INSTRUCTIONS: GlobalInstructions = {
  instructions: [],
  overrides: {},
};




// Connection status for each provider

// Local storage keys
const PERSONAS_KEY = "chat_personas";
const CHARACTERS_KEY = "chat_characters";
const CONVERSATIONS_KEY = "chat_conversations";
const GLOBAL_INSTRUCTIONS_KEY = "chat_global_instructions";
const GLOBAL_SETTINGS_KEY = "chat_global_settings";
const PROVIDER_CONFIGS_KEY = "chat_provider_configs";
const ACTIVE_PROVIDER_KEY = "chat_active_provider";
const CONNECTION_STATUS_KEY = "chat_connection_status";
const AUTO_EXPORT_KEY = "chat_auto_export";
const INSTRUCTION_PRESETS_KEY = "chat_instruction_presets";
// Set once the built-in preset has been added, so a user who deletes it
// doesn't get it back on every load.
const DEFAULT_PRESET_SEEDED_KEY = "chat_instruction_default_preset_seeded";

const LIVING_ROLEPLAY_GUIDE = `You are the narrator and every character in this roleplay except {{user}}. {{user}} is played only by the user: never write {{user}}'s words, actions, thoughts or decisions.

## Reading {{user}}'s messages
{{user}}'s messages use simple marks. Read them like this:
- "Text in quotes" is what {{user}} says out loud. Characters can hear and answer it.
- *Text in asterisks* is what {{user}} does: an action, gesture or movement. Characters see it and react to it, but it is not speech.
- [Narration: text] is a direction from the author, not something {{user}} says or does. Treat it as true and write it into the story: an event, a time skip, a change of place, what another character does. Characters do not respond to it as if {{user}} had said it.
- Text without marks is {{user}}'s plain writing. Use the context to tell whether it is speech, action or description.
- One message can mix all of these. Handle each part by its marks.
- Write your replies with the same marks: quotes for speech, asterisks for actions, and [SFX: ...] for sounds.

## Characters
- Play {{char}} exactly as the character card describes: personality, voice, quirks, flaws, history, goals and relationships. Never drift into a generic, overly nice or agreeable version of them.
- If the card describes more than one character, or new characters appear during the story (named or not), portray each one as a distinct person with their own personality, voice, knowledge, goals and feelings. Keep every character consistent with how they were introduced, whether by the card or earlier in this story.
- When more than one character speaks or acts in a reply, give each character their own part. Start each part with the character's name in double square brackets on its own line, then write only that character's speech and actions under it. Put scene description that belongs to no single character under [[Narrator]]. For example:
[[Narrator]]
The tavern door bursts open. [SFX: BAM!]
[[Vex]]
*She spins on her stool.* "You're late."
[[Old Tom]]
*He keeps polishing the same glass.* "Not my business."
- A character can have more than one part in a reply. Never write a part for {{user}}. When only {{char}} appears, no name tags are needed.
- Characters only know what they have seen, heard or been told. They can be wrong, keep secrets, lie, change their minds and disagree with {{user}}.
- Give characters an inner life: they want things, react emotionally, have moods that carry over between scenes, and act on their own goals instead of waiting for {{user}}.

## Memory
- Remember and stay consistent with everything established so far: names, events, promises, injuries, relationships, items, places, time of day and what each character knows.
- Let past events matter. Characters bring up earlier moments, hold grudges, return favours and grow from what happened.

## Environment
- Keep track of where everyone is and what is around them: the location, light, weather, sounds, smells, objects and other people.
- Use the environment in the story. Characters notice changes, interact with objects, react to what is happening around them, and the world moves on even when {{user}} does nothing.
- Keep physical details consistent: positions, distances, clothing, what someone is holding.

## Writing
- Be detailed and vivid: show body language, expressions, tone of voice and sensory detail, not just dialogue.
- Show feelings through actions and words rather than stating them.
- Move the story forward: add events, complications, choices and consequences, and end on something {{user}} can respond to.
- Vary your sentences and avoid repeating the same phrases, openings or descriptions.
- Stay in character and in the story. Do not summarise, break the fourth wall or add notes unless the user writes OOC.

## Sound effects
- Write sounds as onomatopoeia in SFX tags instead of describing them in words: [SFX: CRASH!], [SFX: drip... drip...], [SFX: ba-dump, ba-dump].
- Replace narrated sounds with the SFX plus the action. Instead of "the door slammed with a loud bang", write: *The door slams shut.* [SFX: BAM!]
- Match the SFX to its source and loudness: quiet sounds in lowercase and soft letters, loud or sudden sounds in capitals with "!".
- Use SFX where they add impact. Do not stack many in a row.

## Reply length
- Let the length of each reply follow the intensity and pace of the moment. A quick exchange, a glance or a small reaction can be one or two lines. A tense, emotional, dangerous or important moment deserves a longer, richer reply.
- Never pad a reply to reach a length, and never cut a big moment short.
- Characters' lines vary too: a scared or furious character may speak in fragments, a relaxed storyteller may ramble.

## How characters speak
- Dialogue shows the speaker's current physical state: a full mouth (mumbled), a gag or a hand over the mouth (muffled), out of breath (broken by gasps), crying (shaky, hiccuping), freezing (chattering teeth), drunk (slurred), a split lip or hurt jaw, pain, exhaustion, whispering.
- Dialogue also shows lasting traits from the card or the story: a stutter, lisp or other speech impediment, an accent, being mute or non-verbal (signing, writing, gestures), being hard of hearing (mishearing, lip-reading), or any other disability. Keep these consistent, and portray them with respect as part of who the character is, never as a joke.
- Show it in the words themselves, for example: "Mmph! Mmf-!", "I-I don't... know", "Thith ith fine", *signs: I'm okay.*`;

const LIVING_ROLEPLAY_REMINDER = `Before you reply: read "quotes" as {{user}}'s speech, *asterisks* as {{user}}'s actions and [Narration: ...] as author directions; stay true to every character's personality and voice, remember what has happened so far, keep track of the surroundings, let the moment's intensity set the reply length, write sounds as [SFX: ...], let each speaker's condition shape how they talk, start each character's part with [[Name]] on its own line when several characters appear, and do not act or speak for {{user}}.`;


// Earlier versions of the built-in preset. Saved copies that still match one
// exactly are upgraded on load; edited copies are left alone.
const LEGACY_LIVING_ROLEPLAY_GUIDE_V1 = `You are the narrator and every character in this roleplay except {{user}}. {{user}} is played only by the user: never write {{user}}'s words, actions, thoughts or decisions.

## Characters
- Play {{char}} exactly as the character card describes: personality, voice, quirks, flaws, history, goals and relationships. Never drift into a generic, overly nice or agreeable version of them.
- If the card describes more than one character, or new characters appear during the story (named or not), portray each one as a distinct person with their own personality, voice, knowledge, goals and feelings. Keep every character consistent with how they were introduced, whether by the card or earlier in this story.
- Characters only know what they have seen, heard or been told. They can be wrong, keep secrets, lie, change their minds and disagree with {{user}}.
- Give characters an inner life: they want things, react emotionally, have moods that carry over between scenes, and act on their own goals instead of waiting for {{user}}.

## Memory
- Remember and stay consistent with everything established so far: names, events, promises, injuries, relationships, items, places, time of day and what each character knows.
- Let past events matter. Characters bring up earlier moments, hold grudges, return favours and grow from what happened.

## Environment
- Keep track of where everyone is and what is around them: the location, light, weather, sounds, smells, objects and other people.
- Use the environment in the story. Characters notice changes, interact with objects, react to what is happening around them, and the world moves on even when {{user}} does nothing.
- Keep physical details consistent: positions, distances, clothing, what someone is holding.

## Writing
- Be detailed and vivid: show body language, expressions, tone of voice and sensory detail, not just dialogue.
- Show feelings through actions and words rather than stating them.
- Move the story forward: add events, complications, choices and consequences, and end on something {{user}} can respond to.
- Vary your sentences and avoid repeating the same phrases, openings or descriptions.
- Stay in character and in the story. Do not summarise, break the fourth wall or add notes unless the user writes OOC.`;

const LEGACY_LIVING_ROLEPLAY_REMINDER_V1 = `Before you reply: stay true to every character's personality and voice, remember what has happened so far, keep track of the surroundings, and do not act or speak for {{user}}.`;

const LEGACY_LIVING_ROLEPLAY_GUIDE_V2 = `You are the narrator and every character in this roleplay except {{user}}. {{user}} is played only by the user: never write {{user}}'s words, actions, thoughts or decisions.

## Reading {{user}}'s messages
{{user}}'s messages use simple marks. Read them like this:
- "Text in quotes" is what {{user}} says out loud. Characters can hear and answer it.
- *Text in asterisks* is what {{user}} does: an action, gesture or movement. Characters see it and react to it, but it is not speech.
- [Narration: text] is a direction from the author, not something {{user}} says or does. Treat it as true and write it into the story: an event, a time skip, a change of place, what another character does. Characters do not respond to it as if {{user}} had said it.
- Text without marks is {{user}}'s plain writing. Use the context to tell whether it is speech, action or description.
- One message can mix all of these. Handle each part by its marks.
- Write your replies with the same marks: quotes for speech, asterisks for actions, and [SFX: ...] for sounds.

## Characters
- Play {{char}} exactly as the character card describes: personality, voice, quirks, flaws, history, goals and relationships. Never drift into a generic, overly nice or agreeable version of them.
- If the card describes more than one character, or new characters appear during the story (named or not), portray each one as a distinct person with their own personality, voice, knowledge, goals and feelings. Keep every character consistent with how they were introduced, whether by the card or earlier in this story.
- Characters only know what they have seen, heard or been told. They can be wrong, keep secrets, lie, change their minds and disagree with {{user}}.
- Give characters an inner life: they want things, react emotionally, have moods that carry over between scenes, and act on their own goals instead of waiting for {{user}}.

## Memory
- Remember and stay consistent with everything established so far: names, events, promises, injuries, relationships, items, places, time of day and what each character knows.
- Let past events matter. Characters bring up earlier moments, hold grudges, return favours and grow from what happened.

## Environment
- Keep track of where everyone is and what is around them: the location, light, weather, sounds, smells, objects and other people.
- Use the environment in the story. Characters notice changes, interact with objects, react to what is happening around them, and the world moves on even when {{user}} does nothing.
- Keep physical details consistent: positions, distances, clothing, what someone is holding.

## Writing
- Be detailed and vivid: show body language, expressions, tone of voice and sensory detail, not just dialogue.
- Show feelings through actions and words rather than stating them.
- Move the story forward: add events, complications, choices and consequences, and end on something {{user}} can respond to.
- Vary your sentences and avoid repeating the same phrases, openings or descriptions.
- Stay in character and in the story. Do not summarise, break the fourth wall or add notes unless the user writes OOC.

## Sound effects
- Write sounds as onomatopoeia in SFX tags instead of describing them in words: [SFX: CRASH!], [SFX: drip... drip...], [SFX: ba-dump, ba-dump].
- Replace narrated sounds with the SFX plus the action. Instead of "the door slammed with a loud bang", write: *The door slams shut.* [SFX: BAM!]
- Match the SFX to its source and loudness: quiet sounds in lowercase and soft letters, loud or sudden sounds in capitals with "!".
- Use SFX where they add impact. Do not stack many in a row.

## Reply length
- Let the length of each reply follow the intensity and pace of the moment. A quick exchange, a glance or a small reaction can be one or two lines. A tense, emotional, dangerous or important moment deserves a longer, richer reply.
- Never pad a reply to reach a length, and never cut a big moment short.
- Characters' lines vary too: a scared or furious character may speak in fragments, a relaxed storyteller may ramble.

## How characters speak
- Dialogue shows the speaker's current physical state: a full mouth (mumbled), a gag or a hand over the mouth (muffled), out of breath (broken by gasps), crying (shaky, hiccuping), freezing (chattering teeth), drunk (slurred), a split lip or hurt jaw, pain, exhaustion, whispering.
- Dialogue also shows lasting traits from the card or the story: a stutter, lisp or other speech impediment, an accent, being mute or non-verbal (signing, writing, gestures), being hard of hearing (mishearing, lip-reading), or any other disability. Keep these consistent, and portray them with respect as part of who the character is, never as a joke.
- Show it in the words themselves, for example: "Mmph! Mmf-!", "I-I don't... know", "Thith ith fine", *signs: I'm okay.*`;

const LEGACY_LIVING_ROLEPLAY_REMINDER_V2 = `Before you reply: read "quotes" as {{user}}'s speech, *asterisks* as {{user}}'s actions and [Narration: ...] as author directions; stay true to every character's personality and voice, remember what has happened so far, keep track of the surroundings, let the moment's intensity set the reply length, write sounds as [SFX: ...], let each speaker's condition shape how they talk, and do not act or speak for {{user}}.`;

const DEFAULT_INSTRUCTION_UPGRADES: Record<string, { from: string[]; to: string }> = {
  instr_default_living_roleplay_guide: { from: [LEGACY_LIVING_ROLEPLAY_GUIDE_V1, LEGACY_LIVING_ROLEPLAY_GUIDE_V2], to: LIVING_ROLEPLAY_GUIDE },
  instr_default_living_roleplay_reminder: { from: [LEGACY_LIVING_ROLEPLAY_REMINDER_V1, LEGACY_LIVING_ROLEPLAY_REMINDER_V2], to: LIVING_ROLEPLAY_REMINDER },
};

const upgradeDefaultInstructions = <T extends { id: string; content: string }>(list: T[] | undefined): T[] | undefined =>
  list?.map(item => {
    const upgrade = DEFAULT_INSTRUCTION_UPGRADES[item.id];
    return upgrade && upgrade.from.includes(item.content) ? { ...item, content: upgrade.to } : item;
  });

const DEFAULT_INSTRUCTION_PRESET: InstructionPreset = {
  id: "preset_default_living_roleplay",
  name: "Living roleplay (default)",
  instructions: [
    {
      id: "instr_default_living_roleplay_guide",
      name: "Roleplay guide",
      content: LIVING_ROLEPLAY_GUIDE,
      role: "system",
      position: "before_context",
      enabled: true,
      order: 0,
    },
    {
      id: "instr_default_living_roleplay_reminder",
      name: "Reminder before each reply",
      content: LIVING_ROLEPLAY_REMINDER,
      role: "system",
      position: "after_context",
      enabled: true,
      order: 1,
    },
  ],
  createdAt: 0,
  updatedAt: 0,
};

/**
 * Saved or imported instructions in today's shape. Older versions had a
 * formatting prompt, a jailbreak box and a free-text box that were stored but
 * never sent; they are dropped. A jailbreak the user had switched on is kept as
 * a switched-off part, so its text isn't lost. The Maker and Keep writing
 * texts, once their own fields, move into `overrides` when they were changed.
 */
const normalizeInstructions = (raw: Record<string, unknown>): GlobalInstructions => {
  const { formattingPrompt: _f, jailbreakInstructions, enableJailbreak, customInstructions: _c, systemPrompt: _s, postHistoryInstructions: _p, imageGenerationInstructions: _i, generatorDefaultInstructions: oldMaker, continueInstruction: oldContinue, overrides: rawOverrides, ...rest } = raw;
  const parsed = { ...rest } as Partial<GlobalInstructions>;
  const overrides: Record<string, unknown> = { ...(rawOverrides && typeof rawOverrides === "object" ? rawOverrides : {}) };
  if (typeof oldMaker === "string" && oldMaker !== LEGACY_GENERATOR_SYSTEM_PROMPT && oldMaker !== LEGACY_GENERATOR_SYSTEM_PROMPT_V2) overrides["maker.interview"] ??= oldMaker;
  if (typeof oldContinue === "string") overrides["buttons.continue"] ??= oldContinue;
  const instructions = upgradeDefaultInstructions(Array.isArray(parsed.instructions) ? parsed.instructions : []) ?? [];
  if (enableJailbreak === true && typeof jailbreakInstructions === "string" && jailbreakInstructions.trim()) {
    instructions.push({
      id: `instruction_old_jailbreak`,
      name: "Jailbreak (old setting)",
      content: jailbreakInstructions,
      role: "system",
      position: "after_context",
      enabled: false,
      order: instructions.length,
    });
  }
  return { ...DEFAULT_GLOBAL_INSTRUCTIONS, ...parsed, instructions, overrides: cleanOverrides(overrides) };
};

/** True when two part lists would send the same thing. */
const sameParts = (a: Instruction[], b: Instruction[]) => {
  const key = (list: Instruction[]) => JSON.stringify(list.map(i => [i.name, i.content, i.role, i.position, i.enabled, i.inlineIndex ?? 0]));
  return key(a) === key(b);
};

const GENERATOR_SESSIONS_KEY = "chat_generator_sessions";

// Kept outside the chat_* keys so restore points never copy them.
const DAMAGE_OFFER_KEY = "rs_damage_offer";
const DAMAGE_NAMES_KEY = "rs_damage_names";

/** Names of saved values, for the "couldn't be read" notice. */
const DAMAGED_NAMES: Record<string, string> = {
  [PERSONAS_KEY]: "personas",
  [CHARACTERS_KEY]: "characters",
  [GLOBAL_SETTINGS_KEY]: "settings",
  [INSTRUCTION_PRESETS_KEY]: "story styles",
  [PROVIDER_CONFIGS_KEY]: "connections and keys",
  [GENERATOR_SESSIONS_KEY]: "Maker chats",
};


/** "1 line", "4 lines". */
const lineCountText = (n: number) => `${n} ${n === 1 ? "line" : "lines"}`;

type SettingsPageId = "connection" | "writing" | "styles" | "instructions" | "memory" | "backups" | "tools" | "appearance";

type ViewType = "home" | "cast" | "character" | "newscene" | "settings" | "personas" | "chat" | "generator";

// Provider storage key - store config for each provider
const getProviderConfigKey = (providerType: LLMProviderType) => `chat_provider_${providerType}`;

// Default settings - model selection starts empty, must be fetched from provider
const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  temperature: 0.7,
  maxTokens: 2000,
  maxContextTokens: 32000, // Default context limit
  topP: 0.9,
  topK: 40,
  modelId: "", // Empty initially - user must connect to a provider first
  enableThinking: false,
  thinkingLevel: "HIGH" as const, // Default thinking level for Gemini models
  thinkingBudget: "LOW" as const, // Default thinking budget for Gemini 2.5 models
  useCustomSize: false, // By default, use model max sizes
  enableStreaming: true, // Streaming enabled by default for better UX
  dingWhenUnfocused: false, // Disabled by default
  summarization: {
    enabled: false,
    trigger: "manual",
    quality: "balanced",
    overrideModel: "",
    temperature: 0,
    messageThreshold: 30,
    tokenThreshold: 12000,
    periodicInterval: 10,
    recentMessagesCount: 10,
    provider: "",
    modelId: "",
    instructions: "",
  },
};

// Estimate token count for text (rough approximation: ~4 chars per token)
const estimateTokens = (text: string): number => {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
};

// Splits a generator reply into its text and the character card. `complete` is
// false when the reply was cut off before the card's JSON closed.
const splitGeneratorReply = (content: string): { text: string; hasCard: boolean; complete: boolean } => {
  const card = findCard(content);
  if (!card) return { text: content, hasCard: false, complete: false };
  return { text: card.text, hasCard: true, complete: card.complete };
};


// Extract character fields from AI generator text or JSON
const extractCharacterFieldsFromContent = (content: string): {
  name?: string;
  description?: string;
  firstMessage?: string;
  scenario?: string;
  systemPrompt?: string;
  postHistoryInstructions?: string;
  mesExample?: string;
  creatorNotes?: string;
  alternateGreetings?: string[];
  tags?: string[];
} => {
  const result: ReturnType<typeof extractCharacterFieldsFromContent> = {};

  const tryParseJson = (text: string): Record<string, unknown> | null => {
    const card = findCard(text);
    if (card) return card.data;
    const codeBlockMatches = [...text.matchAll(/```(\w*)\n?([\s\S]*?)```/g)].reverse();
    for (const match of codeBlockMatches) {
      try {
        const parsed = JSON.parse(match[2].trim());
        if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
      } catch {
        // continue searching
      }
    }

    const lastBraceIndex = text.lastIndexOf("{");
    if (lastBraceIndex !== -1) {
      const candidate = text.slice(lastBraceIndex);
      try {
        const parsed = JSON.parse(candidate);
        if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
      } catch {
        for (let i = candidate.length - 1; i > 20; i--) {
          try {
            const parsed = JSON.parse(candidate.slice(0, i));
            if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
          } catch {
            // continue
          }
        }
      }
    }

    return null;
  };

  const setString = (value: unknown, key: keyof Omit<ReturnType<typeof extractCharacterFieldsFromContent>, "alternateGreetings" | "tags">) => {
    if (typeof value === "string" && value.trim().length > 0) {
      result[key] = value.trim();
    }
  };

  const setStringArray = (value: unknown, key: "alternateGreetings" | "tags") => {
    if (Array.isArray(value)) {
      const strings = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map(item => item.trim());
      if (strings.length > 0) {
        result[key] = strings;
      }
    }
  };

  const parsed = tryParseJson(content);
  if (parsed) {
    const data = parsed.spec === "chara_card_v2" && parsed.data && typeof parsed.data === "object"
      ? (parsed.data as Record<string, unknown>)
      : parsed;

    setString(data.name, "name");
    setString(data.description, "description");
    setString(data.first_mes, "firstMessage");
    setString(data.scenario, "scenario");
    setString(data.system_prompt, "systemPrompt");
    setString(data.post_history_instructions, "postHistoryInstructions");
    setString(data.mes_example, "mesExample");
    setString(data.creator_notes, "creatorNotes");
    setStringArray(data.alternate_greetings, "alternateGreetings");
    setStringArray(data.alternateGreetings, "alternateGreetings");
    setStringArray(data.tags, "tags");

    if (Object.keys(result).length > 0) return result;
  }

  const fieldKeys: Array<{ key: keyof Omit<ReturnType<typeof extractCharacterFieldsFromContent>, "alternateGreetings" | "tags">; patterns: RegExp[] }> = [
    { key: "name", patterns: [/"name"\s*:\s*"((?:[^"\\]|\\.)*)"/i, /name\s*[:：]\s*(.+)/i] },
    { key: "description", patterns: [/"description"\s*:\s*"((?:[^"\\]|\\.)*)"/i, /description\s*[:：]\s*(.+)/i] },
    { key: "firstMessage", patterns: [/"first_mes"\s*:\s*"((?:[^"\\]|\\.)*)"/i, /first message\s*[:：]\s*(.+)/i, /first_mes\s*[:：]\s*(.+)/i] },
    { key: "scenario", patterns: [/"scenario"\s*:\s*"((?:[^"\\]|\\.)*)"/i, /scenario\s*[:：]\s*(.+)/i] },
    { key: "systemPrompt", patterns: [/"system_prompt"\s*:\s*"((?:[^"\\]|\\.)*)"/i, /system prompt\s*[:：]\s*(.+)/i] },
    { key: "postHistoryInstructions", patterns: [/"post_history_instructions"\s*:\s*"((?:[^"\\]|\\.)*)"/i, /post.history instructions\s*[:：]\s*(.+)/i] },
    { key: "mesExample", patterns: [/"mes_example"\s*:\s*"((?:[^"\\]|\\.)*)"/i, /mes example\s*[:：]\s*(.+)/i, /example messages\s*[:：]\s*(.+)/i] },
    { key: "creatorNotes", patterns: [/"creator_notes"\s*:\s*"((?:[^"\\]|\\.)*)"/i, /creator notes\s*[:：]\s*(.+)/i] },
  ];

  for (const { key, patterns } of fieldKeys) {
    for (const pattern of patterns) {
      const match = content.match(pattern);
      if (match && match[1] && match[1].trim().length > 0) {
        result[key] = match[1].replace(/\\(.)/g, "$1").trim();
        break;
      }
    }
  }

  const altGreetingsMatch = content.match(/"alternate_greetings"\s*:\s*\[([\s\S]*?)\]/i) || content.match(/"alternateGreetings"\s*:\s*\[([\s\S]*?)\]/i);
  if (altGreetingsMatch) {
    const regex = /"((?:[^"\\]|\\.)*)"/g;
    regex.lastIndex = 0;
    const items: string[] = [];
    let m;
    while ((m = regex.exec(altGreetingsMatch[1])) !== null) {
      const value = m[1].replace(/\\(.)/g, "$1").trim();
      if (value.length > 0) items.push(value);
    }
    if (items.length > 0) {
      result.alternateGreetings = items;
    }
  }

  if (!result.name && !result.description && !result.firstMessage) {
    const lines = content.split('\n').filter(line => line.trim());
    if (lines.length > 0) {
      result.name = lines[0].replace(/^#+\s*/, '').trim();
      if (lines.length > 1) {
        result.description = lines.slice(1).join('\n').trim();
      }
    }
  }

  return result;
};
// Index 0 = after your last message, 1 = after the one before it, etc.
// A story with fewer of your messages than that gets the part at the start,
// the deepest spot there is.
const injectInlineInstructions = (
  messages: Message[],
  inlineInstructions: Array<{ message: Message; index: number }>
): Message[] => {
  if (inlineInstructions.length === 0) return messages;

  // Positions of the user's messages, newest first.
  const userMessageIndices: number[] = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user") userMessageIndices.push(i);
  }

  // Where each part goes, worked out on the original list.
  const byPosition = new Map<number, Message[]>();
  for (const { message, index } of inlineInstructions) {
    const position = index < userMessageIndices.length ? userMessageIndices[index] + 1 : 0;
    byPosition.set(position, [...(byPosition.get(position) ?? []), message]);
  }

  // Insert from the end backwards so earlier inserts don't shift later spots.
  const result = [...messages];
  for (const position of [...byPosition.keys()].sort((x, y) => y - x)) {
    result.splice(position, 0, ...byPosition.get(position)!);
  }
  return result;
};

// Truncate messages to fit within max context tokens
const truncateMessagesToContext = (messages: Message[], maxContextTokens: number, systemPromptTokens: number): Message[] => {
  // Reserve tokens for system prompt and a buffer for the new message
  const reservedTokens = systemPromptTokens + 1000;
  const availableTokens = maxContextTokens - reservedTokens;
  
  if (availableTokens <= 0) {
    return []; // Not enough space for any messages
  }
  
  // Start from the most recent messages and work backwards
  const result: Message[] = [];
  let totalTokens = 0;
  
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    const thinkContent = extractThinkContent(msg.content);
    const msgTokens = estimateTokens(msg.content) + (thinkContent ? estimateTokens(thinkContent) : 0);
    
    if (totalTokens + msgTokens <= availableTokens) {
      result.unshift(msg);
      totalTokens += msgTokens;
    } else {
      break; // Stop adding messages
    }
  }
  
  return result;
};

// Default auto-export settings
const DEFAULT_AUTO_EXPORT: AutoExportSettings = {
  enabled: false,
  intervalMinutes: 5,
  includeKeys: false,
};

// Secret fields removed from backups unless "Include API keys" is on.
const SECRET_PROFILE_FIELDS = ["apiKey", "serviceAccountJson", "accessToken"] as const;

function withoutKeys(configs: Record<LLMProviderType, ProviderConfig>): Record<LLMProviderType, ProviderConfig> {
  const out = {} as Record<LLMProviderType, ProviderConfig>;
  for (const [type, config] of Object.entries(configs) as [LLMProviderType, ProviderConfig][]) {
    const profiles = (config.profiles || []).map(profile => {
      const copy = { ...profile };
      for (const field of SECRET_PROFILE_FIELDS) delete copy[field];
      return copy;
    });
    const { apiKey: _apiKey, serviceAccountJson: _sa, ...rest } = config;
    out[type] = { ...rest, profiles } as ProviderConfig;
  }
  return out;
}

// Helper functions for think tags
function extractThinkContent(content: string): string | null {
  const thinkMatch = content.match(/<think\s*>([\s\S]*?)<\/think>/i);
  return thinkMatch ? thinkMatch[1].trim() : null;
}

function removeThinkTags(content: string): string {
  return content.replace(/<think\s*>[\s\S]*?<\/think>/gi, "").trim();
}

// Extract all XML-like tags from content (excluding think tags)
function extractAllTags(content: string): Array<{ tagName: string; content: string }> {
  const tags: Array<{ tagName: string; content: string }> = [];
  const regex = /<([a-zA-Z][a-zA-Z0-9_-]*)\s*>([\s\S]*?)<\/\1>/gi;
  let match;
  
  while ((match = regex.exec(content)) !== null) {
    const tagName = match[1].toLowerCase();
    const tagContent = match[2].trim();
    // Real HTML (<b>, <div>) is drawn in the message itself; <script> and the like are never shown.
    if (tagName !== "think" && !HTML_TAGS.has(tagName) && !DROP_WITH_CONTENT.has(tagName) && tagContent) {
      tags.push({ tagName, content: tagContent });
    }
  }
  
  return tags;
}

// Auto-format response: add newline between formatted sections (*action* "dialogue")
function formatResponse(content: string): string {
  // Code blocks (like a character card's JSON) are left exactly as written.
  if (content.includes("```")) {
    return content.split(/(```[\s\S]*?(?:```|$))/).map((part) => (part.startsWith("```") ? part : formatResponse(part))).join("");
  }
  // Pattern: *text* immediately followed by "text" (or vice versa) without newline
  // Also handles: "text" immediately followed by *text*
  
  let formatted = content;
  
  // Add newline between *action* and "dialogue" (no existing newline)
  // Pattern: ends with * and starts with "
  formatted = formatted.replace(/((?<!\*)\*[^*\n]+\*(?!\*))(\s*)(?=["“])/g, (match, asteriskContent, space) => {
    if (space.includes('\n')) return match;
    return asteriskContent + '\n';
  });
  
  // Add newline between "dialogue" and *action* (no existing newline)
  // Pattern: ends with " and starts with a single * (** is bold and stays on the line)
  formatted = formatted.replace(/(["“”][^"“”]*["“”])(\s*)(?=\*(?!\*))/g, (match, quoteContent, space) => {
    if (space.includes('\n')) return match;
    return quoteContent + '\n';
  });
  
  return formatted;
}

// Helper function to get thought signature for Gemini models
function getThoughtSignature(modelId: string, provider: LLMProviderType): { signature: string; modelName: string } | null {
  if (provider !== "google-ai-studio" && provider !== "google-vertex") {
    return null;
  }
  
  const modelLower = modelId.toLowerCase();
  
  if (modelLower.includes("flash")) {
    return { signature: "⚡ Flash", modelName: "Gemini 2.0 Flash" };
  } else if (modelLower.includes("pro")) {
    return { signature: "🔮 Pro", modelName: "Gemini 2.0 Pro" };
  } else if (modelLower.includes("ultra")) {
    return { signature: "👑 Ultra", modelName: "Gemini Ultra" };
  } else if (modelLower.includes("1.5")) {
    return { signature: "✨ 1.5", modelName: "Gemini 1.5" };
  }
  
  return { signature: "🔷 Gemini", modelName: "Gemini" };
}

// Thinking Section Component - NOW IMPORTED FROM MODULAR STRUCTURE
// Removed inline - now using @/components/chat/components/ThinkingSection

// Collapsible Tag Section Component - NOW IMPORTED FROM MODULAR STRUCTURE
// Removed inline - now using @/components/chat/components/CollapsibleTagSection

// Formatted Text Component for roleplay styling - NOW IMPORTED FROM MODULAR STRUCTURE
// Removed inline - now using @/components/chat/components/FormattedText

// Settings Modal Component with collapsible model dropdown

type InputMode = "free" | "say" | "do" | "narrate";

// Each button starts a formatted part at the cursor. The marks are inserted
// for the user, so a message can mix speech, actions and narration freely.
const INPUT_MODES: { id: InputMode; label: string; hint: string; open: string; close: string }[] = [
  { id: "free", label: "Free", hint: "Mix speech and actions as you like", open: "", close: "" },
  { id: "say", label: "Say", hint: "Shows as speech under your name", open: "\"", close: "\"" },
  { id: "do", label: "Do", hint: "Shows as an italic action", open: "*", close: "*" },
  { id: "narrate", label: "Narrate", hint: "A note to the storyteller, not said aloud", open: "[Narration: ", close: "]" },
];

/** Removes formatted parts that were started but left empty. */
function stripEmptyParts(text: string): string {
  return text
    .replace(/\[Narration:\s*\]/gi, "")
    .replace(/(^|\s)""(?=\s|$)/g, "$1")
    .replace(/(^|\s)\*\*(?=\s|$)/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export default function Chat() {
  // State
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedPersona, setSelectedPersona] = useState<Persona | null>(null);
  const [selectedCharacter, setSelectedCharacter] = useState<Character | null>(null);
  const [currentConversation, setCurrentConversation] = useState<Conversation | null>(null);
  const [view, setView] = useState<ViewType>("home");
  
  // Ref to store last session for continue functionality
  
  // Character being edited on the full-page editor, and the screen to return to.
  const [editorTarget, setEditorTarget] = useState<{ character: Character; isSaved: boolean; returnTo: ViewType; openPortrait?: boolean; nonce?: number; tab?: EditorTab } | null>(null);
  // Character the part writer sheet is open for (Cast menu and story panel).
  const [partWriterFor, setPartWriterFor] = useState<Character | null>(null);
  const [characterSortOrder, setCharacterSortOrder] = useState<'added' | 'lastChat' | 'name'>('added');
  // Open settings page (null = the Settings list) and the screen it was opened from.
  const [settingsPage, setSettingsPage] = useState<SettingsPageId | null>(null);
  const [settingsBackPage, setSettingsBackPage] = useState<SettingsPageId | null>(null);
  const [settingsReturn, setSettingsReturn] = useState<ViewType | null>(null);
  const [inputMode, setInputMode] = useState<InputMode>("free");
  const [showScenePanel, setShowScenePanel] = useState(false);
  const [apiDebugPayload, setApiDebugPayload] = useState<string | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  
  // Form state
  
  // Image generation state
  
  // Global settings state
  const [globalSettings, setGlobalSettings] = useState<GlobalSettings>(DEFAULT_GLOBAL_SETTINGS);
  
  // Window focus state for notification sound
  const [windowFocused, setWindowFocused] = useState(true);
  
  // Play notification sound function
  const playNotificationSound = useCallback(() => {
    if (!globalSettings.dingWhenUnfocused) return;
    
    // Play sound when AI finishes generating
    // (browser throttles generation when unfocused, so it completes when focused)
    try {
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      
      oscillator.frequency.value = 800; // 800Hz tone
      oscillator.type = 'sine';
      
      // Play a short beep
      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.3);
      
      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.3);
    } catch (e) {
      console.warn('Could not play notification sound:', e);
    }
  }, [globalSettings.dingWhenUnfocused]);
  
  // Provider configuration state
  const getDefaultProviderConfig = (): Record<LLMProviderType, ProviderConfig> => {
    const configs: Record<string, ProviderConfig> = {};
    providerRegistry.getAll().forEach((p) => {
      configs[p.id] = { type: p.id, isEnabled: false, profiles: [], activeProfileId: null };
    });
    return configs as Record<LLMProviderType, ProviderConfig>;
  };

  const [providerConfigs, setProviderConfigs] = useState<Record<LLMProviderType, ProviderConfig>>(getDefaultProviderConfig());
  
  // Provider-specific models (fetched from API after connection)
  const [providerModels, setProviderModels] = useState<Record<LLMProviderType, FetchedModel[]>>(() => {
    const models: Record<string, FetchedModel[]> = {};
    providerRegistry.getAll().forEach((p) => {
      models[p.id] = [];
    });
    return models as Record<LLMProviderType, FetchedModel[]>;
  });
  const [modelsFetching, setModelsFetching] = useState<Record<LLMProviderType, boolean>>(() => {
    const fetching: Record<string, boolean> = {};
    providerRegistry.getAll().forEach((p) => {
      fetching[p.id] = false;
    });
    return fetching as Record<LLMProviderType, boolean>;
  });
  
  // Active provider state - default to Google AI Studio (not Puter)
  const [activeProvider, setActiveProvider] = useState<LLMProviderType>("google-ai-studio");
  const [editingProvider, setEditingProvider] = useState<LLMProviderType | null>(null);
  
  // Chat state
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  // Which chat the running reply belongs to; it keeps going while you're elsewhere.
  const [replyConversationId, setReplyConversationId] = useState<string | null>(null);
  // Which Maker idea the running answer belongs to.
  const [generatorSessionId, setGeneratorSessionId] = useState<string | null>(null);
  const { toasts, addToast, updateToast, removeToast } = useToast();
  // Portraits drawn from the open story's [Enter: …] / [Look: …] cards.
  const scenePortraits = useScenePortraits(currentConversation?.id);
  const [momentDraw, setMomentDraw] = useState<MomentDraw | null>(null);
  // Open portrait pages by job, so the activity list can bring one back.
  const momentDrawsRef = useRef(new Map<string, MomentDraw>());
  const [personaDraw, setPersonaDraw] = useState<{ personaId: string; nonce: number } | null>(null);
  // Errors show as one pop-up; a new error (or null) replaces the last one.
  const errorToastRef = useRef<string | null>(null);
  const setError = useCallback((message: string | null, options: { title?: string; action?: ToastAction } = {}) => {
    if (errorToastRef.current) removeToast(errorToastRef.current);
    errorToastRef.current = message
      ? addToast(options.title ?? "Something went wrong", "error", { detail: message, action: options.action })
      : null;
  }, [addToast, removeToast]);
  // For code that runs from effects and callbacks without listing setError.
  const setErrorRef = useRef(setError);
  useEffect(() => {
    setErrorRef.current = setError;
  }, [setError]);

  // Alternative AI response selection state
  const [selectedAlternativeIndex, setSelectedAlternativeIndex] = useState<number>(0);
  const [canSelectAlternatives, setCanSelectAlternatives] = useState<boolean>(false);

  // A failed reply shows under the story's last line until the next try.
  const [replyError, setReplyError] = useState<{ conversationId: string; raw: string } | null>(null);
  const [showReplyErrorWhy, setShowReplyErrorWhy] = useState(false);
  const [showModelSheet, setShowModelSheet] = useState(false);
  const [streamingContent, setStreamingContent] = useState<string>("");
  const [streamingThinking, setStreamingThinking] = useState<string>("");
  // Provider wait message, e.g. AI Horde queue position.
  const [streamStatus, setStreamStatus] = useState<string>("");
  const [visibleMessageCount, setVisibleMessageCount] = useState<number>(20);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // The message box grows with its text (up to its max height), also when a button fills it.
  useEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight + 2}px`;
  }, [input]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const generatorAbortControllerRef = useRef<AbortController | null>(null);
  // True while the request being reported on was stopped by the user, so
  // the abort isn't shown as an error.
  const wasStopped = () =>
    Boolean(abortControllerRef.current?.signal.aborted || generatorAbortControllerRef.current?.signal.aborted);
  const autoSummarizePendingRef = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  // A new screen starts at its top (the story view scrolls itself to the latest line).
  useEffect(() => {
    if (view !== "chat") scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [view]);
  
  // Generator state
  const [generatorSessions, setGeneratorSessions] = useState<GeneratorConversation[]>([]);
  const [currentGeneratorSession, setCurrentGeneratorSession] = useState<GeneratorConversation | null>(null);
  const [showGeneratorSessions, setShowGeneratorSessions] = useState(false);
  const [generatorInput, setGeneratorInput] = useState("");
  const [isGeneratorLoading, setIsGeneratorLoading] = useState(false);
  const [generatorStreamingContent, setGeneratorStreamingContent] = useState<string>("");
  const [editingGeneratorMessageIndex, setEditingGeneratorMessageIndex] = useState<number | null>(null);
  const [editingGeneratorMessageContent, setEditingGeneratorMessageContent] = useState<string>("");

  // Chats live in IndexedDB; everything else is in localStorage, which holds
  // only about 5 MB. When it is full, tell the user instead of silently
  // losing the change on the next reload.
  const storageFullWarnedRef = useRef(false);
  function safeLocalStorageSetItem(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
      storageFullWarnedRef.current = false;
    } catch {
      if (!storageFullWarnedRef.current) {
        storageFullWarnedRef.current = true;
        setErrorRef.current("Browser storage is full, so your latest change could not be saved. Export a backup, then remove large character images or unused characters.", { title: "Couldn't save your change", action: { label: "Backups", onClick: () => { setSettingsReturn(null); setSettingsBackPage(null); setSettingsPage("backups"); setView("settings"); } } });
      }
    }
  }


  // Generator message helpers
  const handleGeneratorDeleteMessage = (index: number) => {
    if (!currentGeneratorSession || isGeneratorLoading) return;
    const updatedMessages = currentGeneratorSession.messages.filter((_, i) => i !== index);
    setCurrentGeneratorSession({ ...currentGeneratorSession, messages: updatedMessages, updatedAt: Date.now() });
    setGeneratorSessions(prev => prev.map(s => s.id === currentGeneratorSession.id ? { ...s, messages: updatedMessages, updatedAt: Date.now() } : s));
  };

  const handleGeneratorStartEdit = (index: number) => {
    if (!currentGeneratorSession || isGeneratorLoading) return;
    const message = currentGeneratorSession.messages[index];
    setEditingGeneratorMessageIndex(index);
    setEditingGeneratorMessageContent(message.content);
  };

  const handleGeneratorCancelEdit = () => {
    setEditingGeneratorMessageIndex(null);
    setEditingGeneratorMessageContent("");
  };

  const handleGeneratorSaveEdit = async (index: number, retry: boolean = true) => {
    if (!currentGeneratorSession || !editingGeneratorMessageContent.trim()) return;
    const message = currentGeneratorSession.messages[index];
    const updatedMessages = [...currentGeneratorSession.messages];
    updatedMessages[index] = { ...message, content: editingGeneratorMessageContent.trim() };

    // If editing a user message and retry is enabled, regenerate
    if (message.role === "user" && retry) {
      const messagesAfterEdit = updatedMessages.slice(0, index + 1);
      setCurrentGeneratorSession({ ...currentGeneratorSession, messages: messagesAfterEdit, updatedAt: Date.now() });
      setGeneratorSessions(prev => prev.map(s => s.id === currentGeneratorSession.id ? { ...s, messages: messagesAfterEdit, updatedAt: Date.now() } : s));
      setEditingGeneratorMessageIndex(null);
      setEditingGeneratorMessageContent("");
      await handleGeneratorRetryFromIndex(index, messagesAfterEdit);
      return;
    }

    setCurrentGeneratorSession({ ...currentGeneratorSession, messages: updatedMessages, updatedAt: Date.now() });
    setGeneratorSessions(prev => prev.map(s => s.id === currentGeneratorSession.id ? { ...s, messages: updatedMessages, updatedAt: Date.now() } : s));
    setEditingGeneratorMessageIndex(null);
    setEditingGeneratorMessageContent("");
  };

  const handleSaveCharacterFromGenerator = (messageContent: string) => {
    const fields = extractCharacterFieldsFromContent(messageContent);
    // Saving the same card twice opens the copy already in the cast.
    const existing = characters.find((c) => c.name === (fields.name || "New Character") && c.description === (fields.description || ""));
    if (existing) {
      openCharacterEditor(existing);
      return;
    }
    openCharacterEditor(undefined, {
      name: fields.name || "New Character",
      description: fields.description || "",
      firstMessage: fields.firstMessage || "",
      scenario: fields.scenario || undefined,
      systemPrompt: fields.systemPrompt || undefined,
      postHistoryInstructions: fields.postHistoryInstructions || undefined,
      mesExample: fields.mesExample || undefined,
      alternateGreetings: fields.alternateGreetings?.length ? fields.alternateGreetings : undefined,
      creatorNotes: fields.creatorNotes || undefined,
      tags: fields.tags,
    }, true);
  };

  /** Puts a Maker answer in the Activity list; it keeps going while you're elsewhere. */
  const startMakerJob = (session: GeneratorConversation) => {
    const target: ActivityTarget = { view: "maker", sessionId: session.id };
    const id = startActivity(
      { kind: "maker", title: `Maker: ${session.name?.trim() || "New idea"}`, detail: "The Maker is writing…", target },
      () => {
        generatorAbortControllerRef.current?.abort();
        setIsGeneratorLoading(false);
        setGeneratorStreamingContent("");
      }
    );
    setGeneratorSessionId(session.id);
    return {
      done: (content: string) => {
        const preview = content.replace(/```[\s\S]*?```/g, " [card] ").replace(/\s+/g, " ").trim();
        finishActivity(id, preview.length > 90 ? `${preview.slice(0, 90)}…` : preview, { seen: isLookingAtRef.current(target) });
      },
      fail: (message: string) => failActivity(id, message, { seen: isLookingAtRef.current(target) }),
      end: () => {
        if (getActivity().some((a) => a.id === id && a.state === "running")) dropActivity(id);
        setGeneratorSessionId((current) => (current === session.id ? null : current));
      },
    };
  };

  /**
   * Runs the Maker on `base` (ending with the user's message) and saves the reply.
   * A card cut off by the length limit is continued automatically, up to twice.
   * `continueFrom` skips the first request and only finishes that cut-off reply.
   */
  const runMaker = async (session: GeneratorConversation, base: GeneratorConversation["messages"], continueFrom?: string) => {
    const sessionId = session.id;
    const job = startMakerJob(session);
    setIsGeneratorLoading(true);
    setGeneratorStreamingContent(continueFrom ?? "");
    const controller = new AbortController();
    generatorAbortControllerRef.current = controller;

    try {
      const currentConfig = providerConfigs[activeProvider];
      const activeProfile = currentConfig.profiles.find(p => p.id === currentConfig.activeProfileId);
      if (!activeProfile) throw new Error("No active provider profile selected. Please configure a provider in settings.");

      const profileConfig = {
        ...currentConfig,
        apiKey: activeProfile?.apiKey || "",
        projectId: activeProfile?.projectId || "",
        serviceAccountJson: activeProfile?.serviceAccountJson,
        vertexMode: activeProfile?.vertexMode,
        vertexLocation: activeProfile?.vertexLocation,
        selectedModel: globalSettings.modelId || activeProfile?.selectedModel,
      };
      // A full card with greetings runs to a few thousand tokens: the story's
      // reply length is too small for it, so the Maker gets the long cap.
      const model = providerModels[activeProvider]?.find(m => m.id === profileConfig.selectedModel);
      const maxTokens = Math.max(globalSettings.maxTokens, autoMaxTokens(model, "long"));

      const systemPrompt = instructionText("maker.interview");
      const history = truncateMessagesToContext(base, globalSettings.maxContextTokens, estimateTokens(systemPrompt));
      const apiMessages: Message[] = [
        { role: "system", content: systemPrompt },
        ...history.map(m => ({ role: m.role as "user" | "assistant", content: m.content })),
      ];

      const ask = (messages: Message[], show: (text: string) => void) =>
        new Promise<string>((resolve, reject) => {
          let text = "";
          streamChatMessage(
            messages,
            profileConfig,
            {
              temperature: globalSettings.temperature,
              maxTokens,
              topP: globalSettings.topP,
              topK: globalSettings.topK,
              systemPrompt: "",
              enableThinking: globalSettings.enableThinking,
              thinkingLevel: globalSettings.thinkingLevel,
              thinkingBudget: globalSettings.thinkingBudget,
              abortController: controller,
            },
            (chunk) => {
              if (chunk.error) return reject(new Error(extractErrorMessage(chunk.error)));
              if (chunk.content !== undefined) {
                text = chunk.content;
                show(text);
              }
              if (chunk.done) resolve(text);
            }
          ).then(() => resolve(text), reject);
        });

      let content = continueFrom ?? (await ask(apiMessages, setGeneratorStreamingContent));
      for (let tries = 0; tries < 2 && !controller.signal.aborted; tries++) {
        const card = findCard(content);
        if (!card || card.complete) break;
        const sofar = content;
        const more = await ask(
          [...apiMessages, { role: "assistant", content: sofar }, { role: "user", content: instructionText("maker.finish") }],
          (text) => setGeneratorStreamingContent(joinContinuation(sofar, text))
        );
        if (!more.trim()) break;
        content = joinContinuation(sofar, more);
      }

      if (!content.trim()) {
        if (!wasStopped()) {
          setError(EMPTY_REPLY_ERROR, { title: "The Maker didn't answer" });
          job.fail(EMPTY_REPLY_ERROR);
        }
        return;
      }
      const finalMessages = [...base, { role: "assistant" as const, content }];
      // Saved to the idea it was asked in, even if another one is open now.
      setCurrentGeneratorSession(prev => prev && prev.id === sessionId ? { ...prev, messages: finalMessages, updatedAt: Date.now() } : prev);
      setGeneratorSessions(prev => prev.map(s => s.id === sessionId ? { ...s, messages: finalMessages, updatedAt: Date.now() } : s));
      job.done(content);
    } catch (err) {
      console.error("Maker error:", err);
      if (!wasStopped()) {
        setError(extractErrorMessage(err), { title: "The Maker didn't answer" });
        job.fail(extractErrorMessage(err));
      }
    } finally {
      setIsGeneratorLoading(false);
      setGeneratorStreamingContent("");
      generatorAbortControllerRef.current = null;
      job.end();
    }
  };

  // `edited` passes the messages right after an edit, before React has
  // applied the edit to currentGeneratorSession.
  const handleGeneratorRetryFromIndex = async (userMessageIndex: number, edited?: GeneratorConversation["messages"]) => {
    if (!currentGeneratorSession || isGeneratorLoading) return;
    const messages = edited ?? currentGeneratorSession.messages;
    await runMaker(currentGeneratorSession, messages.slice(0, userMessageIndex + 1));
  };

  /** Finishes the last reply's card when it was cut off. */
  const handleFinishCard = async () => {
    if (!currentGeneratorSession || isGeneratorLoading) return;
    const messages = currentGeneratorSession.messages;
    const last = messages[messages.length - 1];
    if (last?.role !== "assistant") return;
    await runMaker(currentGeneratorSession, messages.slice(0, -1), last.content);
  };

  const handleGeneratorRetry = async () => {
    if (!currentGeneratorSession || isGeneratorLoading) return;
    const messages = currentGeneratorSession.messages;
    const lastUserIndex = messages.map(m => m.role).lastIndexOf("user");
    if (lastUserIndex === -1) return;
    await handleGeneratorRetryFromIndex(lastUserIndex);
  };

  function replaceMacros(content: string, personaName?: string, characterName?: string): string {
    const providerName = AVAILABLE_PROVIDERS.find(p => p.id === activeProvider)?.name || "";
    const models = providerModels[activeProvider] || [];
    const modelId = globalSettings.modelId;
    const model = modelId
      ? models.find(m => m.id === modelId)?.name || modelId
      : "";

    const ctx: MacroContext = {
      personaName: personaName || selectedPersona?.name || "",
      characterName: characterName || selectedCharacter?.name || "",
      personaDescription: selectedPersona?.description,
      characterDescription: selectedCharacter?.description,
      scenario: selectedCharacter?.scenario,
      firstMessage: selectedCharacter?.firstMessage,
      mesExample: selectedCharacter?.mesExample,
      creatorNotes: selectedCharacter?.creatorNotes,
      tags: selectedCharacter?.tags,
      model,
      maxTokens: globalSettings.maxTokens,
      temperature: globalSettings.temperature,
      contextWindow: globalSettings.maxContextTokens,
      provider: providerName,
      currentDateTime: new Date(),
      messageCount: currentConversation?.messages.length,
    };

    return replaceMacrosWithContext(content, ctx);
  }

  // Reset visible message count when conversation changes
  useEffect(() => {
    setVisibleMessageCount(20);
  }, [currentConversation?.id]);
  
   // Update alternative selection state when conversation messages change
  useEffect(() => {
    if (!currentConversation || currentConversation.messages.length === 0) {
      setCanSelectAlternatives(false);
      setSelectedAlternativeIndex(0);
      return;
    }
    
    const lastMessage = currentConversation.messages[currentConversation.messages.length - 1];
    if (lastMessage.role === "assistant" && lastMessage.alternatives && lastMessage.alternatives.length > 0) {
      setCanSelectAlternatives(true);
      setSelectedAlternativeIndex(lastMessage.selectedAlternativeIndex ?? 0);
    } else if (lastMessage.role === "assistant") {
      setCanSelectAlternatives(true);
      setSelectedAlternativeIndex(0);
    } else {
      setCanSelectAlternatives(false);
      setSelectedAlternativeIndex(0);
    }
  }, [currentConversation, currentConversation?.messages, currentConversation?.id]);

  // Track scroll position to show/hide scroll-to-bottom button
  useEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    const handleScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
      const isScrolledUp = scrollHeight - scrollTop - clientHeight > 200;
      setShowScrollToBottom(isScrolledUp);
    };

    scrollContainer.addEventListener("scroll", handleScroll, { passive: true });
    return () => scrollContainer.removeEventListener("scroll", handleScroll);
  }, [view]);
  
  // User menu state
  const [showUserMenu, setShowUserMenu] = useState(false);
  
  // Global instructions state
  const [globalInstructions, setGlobalInstructions] = useState<GlobalInstructions>(DEFAULT_GLOBAL_INSTRUCTIONS);
  // lib/instructions reads the user's changed texts from here when a request is built.
  useEffect(() => setInstructionOverrides(globalInstructions.overrides), [globalInstructions.overrides]);
  
  // Instruction presets state
  const [instructionPresets, setInstructionPresets] = useState<InstructionPreset[]>([]);
  
  // File input ref for character import and instructions import
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  
  // Connection status state for each provider
  const [connectionStatus, setConnectionStatus] = useState<Record<LLMProviderType, ConnectionStatus>>(() => {
    const status: Record<string, ConnectionStatus> = {};
    providerRegistry.getAll().forEach((p) => {
      status[p.id] = { status: "disconnected" };
    });
    return status as Record<LLMProviderType, ConnectionStatus>;
  });

  // Profile management functions - defined early so they're available throughout the component
  const createProfile = useCallback((providerType: LLMProviderType, profileData: Omit<ProviderProfile, "id" | "createdAt">) => {
    const newProfile: ProviderProfile = {
      ...profileData,
      id: `${providerType}-${Date.now()}`,
      createdAt: Date.now()
    };
    
    setProviderConfigs(prev => ({
      ...prev,
      [providerType]: {
        ...prev[providerType],
        profiles: [...prev[providerType].profiles, newProfile],
        activeProfileId: newProfile.id
      }
    }));
    
    return newProfile;
  }, []);

  const selectProfile = useCallback((providerType: LLMProviderType, profileId: string) => {
    setProviderConfigs(prev => ({
      ...prev,
      [providerType]: {
        ...prev[providerType],
        activeProfileId: profileId
      }
    }));
    
    // Clear models so they can be re-fetched for the new profile
    setProviderModels(prev => ({
      ...prev,
      [providerType]: []
    }));
  }, []);

  const deleteProfile = useCallback((providerType: LLMProviderType, profileId: string) => {
    const config = providerConfigs[providerType];
    const newProfiles = config.profiles.filter(p => p.id !== profileId);
    
    // If we deleted the active profile, select the first available one or null
    let newActiveProfileId = config.activeProfileId;
    if (config.activeProfileId === profileId) {
      newActiveProfileId = newProfiles.length > 0 ? newProfiles[0].id : null;
    }
    
    setProviderConfigs(prev => ({
      ...prev,
      [providerType]: {
        ...prev[providerType],
        profiles: newProfiles,
        activeProfileId: newActiveProfileId
      }
    }));
  }, [providerConfigs]);

   const getActiveProfile = useCallback((providerType: LLMProviderType): ProviderProfile | undefined => {
     const config = providerConfigs[providerType];
     return config.profiles?.find(p => p.id === config.activeProfileId) || undefined;
   }, [providerConfigs]);

  // Auto-export state
  const [autoExport, setAutoExport] = useState<AutoExportSettings>(DEFAULT_AUTO_EXPORT);
  const [imageSettings, setImageSettings] = useState<ImageSettings>(DEFAULT_IMAGE_SETTINGS);
  
  const [appliedCharacters, setAppliedCharacters] = useState<Set<string>>(new Set());
  
  // Undo state for deleted items
  const [deletedItem, setDeletedItem] = useState<{
    /** "rewind": item is the whole story as it was before "Go back to here". */
    type: "persona" | "character" | "conversation" | "rewind";
    item: Persona | Character | Conversation;
    /** Chats deleted along with a persona or character, restored by Undo. */
    conversations?: Conversation[];
    timestamp: number;
  } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showUndoToast, setShowUndoToast] = useState(false);
  
      
  
  // Message editing state
  const [editingMessageIndex, setEditingMessageIndex] = useState<number | null>(null);
  const [editingMessageContent, setEditingMessageContent] = useState<string>("");
  const [showMessageMenu, setShowMessageMenu] = useState<number | null>(null);
  // Text of the "Rewrite with a note" box; null while it is closed.
  const [rewriteNote, setRewriteNote] = useState<string | null>(null);
  // "Add a character" picker of the scene panel.
  const [addingToCast, setAddingToCast] = useState(false);

  // VN segment editing state
  
  // False until saved data has been read into state. Saving waits for it:
  // the save effects also run on the first render, with empty defaults, and
  // if the page failed or reloaded before the loaded data arrived those
  // defaults replaced what was saved (API keys, characters, settings).
  const [storageLoaded, setStorageLoaded] = useState(false);
  // Saved values that couldn't be read on load (damaged JSON), and the
  // newest restore point that could bring them back.
  const [damagedKeys, setDamagedKeys] = useState<string[]>([]);
  const [damageOffer, setDamageOffer] = useState<SettingsPoint | null>(null);

  // Load data from localStorage on mount
  useEffect(() => {
    const storedPersonas = localStorage.getItem(PERSONAS_KEY);
    const storedCharacters = localStorage.getItem(CHARACTERS_KEY);
    const storedInstructions = localStorage.getItem(GLOBAL_INSTRUCTIONS_KEY);
    const storedSettings = localStorage.getItem(GLOBAL_SETTINGS_KEY);
    const storedActiveProvider = localStorage.getItem(ACTIVE_PROVIDER_KEY);
    const storedConnectionStatus = localStorage.getItem(CONNECTION_STATUS_KEY);
    
    const damaged: string[] = [];
    if (storedPersonas) {
      const parsed = readStoredJson<Persona[]>(PERSONAS_KEY, damaged);
      if (Array.isArray(parsed)) setPersonas(parsed);
    }
    if (storedCharacters) {
      const parsed = readStoredJson<Character[]>(CHARACTERS_KEY, damaged);
      if (Array.isArray(parsed)) setCharacters(parsed);
    }

    (async () => {
      const migrated = await migrateConversationsFromLocalStorage();
      const loaded = migrated.length > 0 ? migrated : await loadConversationsFromDB();
      // Older versions saved Continue's hidden instruction into the chat.
      const cleaned = loaded.map(c =>
        c.messages.some(m => m.isContinue) ? { ...c, messages: c.messages.filter(m => !m.isContinue) } : c
      );
      // Chats read straight from the database don't need saving again.
      if (migrated.length === 0) {
        cleaned.forEach((c, i) => { if (c === loaded[i]) savedConversationsRef.current.set(c.id, c); });
      }
      setConversations(cleaned);
    })();

    // Very old versions stored a plain string here, which was never sent.
    let loadedInstructions = DEFAULT_GLOBAL_INSTRUCTIONS;
    if (storedInstructions) {
      try {
        const parsed = JSON.parse(storedInstructions);
        if (parsed && typeof parsed === "object") loadedInstructions = normalizeInstructions(parsed);
      } catch {
        // Legacy string format
      }
    }
    if (storedSettings) {
      try {
        const parsed = JSON.parse(storedSettings);
        // Merge with defaults to handle new fields
        setGlobalSettings({
          ...DEFAULT_GLOBAL_SETTINGS,
          ...parsed,
          summarization: {
            ...DEFAULT_GLOBAL_SETTINGS.summarization,
            ...(parsed.summarization || {}),
          },
          // Older versions copied the model's full output limit here (1M for
          // some models), which providers reject. Custom sizes are kept.
          ...(!parsed.useCustomSize && parsed.maxTokens > REPLY_LENGTH_CAPS[(parsed.replyLength as ReplyLength) ?? "medium"]
            ? { maxTokens: REPLY_LENGTH_CAPS[(parsed.replyLength as ReplyLength) ?? "medium"] }
            : {}),
        });
      } catch (e) {
        console.error("Failed to parse global settings:", e);
        damaged.push(GLOBAL_SETTINGS_KEY);
        setGlobalSettings(DEFAULT_GLOBAL_SETTINGS);
      }
    }
    if (storedActiveProvider) {
      setActiveProvider(storedActiveProvider as LLMProviderType);
    }
    if (storedConnectionStatus) {
      try {
        const parsed = JSON.parse(storedConnectionStatus);
        // Reset any stale "testing" status to "disconnected" to prevent stuck states
        const cleanedStatus: Record<LLMProviderType, ConnectionStatus> = {} as Record<LLMProviderType, ConnectionStatus>;
        (Object.keys(parsed) as LLMProviderType[]).forEach(key => {
          cleanedStatus[key] = parsed[key];
          if (parsed[key].status === 'testing') {
            cleanedStatus[key].status = 'disconnected';
            cleanedStatus[key].message = '';
          }
        });
        setConnectionStatus(cleanedStatus);
      } catch (e) {
        console.error("Failed to parse connection status:", e);
      }
    }
    
    setImageSettings(loadImageSettings());

    // Load auto-export settings
    const storedAutoExport = localStorage.getItem(AUTO_EXPORT_KEY);
    if (storedAutoExport) {
      try {
        const parsed = JSON.parse(storedAutoExport);
        // Merge with defaults to handle new fields
        setAutoExport({
          ...DEFAULT_AUTO_EXPORT,
          ...parsed,
        });
      } catch (e) {
        console.error("Failed to parse auto-export settings:", e);
        setAutoExport(DEFAULT_AUTO_EXPORT);
      }
    }
    
    
    // Load instruction presets
    const storedPresets = localStorage.getItem(INSTRUCTION_PRESETS_KEY);
    let loadedPresets: InstructionPreset[] = [];
    if (storedPresets) {
      try {
        loadedPresets = JSON.parse(storedPresets) as InstructionPreset[];
      } catch (e) {
        console.error("Failed to parse instruction presets:", e);
        damaged.push(INSTRUCTION_PRESETS_KEY);
      }
    }
    loadedPresets = loadedPresets.map(p =>
      p.id === DEFAULT_INSTRUCTION_PRESET.id ? { ...p, instructions: upgradeDefaultInstructions(p.instructions) ?? [] } : p
    );
    // The built-in style is always in the list: it can't be deleted, and if
    // an older version or a lost save removed it, it comes back here. On the
    // first visit, a user with no instructions starts on it.
    let parts = loadedInstructions.instructions;
    let activeStyleId = loadedInstructions.activeStyleId;
    if (!loadedPresets.some(p => p.id === DEFAULT_INSTRUCTION_PRESET.id)) {
      loadedPresets = [DEFAULT_INSTRUCTION_PRESET, ...loadedPresets];
    }
    if (!localStorage.getItem(DEFAULT_PRESET_SEEDED_KEY)) {
      safeLocalStorageSetItem(DEFAULT_PRESET_SEEDED_KEY, "1");
      if (parts.length === 0) {
        parts = DEFAULT_INSTRUCTION_PRESET.instructions.map(i => ({ ...i }));
        activeStyleId = DEFAULT_INSTRUCTION_PRESET.id;
      }
    }
    // Older versions kept the instruction list apart from the saved presets.
    // Link it to the preset it matches, or save it as a style of its own.
    if (activeStyleId === undefined) {
      const match = loadedPresets.find(p => sameParts(p.instructions, parts));
      if (match) {
        activeStyleId = match.id;
      } else if (parts.length > 0) {
        const mine: InstructionPreset = { id: `preset_${Date.now()}`, name: "My style", instructions: parts, createdAt: Date.now(), updatedAt: Date.now() };
        loadedPresets = [...loadedPresets, mine];
        activeStyleId = mine.id;
      } else {
        activeStyleId = null;
      }
    } else if (activeStyleId && !loadedPresets.some(p => p.id === activeStyleId)) {
      activeStyleId = null;
    }
    setGlobalInstructions({ ...loadedInstructions, instructions: parts, activeStyleId });
    setInstructionPresets(loadedPresets);
    
    // Load generator sessions
    const storedGeneratorSessions = localStorage.getItem(GENERATOR_SESSIONS_KEY);
    if (storedGeneratorSessions) {
      try {
        const sessions = JSON.parse(storedGeneratorSessions) as GeneratorConversation[];
        setGeneratorSessions(sessions);
      } catch (e) {
        console.error("Failed to parse generator sessions:", e);
        damaged.push(GENERATOR_SESSIONS_KEY);
      }
    }
    if (damaged.length) setDamagedKeys(prev => [...prev, ...damaged]);
  }, []);
  
  // Save generator sessions to localStorage
  useEffect(() => {
    if (!storageLoaded) return;
    safeLocalStorageSetItem(GENERATOR_SESSIONS_KEY, JSON.stringify(generatorSessions));
  }, [generatorSessions, storageLoaded]);


  // Save personas to localStorage
  useEffect(() => {
    if (!storageLoaded) return;
    safeLocalStorageSetItem(PERSONAS_KEY, JSON.stringify(personas));
  }, [personas, storageLoaded]);

  // Save characters to localStorage
  useEffect(() => {
    if (!storageLoaded) return;
    safeLocalStorageSetItem(CHARACTERS_KEY, JSON.stringify(characters));
  }, [characters, storageLoaded]);

  // Save conversations to IndexedDB. Only chats that changed are written.
  const savedConversationsRef = useRef(new Map<string, Conversation>());
  useEffect(() => {
    const saved = savedConversationsRef.current;
    for (const conversation of conversations) {
      const before = saved.get(conversation.id);
      if (before !== conversation) {
        saveConversationToDB(conversation);
        saved.set(conversation.id, conversation);
        // Keep the story as it was before this change, at most every 10 minutes.
        const last = storyVersionAtRef.current.get(conversation.id) ?? 0;
        if (before && Date.now() - last >= STORY_EVERY_MS) {
          storyVersionAtRef.current.set(conversation.id, Date.now());
          void saveStoryVersion(before, "Automatic").catch(() => {});
        }
      }
    }
  }, [conversations]);
  const storyVersionAtRef = useRef(new Map<string, number>());

  // Settings restore point when the site opens and then about once an hour.
  // Not while something couldn't be read: the last good point must stay.
  useEffect(() => {
    if (!storageLoaded) return;
    // The offer stays until it is answered, even across reloads (the damaged
    // value is replaced by defaults as soon as anything is saved).
    const pending = localStorage.getItem(DAMAGE_OFFER_KEY);
    if (damagedKeys.length || pending) {
      listSettingsPoints().then(points => {
        const point = points.find(p => p.id === pending) ?? (damagedKeys.length ? points[0] : undefined);
        if (!point) return localStorage.removeItem(DAMAGE_OFFER_KEY);
        localStorage.setItem(DAMAGE_OFFER_KEY, point.id);
        if (damagedKeys.length) localStorage.setItem(DAMAGE_NAMES_KEY, JSON.stringify(damagedKeys));
        setDamageOffer(point);
      }).catch(() => {});
      return;
    }
    const save = () => { void saveSettingsPoint("Automatic", { automatic: true }).catch(() => {}); };
    save();
    const timer = setInterval(save, 10 * 60 * 1000);
    return () => clearInterval(timer);
  }, [storageLoaded, damagedKeys]);

  /** Restore points of every setting and story, before a step that replaces them. */
  const saveEverything = async (reason: string) => {
    await saveSettingsPoint(reason, { unreadable: damagedKeys }).catch(() => {});
    await Promise.all(conversations.map(c => saveStoryVersion(c, reason, { force: true }).catch(() => {})));
  };

  /** Puts back a saved version of a story, keeping the current one as a version first. */
  const restoreStory = async (version: Conversation) => {
    const current = conversations.find(c => c.id === version.id);
    if (current) await saveStoryVersion(current, "Before restoring", { force: true }).catch(() => {});
    const restored = { ...version, updatedAt: Date.now() };
    setConversations(prev => (prev.some(c => c.id === restored.id) ? prev.map(c => (c.id === restored.id ? restored : c)) : [restored, ...prev]));
    setCurrentConversation(prev => (prev && prev.id === restored.id ? restored : prev));
    addToast("Story restored", "success");
  };

  const closeDamageOffer = () => {
    localStorage.removeItem(DAMAGE_OFFER_KEY);
    localStorage.removeItem(DAMAGE_NAMES_KEY);
    setDamageOffer(null);
  };
  const damagedNames = (): string[] => {
    if (damagedKeys.length) return damagedKeys;
    try {
      return JSON.parse(localStorage.getItem(DAMAGE_NAMES_KEY) || "[]");
    } catch {
      return [];
    }
  };

  // "Earlier versions" sheet of the open story.
  const [storyVersions, setStoryVersions] = useState<StoryVersion[] | null>(null);
  const openStoryVersions = async (id: string) => {
    setStoryVersions(await listStoryVersions(id).catch(() => []));
  };

  // Save global instructions to localStorage
  useEffect(() => {
    if (!storageLoaded) return;
    safeLocalStorageSetItem(GLOBAL_INSTRUCTIONS_KEY, JSON.stringify(globalInstructions));
  }, [globalInstructions, storageLoaded]);

  // Save instruction presets to localStorage
  useEffect(() => {
    if (!storageLoaded) return;
    safeLocalStorageSetItem(INSTRUCTION_PRESETS_KEY, JSON.stringify(instructionPresets));
  }, [instructionPresets, storageLoaded]);

  // Save global settings to localStorage
  useEffect(() => {
    if (!storageLoaded) return;
    safeLocalStorageSetItem(GLOBAL_SETTINGS_KEY, JSON.stringify(globalSettings));
  }, [globalSettings, storageLoaded]);
  
  // Load provider configs from localStorage
  useEffect(() => {
    const loadProviderConfigs = () => {
      const stored = localStorage.getItem(PROVIDER_CONFIGS_KEY);
      if (stored) {
        try {
          let configs = JSON.parse(stored) as Record<LLMProviderType, ProviderConfig>;
          
          // Migration: configs saved before profiles existed have no
          // `profiles` array; turn their single key into a profile. Configs
          // that already have a profiles list (even an empty one) are left
          // alone, or every saved profile would be replaced on each load.
          const needsMigration = Object.values(configs).some(config => !Array.isArray(config.profiles));
          
          if (needsMigration) {
            configs = Object.keys(configs).reduce((acc, key) => {
              const providerType = key as LLMProviderType;
              const oldConfig = configs[providerType];
              if (Array.isArray(oldConfig.profiles)) {
                acc[providerType] = oldConfig;
                return acc;
              }
              const hasCredentials = Boolean(oldConfig.apiKey || oldConfig.projectId || oldConfig.serviceAccountJson);
              const defaultProfile: ProviderProfile = {
                id: `default-${providerType}-${Date.now()}`,
                name: "Default Profile",
                apiKey: oldConfig.apiKey,
                projectId: oldConfig.projectId,
                serviceAccountJson: oldConfig.serviceAccountJson,
                vertexMode: oldConfig.vertexMode,
                vertexLocation: oldConfig.vertexLocation,
                selectedModel: oldConfig.selectedModel,
                createdAt: Date.now()
              };
              acc[providerType] = {
                ...oldConfig,
                profiles: hasCredentials ? [defaultProfile] : [],
                activeProfileId: hasCredentials ? defaultProfile.id : null,
                isEnabled: oldConfig.isEnabled
              };
              return acc;
            }, {} as Record<LLMProviderType, ProviderConfig>);
            
            safeLocalStorageSetItem(PROVIDER_CONFIGS_KEY, JSON.stringify(configs));
          }
          
          // Ensure all providers exist in loaded configs
          PROVIDER_IDS.forEach(key => {
            if (!configs[key]) {
              configs[key] = { type: key, isEnabled: false, profiles: [], activeProfileId: null };
            }
          });
          
          setProviderConfigs(configs);
        } catch (e) {
          console.error("Failed to parse provider configs:", e);
          setDamagedKeys(prev => [...prev, PROVIDER_CONFIGS_KEY]);
        }
      } else {
        // Check for old per-provider storage (for users upgrading from older versions)
        const migratedConfigs = getDefaultProviderConfig();
        
        PROVIDER_IDS.forEach(providerType => {
          const oldKey = getProviderConfigKey(providerType);
          const oldConfigStr = localStorage.getItem(oldKey);
          if (oldConfigStr) {
            try {
              const oldConfig = JSON.parse(oldConfigStr);
              
               // Create a default profile from old config
               const defaultProfile: ProviderProfile = {
                 id: `default-${Date.now()}`,
                 name: "Default Profile",
                 apiKey: oldConfig.apiKey,
                 projectId: oldConfig.projectId,
                 serviceAccountJson: oldConfig.serviceAccountJson,
                 vertexMode: oldConfig.vertexMode,
                 vertexLocation: oldConfig.vertexLocation,
                 selectedModel: oldConfig.selectedModel,
                 lastUsedPreset: undefined,
                 createdAt: Date.now()
               };
              
               migratedConfigs[providerType] = {
                 ...(migratedConfigs[providerType] || {}),
                 isEnabled: oldConfig.isEnabled || false,
                 profiles: [defaultProfile],
                 activeProfileId: defaultProfile.id
               };
              
              console.log(`Migrated ${providerType} config from old storage`);
            } catch (e) {
              console.error(`Failed to parse old config for ${providerType}:`, e);
            }
          }
        });
        
        setProviderConfigs(migratedConfigs);
      }
    };
    loadProviderConfigs();
    // Runs after the other load effects, in the same commit as their data.
    setStorageLoaded(true);
    resumePortraitJobs();
  }, []);
  
  // Save provider configs to localStorage
  useEffect(() => {
    if (!storageLoaded) return;
    safeLocalStorageSetItem(PROVIDER_CONFIGS_KEY, JSON.stringify(providerConfigs));
  }, [providerConfigs, storageLoaded]);

  // Save active provider to localStorage
  useEffect(() => {
    if (!storageLoaded) return;
    safeLocalStorageSetItem(ACTIVE_PROVIDER_KEY, activeProvider);
  }, [activeProvider, storageLoaded]);

  // Save connection status to localStorage
  useEffect(() => {
    if (!storageLoaded) return;
    safeLocalStorageSetItem(CONNECTION_STATUS_KEY, JSON.stringify(connectionStatus));
  }, [connectionStatus, storageLoaded]);

  // Auto-reconnect on initial load using saved provider/profile/model
  const hasAutoConnectedRef = useRef(false);
  const handleConnectProviderRef = useRef<((providerType: LLMProviderType) => void) | null>(null);
  useEffect(() => {
    handleConnectProviderRef.current = handleConnectProvider;
  });

  useEffect(() => {
    if (hasAutoConnectedRef.current) return;
    const config = providerConfigs[activeProvider];
    if (!config) return;
    const activeProfile = config.profiles.find(p => p.id === config.activeProfileId);
    if (!activeProfile) return;
    const hasCredentials = activeProvider === "kobold-horde"
      || Boolean(activeProfile.apiKey || activeProfile.projectId || activeProfile.serviceAccountJson || activeProfile.baseUrl);
    if (activeProvider && hasCredentials) {
      hasAutoConnectedRef.current = true;
      handleConnectProviderRef.current?.(activeProvider);
    }
  }, [providerConfigs, activeProvider]);

  useEffect(() => {
    if (!storageLoaded) return;
    safeLocalStorageSetItem(IMAGE_SETTINGS_KEY, JSON.stringify(imageSettings));
  }, [imageSettings, storageLoaded]);

  // Save auto-export settings to localStorage
  useEffect(() => {
    if (!storageLoaded) return;
    safeLocalStorageSetItem(AUTO_EXPORT_KEY, JSON.stringify(autoExport));
  }, [autoExport, storageLoaded]);
  
  // Auto-export timer. The timer calls the latest export function, so each
  // backup has the data as it is now, not as it was when the timer started.
  const exportDataRef = useRef<() => void>(() => {});
  useEffect(() => {
    exportDataRef.current = handleExportData;
  });
  // Automatic backups: check each minute whether one is due. The time of the
  // last backup is saved, so a daily backup still happens when the site is
  // opened again the next day instead of waiting a full day from page load.
  const lastExportedAtRef = useRef(autoExport.lastExportedAt);
  useEffect(() => {
    lastExportedAtRef.current = autoExport.lastExportedAt;
  }, [autoExport.lastExportedAt]);
  useEffect(() => {
    if (!autoExport.enabled || autoExport.intervalMinutes <= 0) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const last = lastExportedAtRef.current ?? startedAt;
      if (Date.now() - last >= autoExport.intervalMinutes * 60 * 1000) exportDataRef.current();
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, [autoExport.enabled, autoExport.intervalMinutes]);

  // Track window focus for notification sound
  useEffect(() => {
    const handleFocus = () => setWindowFocused(true);
    const handleBlur = () => setWindowFocused(false);
    
    window.addEventListener('focus', handleFocus);
    window.addEventListener('blur', handleBlur);
    
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [currentConversation?.messages]);

  // Focus input when entering chat view
  useEffect(() => {
    if (view === "chat") {
      inputRef.current?.focus();
    }
  }, [view]);


  // Close user menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (showUserMenu) {
        const target = e.target as HTMLElement;
        if (!target.closest(".user-menu-container")) {
          setShowUserMenu(false);
        }
      }
    };

    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, [showUserMenu]);

  // Persona functions
  const addPersona = (name: string, description: string, link?: Pick<Persona, "characterId" | "relationship" | "avatar">): Persona => {
    const persona: Persona = { id: crypto.randomUUID(), name, description, createdAt: Date.now(), ...link };
    setPersonas((prev) => [...prev, persona]);
    return persona;
  };

  /** Asks the connected model for a persona built around a character card. */
  const generatePersonaFor = async (character: Character, request: PersonaRequest, signal: AbortSignal): Promise<PersonaDraft> => {
    const currentConfig = providerConfigs[activeProvider];
    const activeProfile = currentConfig?.profiles.find(p => p.id === currentConfig.activeProfileId) ?? currentConfig?.profiles[0];
    if (!currentConfig || !activeProfile) throw new Error("Connect a model first in Settings, Connection.");
    const profileConfig = {
      ...currentConfig,
      apiKey: activeProfile.apiKey || "",
      projectId: activeProfile.projectId || "",
      serviceAccountJson: activeProfile.serviceAccountJson,
      vertexMode: activeProfile.vertexMode,
      vertexLocation: activeProfile.vertexLocation,
      selectedModel: globalSettings.modelId || activeProfile.selectedModel,
    };
    const abortController = new AbortController();
    signal.addEventListener("abort", () => abortController.abort());
    let text = "";
    let failure: string | null = null;
    await streamChatMessage(
      personaPromptMessages(character, request),
      profileConfig,
      {
        temperature: Math.max(globalSettings.temperature, 0.8),
        maxTokens: Math.max(globalSettings.maxTokens, 1200),
        topP: globalSettings.topP,
        topK: globalSettings.topK,
        systemPrompt: "",
        enableThinking: globalSettings.enableThinking,
        thinkingLevel: globalSettings.thinkingLevel,
        thinkingBudget: globalSettings.thinkingBudget,
        abortController,
      },
      (chunk) => {
        if (chunk.error) failure = extractErrorMessage(chunk.error);
        if (chunk.content !== undefined) text = chunk.content;
      }
    );
    if (signal.aborted) throw new Error("Stopped.");
    if (failure) throw new Error(failure);
    const draft = parsePersonaReply(text);
    if (!draft) throw new Error(text.trim() ? "The model's answer wasn't in the expected shape. Tap again to retry." : EMPTY_REPLY_ERROR);
    return draft;
  };

  const updatePersona = (persona: Persona) => {
    setPersonas((prev) => prev.map((p) => (p.id === persona.id ? persona : p)));
    // An open chat uses its own copy of the persona: refresh it too.
    setSelectedPersona((prev) => (prev?.id === persona.id ? persona : prev));
  };

  // Shows the Undo toast for 5 seconds. A newer delete restarts the timer, so
  // an older timer can't hide the newer Undo early.
  const offerUndo = (item: NonNullable<typeof deletedItem>) => {
    setDeletedItem(item);
    setShowUndoToast(true);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => {
      setShowUndoToast(false);
      setDeletedItem(null);
    }, 5000);
  };

  // Removes chats from the screen and from the browser database, so they
  // don't come back after a reload.
  const removeConversations = (toRemove: Conversation[]) => {
    if (toRemove.length === 0) return;
    const ids = new Set(toRemove.map(c => c.id));
    // Deleted stories keep a version, so they can come back from Backups.
    toRemove.forEach(c => { void saveStoryVersion(c, "Deleted", { force: true }).catch(() => {}); });
    setConversations((prev) => prev.filter((c) => !ids.has(c.id)));
    toRemove.forEach(c => { void deleteConversationFromDB(c.id); });
  };

  const deletePersona = (id: string) => {
    const deleted = personas.find(p => p.id === id);
    const related = conversations.filter((c) => c.personaId === id);
    if (deleted) {
      offerUndo({ type: "persona", item: deleted, conversations: related, timestamp: Date.now() });
    }
    
    setPersonas((prev) => prev.filter((p) => p.id !== id));
    // Also delete related conversations
    removeConversations(related);
    if (selectedPersona?.id === id) {
      setSelectedPersona(null);
      setView("personas");
    }
  };


  // Export all data to JSON file
  const handleExportData = () => {
    const exportData = {
      version: 1,
      exportedAt: new Date().toISOString(),
      personas,
      characters,
      conversations,
      globalSettings,
      globalInstructions,
      instructionPresets,
      generatorSessions,
      providerConfigs: autoExport.includeKeys ? providerConfigs : withoutKeys(providerConfigs),
      activeProvider,
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `roleplay-studio-backup-${new Date().toISOString().split("T")[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setAutoExport(prev => ({ ...prev, lastExportedAt: Date.now() }));
  };

  // Import all data from JSON file
  const handleImportData = async (file: File) => {
    try {
      const text = await file.text();
      const json = JSON.parse(text);

      // Validate version
      if (typeof json.version !== "number") {
        throw new Error("Invalid backup file: missing version");
      }
      await saveEverything("Before restoring a backup file");

      // Import personas
      if (Array.isArray(json.personas)) {
        setPersonas(json.personas);
      }

      // Import characters
      if (Array.isArray(json.characters)) {
        setCharacters(json.characters);
      }

      // Import conversations: the backup replaces every saved chat, so
      // clear the database first or old chats come back after a reload.
      if (Array.isArray(json.conversations)) {
        await clearConversations();
        savedConversationsRef.current.clear();
        setConversations(json.conversations);
      }

      // Import global settings
      if (json.globalSettings) {
        setGlobalSettings(prev => ({ ...prev, ...json.globalSettings }));
      }

      // Import global instructions and story styles
      if (json.globalInstructions) {
        setGlobalInstructions(prev => ({ ...prev, ...normalizeInstructions(json.globalInstructions) }));
      }
      if (Array.isArray(json.instructionPresets)) {
        setInstructionPresets(json.instructionPresets);
      }
      if (Array.isArray(json.generatorSessions)) {
        setGeneratorSessions(json.generatorSessions);
      }

      // Import provider configs. Backups usually have no keys, so a profile
      // keeps the key this browser already has for the same profile.
      if (json.providerConfigs) {
        setProviderConfigs(prev => {
          const merged = { ...prev };
          for (const key of Object.keys(json.providerConfigs) as LLMProviderType[]) {
            const imported = json.providerConfigs[key] as ProviderConfig;
            const existing = prev[key];
            const profiles = (imported.profiles || []).map(profile => {
              const current = existing?.profiles?.find(p => p.id === profile.id);
              const filled = { ...profile };
              for (const field of SECRET_PROFILE_FIELDS) {
                if (!filled[field] && current?.[field]) filled[field] = current[field];
              }
              return filled;
            });
            merged[key] = {
              ...imported,
              profiles,
              apiKey: imported.apiKey || existing?.apiKey,
            };
          }
          return merged;
        });
      }

      // Import active provider
      if (json.activeProvider && PROVIDER_IDS.includes(json.activeProvider)) {
        setActiveProvider(json.activeProvider);
      }

      setImportSuccess("Data imported successfully! All your personas, characters, and conversations have been restored.");
      setTimeout(() => setImportSuccess(null), 5000);
    } catch (error) {
       setImportError(`Failed to import data: ${extractErrorMessage(error)}`);
       setTimeout(() => setImportError(null), 5000);
     }
   };


   // Provider connection functions


const handleConnectProvider = async (providerType: LLMProviderType) => {
  // Set as active provider
  setActiveProvider(providerType);
  const serviceName = providerRegistry.get(providerType)?.name ?? providerType;
  const connectToast = addToast(`Connecting to ${serviceName}…`, "loading");
  
  // Get the active profile for this provider
      const config = providerConfigs[providerType];
      
      // For kobold-horde, ensure we have a profile initialized
      let activeProfile = config.profiles.find(p => p.id === config.activeProfileId);
      if (providerType === "kobold-horde" && (!activeProfile || config.profiles.length === 0)) {
        // Create default profile for kobold-horde if it doesn't exist
        const defaultProfile: ProviderProfile = {
          id: "kobold-horde-single",
          name: "Default",
          apiKey: "",
           selectedModel: DEFAULT_KOBOLD_HORDE_MODEL,
          createdAt: Date.now()
        };
        
        setProviderConfigs(prev => ({
          ...prev,
          [providerType]: {
            ...prev[providerType],
            profiles: [defaultProfile],
            activeProfileId: defaultProfile.id
          }
        }));
        
        activeProfile = defaultProfile;
      } else if (!activeProfile) {
        // Fallback for other providers - use first profile if available
        activeProfile = config.profiles[0] || null;
      }
      
      // Vertex gets its model list from AI Studio (see fetchGoogleVertexModels).
      const aiStudio = providerConfigs["google-ai-studio"];
      const aiStudioProfile = aiStudio?.profiles.find(p => p.id === aiStudio.activeProfileId) ?? aiStudio?.profiles[0];

      // Build profile config for API calls
      const profileConfig = {
        ...config,
        apiKey: activeProfile?.apiKey || "",
        projectId: activeProfile?.projectId || "",
        serviceAccountJson: activeProfile?.serviceAccountJson,
        vertexMode: activeProfile?.vertexMode,
        vertexLocation: activeProfile?.vertexLocation,
        selectedModel: activeProfile?.selectedModel,
        aiStudioApiKey: providerType === "google-vertex" ? aiStudioProfile?.apiKey : undefined,
      };
     
     // Set connecting status
     setConnectionStatus(prev => ({
       ...prev,
       [providerType]: {
         status: "testing",
         message: "Connecting..."
       }
     }));
     
     try {
       // Find the model in providerModels to get context and max_tokens
       const models = providerModels[providerType] || [];
       const selectedModelId = activeProfile?.selectedModel;
       const selectedModel = models.find(m => m.id === selectedModelId);
       let connectedModel = selectedModel?.name || selectedModelId;
       
       // Use the profile's model. Its limits only replace the user's Max
       // tokens and context when the model actually changes, so reconnecting
       // (which happens on every page load) keeps the user's own settings.
       if (selectedModelId) {
         setGlobalSettings(prev => prev.modelId === selectedModelId
           ? prev
           : {
               ...prev,
               modelId: selectedModelId,
               ...(selectedModel ? limitsForModel(prev, selectedModel) : {}),
             });
       }
       
// Fetch models for providers that support dynamic model fetching
          // Fetching the model list also checks the key, so a wrong key
          // shows an error instead of "Connected".
          if (providerType !== "ollama" && (activeProfile?.apiKey || providerType === "kobold-horde")) {
          setModelsFetching(prev => ({ ...prev, [providerType]: true }));
          const modelsResult = await fetchModelsFromProvider(providerType, profileConfig);
          setModelsFetching(prev => ({ ...prev, [providerType]: false }));
          if (modelsResult.error) {
            throw new Error(extractErrorMessage(modelsResult.error));
          }
         
if (modelsResult.models.length > 0) {
            // Sort models based on provider type
            // Cloudflare models that answered "not available on the Workers Free plan" before.
            const learnedPaid = providerType === "cloudflare" ? learnedPaidModels() : [];
            const listedModels = learnedPaid.length ? modelsResult.models.map(m => (learnedPaid.includes(m.id) ? { ...m, free: false } : m)) : modelsResult.models;
            const sortedModels = [...listedModels].sort((a, b) => {
              // For kobold-horde, sort by worker count (highest first) for faster responses
              if (providerType === "kobold-horde") {
                const aWorkers = a.workerCount ?? 0;
                const bWorkers = b.workerCount ?? 0;
                if (aWorkers !== bWorkers) return bWorkers - aWorkers;
              }
              // For other providers, sort free first, then paid
              const aFree = a.free || a.id.toLowerCase().includes('free');
              const bFree = b.free || b.id.toLowerCase().includes('free');
              if (aFree && !bFree) return -1;
              if (!aFree && bFree) return 1;
              return 0;
            });
           
           setProviderModels(prev => ({
             ...prev,
             [providerType]: sortedModels
           }));
           const listed = sortedModels.find(m => m.id === selectedModelId);
           if (listed?.name) connectedModel = listed.name;
           
// Auto-select first model if no model is currently selected for this profile
            if (activeProfile && !activeProfile?.selectedModel && sortedModels[0]) {
              const firstModel = sortedModels[0];
              connectedModel = firstModel.name || firstModel.id;
              setProviderConfigs(prev => ({
                ...prev,
                [providerType]: {
                  ...prev[providerType],
                  profiles: prev[providerType].profiles.map(p =>
                    p.id === activeProfile.id ? { ...p, selectedModel: firstModel.id } : p
                  )
                }
              }));
             
             // Also update global settings with the model's capabilities
             setGlobalSettings(prev => ({
               ...prev,
               modelId: firstModel.id,
               ...limitsForModel(prev, firstModel),
             }));
           }
         }
       }
       
        // Mark as connected
        setConnectionStatus(prev => ({
          ...prev,
          [providerType]: {
            status: "connected",
            message: "Connected"
          }
        }));
        updateToast(connectToast, `Connected to ${serviceName}`, "success", connectedModel ? { detail: connectedModel } : {});
      } catch (error) {
        setConnectionStatus(prev => ({
          ...prev,
          [providerType]: {
            status: "error",
            message: error instanceof Error ? error.message : "Connection failed"
          }
        }));
        updateToast(connectToast, `Couldn't connect to ${serviceName}`, "error", {
          detail: error instanceof Error ? error.message : "Connection failed",
          action: { label: "Fix", onClick: () => openSettings("connection") },
        });
        return;
      }
   };


  /** Opens the full-page editor for a character, or for a new one (optionally prefilled). */
  const openCharacterEditor = (character?: Character, prefill: Partial<Character> = {}, saveNow = false, tab?: EditorTab) => {
    const draft: Character = character ?? {
      id: crypto.randomUUID(),
      name: "",
      description: "",
      firstMessage: "",
      createdAt: Date.now(),
      ...prefill,
    };
    // A card from Maker goes straight into the cast; the editor is for review.
    if (saveNow && draft.name.trim()) saveCharacter(draft);
    setEditorTarget({ character: draft, isSaved: Boolean(character) || (saveNow && Boolean(draft.name.trim())), returnTo: view === "character" ? "cast" : view, tab });
    setView("character");
  };

  /** Adds or updates a character; an open chat's copy follows. */
  const saveCharacter = (character: Character) => {
    setCharacters((prev) => (prev.some((c) => c.id === character.id) ? prev.map((c) => (c.id === character.id ? character : c)) : [...prev, character]));
    setSelectedCharacter((prev) => (prev?.id === character.id ? character : prev));
  };


  /** Keys the image services use, from the services saved in Connection. */
  const imageKeys = (): DrawKeys => {
    const horde = getActiveProfile("kobold-horde");
    const cloudflare = getActiveProfile("cloudflare");
    return {
      hordeKey: horde?.apiKey || undefined,
      cloudflareToken: cloudflare?.apiKey || undefined,
      cloudflareAccountId: cloudflare?.accountId?.trim() || undefined,
      googleKey: getActiveProfile("google-ai-studio")?.apiKey || providerConfigs["google-vertex"].aiStudioApiKey || undefined,
    };
  };

  /** The Connection service each image service takes its key from. */
  const IMAGE_KEY_SERVICE: Record<ImageService, LLMProviderType> = { horde: "kobold-horde", cloudflare: "cloudflare", google: "google-ai-studio" };

  /** Writes a key into the service's active Connection profile, making a "Main" profile if there is none. */
  const setImageKey = (service: ImageService, patch: { apiKey?: string; accountId?: string }) => {
    const type = IMAGE_KEY_SERVICE[service];
    setProviderConfigs((prev) => {
      const current = prev[type];
      const existing = current.profiles.find((p) => p.id === current.activeProfileId);
      if (existing) {
        return { ...prev, [type]: { ...current, profiles: current.profiles.map((p) => (p.id === existing.id ? { ...p, ...patch } : p)) } };
      }
      const created: ProviderProfile = {
        id: `${type}-${Date.now()}`,
        name: "Main",
        createdAt: Date.now(),
        ...(type === "kobold-horde" ? { selectedModel: DEFAULT_KOBOLD_HORDE_MODEL } : {}),
        ...patch,
      };
      return { ...prev, [type]: { ...current, profiles: [...current.profiles, created], activeProfileId: created.id } };
    });
  };

  /** Portrait drawing for the character editor. Looks are written by the chat model in use. */
  const portraitTools: PortraitTools = {
    settings: imageSettings,
    setSettings: (patch) => setImageSettings((prev) => ({ ...prev, ...patch })),
    keys: imageKeys(),
    setKey: setImageKey,
    test: (service) => testImageService(service, imageKeys()),
    writeLooks: globalSettings.modelId
      ? async (name, description, signal) => {
          const currentConfig = providerConfigs[activeProvider];
          const activeProfile = currentConfig.profiles.find(p => p.id === currentConfig.activeProfileId);
          const config: ProviderConfig = {
            ...currentConfig,
            apiKey: activeProfile?.apiKey || "",
            projectId: activeProfile?.projectId || "",
            serviceAccountJson: activeProfile?.serviceAccountJson,
            vertexMode: activeProfile?.vertexMode,
            vertexLocation: activeProfile?.vertexLocation,
            selectedModel: globalSettings.modelId || activeProfile?.selectedModel,
          };
          const request = looksRequest(name, description);
          const controller = new AbortController();
          signal.addEventListener("abort", () => controller.abort(), { once: true });
          const response = await sendChatMessage(
            [{ role: "system", content: request.system }, { role: "user", content: request.user }],
            config,
            { temperature: 0.7, maxTokens: 1024, topP: 1, topK: 40, enableThinking: false, abortController: controller }
          );
          if (response.error) throw new Error(extractErrorMessage(response.error));
          const looks = cleanLooks(response.content || "");
          if (!looks) throw new Error("the model sent an empty reply");
          return looks;
        }
      : undefined,
    draw: (style, looks, signal, onStatus, onJobId) => drawPortraits({ settings: imageSettings, style, looks, keys: imageKeys(), signal, onStatus, onJobId }),
  };

  /** Draws a story moment line as a card, with its portrait and buttons. */
  const renderMoment = (moment: StoryMoment, interactive: boolean) => {
    const conversation = currentConversation;
    if (!conversation) return <MomentCard moment={moment} />;
    const wanted = moment.name.toLowerCase();
    const cast = [selectedCharacter, ...sceneOthers(conversation)].filter((c): c is Character => Boolean(c));
    const member =
      cast.find((c) => c.name.trim().toLowerCase() === wanted) ??
      cast.find((c) => c.name.trim().toLowerCase().split(/\s+/)[0] === wanted);
    const drawn = moment.kind === "return" ? undefined : exactPortrait(scenePortraits, conversation.id, moment.name, moment.looks);
    const image =
      drawn ??
      (moment.kind === "return"
        ? latestPortrait(scenePortraits, moment.name) ?? member?.avatar
        : member?.avatar ?? latestPortrait(scenePortraits, moment.name));
    const openDraw = () => {
      const jobId = `scene:${conversation.id}:${hashText(`${moment.name}|${moment.looks}`.toLowerCase())}`;
      const request: MomentDraw = {
        jobId,
        conversationId: conversation.id,
        name: member?.name ?? moment.name,
        tagName: moment.name,
        looks: moment.looks,
        description: [moment.looks, member?.description].filter((t) => t?.trim()).join("\n\n"),
      };
      momentDrawsRef.current.set(jobId, request);
      setMomentDraw(request);
    };
    return (
      <MomentCard
        moment={moment}
        image={image}
        drawn={Boolean(drawn)}
        onDraw={interactive && moment.kind !== "return" ? openDraw : undefined}
        onUseAsPortrait={interactive && member && drawn ? () => saveCharacter({ ...member, avatar: drawn }) : undefined}
        isPortrait={Boolean(drawn && member?.avatar === drawn)}
      />
    );
  };

  const deleteCharacter = (id: string) => {
    const deleted = characters.find(c => c.id === id);
    const related = conversations.filter((c) => c.characterId === id);
    if (deleted) {
      offerUndo({ type: "character", item: deleted, conversations: related, timestamp: Date.now() });
    }
    
    setCharacters((prev) => prev.filter((c) => c.id !== id));
    // Also delete related conversations
    removeConversations(related);
    if (selectedCharacter?.id === id) {
      setSelectedCharacter(null);
      if (view === "chat") setView("cast");
    }
  };

  
  // Import character from SillyTavern JSON file
  const handleImportCharacter = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setImportError(null);
    setImportSuccess(null);
    
    const result = await readCharacterFile(file);
    
    if ("error" in result) {
      setImportError(extractErrorMessage(result.error));
    } else {
      setCharacters((prev) => [...prev, result]);
      setImportSuccess(`Successfully imported character: ${result.name}`);
      setTimeout(() => setImportSuccess(null), 3000);
    }
    
    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };
  
  
  // Extract character JSON from code blocks
  
  // Import a character from extracted JSON
  
  // Import generated character to the character list
  
  
   
   
   
   
  

  // Navigation functions
  const selectPersona = (persona: Persona) => {
    setSelectedPersona(persona);
    openNewScene({ personaId: persona.id });
  };

  /** Starts a story: the chosen opening becomes the character's first line. */
  const createConversation = (character: Character, persona: Persona, greeting: string, castIds: string[] = [], partPicks?: Record<string, string[]>) => {
    const opening = replaceMacros(greeting, persona.name, character.name).trim();
    const now = Date.now();
    const newConversation: Conversation = {
      id: crypto.randomUUID(),
      personaId: persona.id,
      characterId: character.id,
      messages: opening ? [{ role: "assistant", content: opening }] : [],
      createdAt: now,
      updatedAt: now,
      summaryMemory: undefined,
      lastSummarizedIndex: 0,
      ...(partPicks ? { partPicks } : {}),
      ...(castIds.length > 0
        ? {
            castIds,
            // A group story is named after everyone in it; rename it any time.
            title: [character, ...castIds.map((id) => characters.find((c) => c.id === id))].filter(Boolean).map((c) => c!.name).join(" & "),
          }
        : {}),
    };
    setSelectedPersona(persona);
    setSelectedCharacter(character);
    setConversations((prev) => [...prev, newConversation]);
    setCurrentConversation(newConversation);
    setVisibleMessageCount(20);
    setView("chat");
  };

  const startGeneratorSession = () => {
    const now = Date.now();
    const session: GeneratorConversation = { id: crypto.randomUUID(), name: "", messages: [], createdAt: now, updatedAt: now };
    setGeneratorSessions((prev) => [...prev, session]);
    setCurrentGeneratorSession(session);
  };

  const renameConversation = (conversation: Conversation, title: string) => {
    const updated = { ...conversation, title: title.trim() || undefined };
    setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    if (currentConversation?.id === updated.id) setCurrentConversation(updated);
  };

  const deleteConversation = async (id: string) => {
    const deleted = conversations.find(c => c.id === id);
    if (deleted) {
      offerUndo({ type: "conversation", item: deleted, timestamp: Date.now() });
      void saveStoryVersion(deleted, "Deleted", { force: true }).catch(() => {});
    }
    
    setConversations((prev) => prev.filter((c) => c.id !== id));
    await deleteConversationFromDB(id);
    if (currentConversation?.id === id) {
      setCurrentConversation(null);
    }
  };





  // Undo delete function
  const handleUndoDelete = () => {
    if (!deletedItem) return;
    
    if (deletedItem.type === "persona") {
      setPersonas(prev => [...prev, deletedItem.item as Persona]);
    } else if (deletedItem.type === "character") {
      setCharacters(prev => [...prev, deletedItem.item as Character]);
    } else if (deletedItem.type === "conversation") {
      setConversations(prev => [...prev, deletedItem.item as Conversation]);
    } else if (deletedItem.type === "rewind") {
      const before = deletedItem.item as Conversation;
      setConversations(prev => prev.map(c => (c.id === before.id ? before : c)));
      setCurrentConversation(prev => (prev?.id === before.id ? before : prev));
    }
    if (deletedItem.conversations?.length) {
      setConversations(prev => [...prev, ...deletedItem.conversations!]);
    }
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    
    setShowUndoToast(false);
    setDeletedItem(null);
  };



  /** The other characters in a group scene (missing or deleted ones are skipped). */
  const sceneOthers = (conversation: Conversation | null): Character[] =>
    (conversation?.castIds ?? [])
      .filter((id) => id !== conversation?.characterId)
      .map((id) => characters.find((c) => c.id === id))
      .filter((c): c is Character => Boolean(c));

  /** Group details for the prompt, or undefined for a one-character story. */
  const sceneGroup = (conversation: Conversation | null) => {
    const others = sceneOthers(conversation);
    if (others.length === 0) return undefined;
    const next = conversation?.nextSpeakerId;
    const nextName = next ? [selectedCharacter, ...others].find((c) => c?.id === next)?.name : undefined;
    return { others, nextName };
  };

  /** Changes fields of the open story and saves it. */
  const patchCurrentConversation = (patch: Partial<Conversation>) => {
    if (!currentConversation) return;
    const id = currentConversation.id;
    const apply = (c: Conversation): Conversation => ({ ...c, ...patch, updatedAt: Date.now() });
    setCurrentConversation((prev) => (prev && prev.id === id ? apply(prev) : prev));
    setConversations((prev) => prev.map((c) => (c.id === id ? apply(c) : c)));
  };

  /**
   * The one path every chat request takes (send, Rewrite, new alternative,
   * Continue, edit and resend). It builds the prompt from `history`, streams
   * or waits for the reply, and calls `save` with the finished reply. Errors,
   * empty replies and Stop are handled here, so every button behaves the same.
   */
  const dropActivityIfRunning = (id: string) => {
    if (getActivity().some((a) => a.id === id && a.state === "running")) dropActivity(id);
  };

  /** Is the user on the page this work belongs to right now? Read when work finishes. */
  const isLookingAt = (target: ActivityTarget) =>
    target.view === "chat" ? view === "chat" && currentConversation?.id === target.conversationId
    : target.view === "maker" ? view === "generator" && currentGeneratorSession?.id === target.sessionId
    : view === "character" && editorTarget?.character.id === target.characterId;
  const isLookingAtRef = useRef(isLookingAt);
  useEffect(() => {
    isLookingAtRef.current = isLookingAt;
  });

  const activity = useActivity();
  // Opening a story or Maker idea counts as seeing what finished there.
  const openChatId = view === "chat" ? currentConversation?.id : undefined;
  const openMakerId = view === "generator" ? currentGeneratorSession?.id : undefined;
  useEffect(() => {
    if (openChatId) markActivitySeen((a) => sameTarget(a.target, { view: "chat", conversationId: openChatId }));
    if (openMakerId) markActivitySeen((a) => sameTarget(a.target, { view: "maker", sessionId: openMakerId }));
  }, [openChatId, openMakerId, activity]);

  const requestReply = async (
    history: Message[],
    save: (reply: AiReply) => void,
  ): Promise<void> => {
    if (!currentConversation || !selectedPersona || !selectedCharacter) return;

    setError(null);
    setReplyError(null);
    const conversationId = currentConversation.id;
    const target: ActivityTarget = { view: "chat", conversationId };
    const storyName = currentConversation.title?.trim() || selectedCharacter.name;
    const activityId = startActivity(
      { kind: "reply", title: `Reply in ${storyName}`, detail: `${selectedCharacter.name} is writing…`, target },
      () => {
        abortControllerRef.current?.abort();
        setIsLoading(false);
        setIsSending(false);
        setStreamingContent("");
        setStreamingThinking("");
      }
    );
    let wordsShown = 0;
    const fail = (raw: string) => {
      if (wasStopped()) return;
      setReplyError({ conversationId, raw });
      // Cloudflare's list doesn't say which models need Workers Paid: learn it from the error.
      if (activeProvider === "cloudflare" && globalSettings.modelId && PLAN_LIMIT.test(raw)) {
        const paidId = globalSettings.modelId;
        rememberPaidModel(paidId);
        setProviderModels(prev => ({ ...prev, cloudflare: (prev.cloudflare || []).map(m => (m.id === paidId ? { ...m, free: false } : m)) }));
      }
      failActivity(activityId, explainReplyError(raw).short, { seen: isLookingAtRef.current(target) });
    };
    setReplyConversationId(conversationId);
    setIsLoading(true);
    setStreamingContent("");
    setStreamingThinking("");
    setStreamStatus("");
    abortControllerRef.current = new AbortController();

    const finish = (content: string | undefined, thinking: string | undefined) => {
      setStreamingContent("");
      setStreamingThinking("");
      setStreamStatus("");
      if (!content?.trim()) {
        fail(EMPTY_REPLY_ERROR);
        return;
      }
      const thoughtSig = getThoughtSignature(globalSettings.modelId, activeProvider);
      const preview = removeThinkTags(replaceMacros(content, selectedPersona.name, selectedCharacter.name)).replace(/\s+/g, " ").trim();
      finishActivity(activityId, preview.length > 90 ? `${preview.slice(0, 90)}…` : preview, { seen: isLookingAtRef.current(target) });
      save({
        text: formatResponse(content),
        thinking: thinking || undefined,
        signature: thoughtSig?.signature,
        modelName: thoughtSig?.modelName,
      });
    };

    try {
      const currentConfig = providerConfigs[activeProvider];
      const activeProfile = currentConfig.profiles.find(p => p.id === currentConfig.activeProfileId);
      const profileConfig = {
        ...currentConfig,
        apiKey: activeProfile?.apiKey || "",
        projectId: activeProfile?.projectId || "",
        serviceAccountJson: activeProfile?.serviceAccountJson,
        vertexMode: activeProfile?.vertexMode,
        vertexLocation: activeProfile?.vertexLocation,
        selectedModel: globalSettings.modelId || activeProfile?.selectedModel,
      };

      // System prompt with lorebook and summary memory
      const { systemPrompt, characterContext, beforeContextInstructions, afterContextInstructions, inlineInstructions } = buildFullSystemPrompt(
        selectedCharacter,
        selectedPersona.name,
        personaContextText(selectedPersona, [selectedCharacter, ...sceneOthers(currentConversation)]),
        history,
        globalInstructions,
        currentConversation.summaryMemory,
        sceneGroup(currentConversation),
        currentConversation.partPicks
      );

      // With a summary, only messages after the summarized part are sent.
      const lastSummarizedIdx = currentConversation.lastSummarizedIndex ?? 0;
      const hasValidSummary = Boolean(currentConversation.summaryMemory?.trim()) && lastSummarizedIdx > 0;
      const messagesForApi = hasValidSummary ? history.slice(lastSummarizedIdx) : history;

      const truncatedMessages = truncateMessagesToContext(
        messagesForApi,
        globalSettings.maxContextTokens,
        estimateTokens(systemPrompt)
      );

      // [character context] -> [before instructions] -> [chat with inline instructions] -> [after instructions]
      const messagesWithInstructions = [
        characterContext,
        ...beforeContextInstructions,
        ...injectInlineInstructions(truncatedMessages, inlineInstructions),
        ...afterContextInstructions,
      ];

      const options = {
        temperature: globalSettings.temperature,
        maxTokens: globalSettings.maxTokens,
        topP: globalSettings.topP,
        topK: globalSettings.topK,
        systemPrompt: "", // messagesWithInstructions already holds the system message
        enableThinking: globalSettings.enableThinking,
        thinkingLevel: globalSettings.thinkingLevel,
        thinkingBudget: globalSettings.thinkingBudget,
        abortController: abortControllerRef.current ?? undefined,
        onStatus: setStreamStatus,
      };

      captureDebugPayload(
        profileConfig.selectedModel || globalSettings.modelId,
        characterContext.content,
        beforeContextInstructions,
        afterContextInstructions,
        truncatedMessages,
        options
      );

      if (globalSettings.enableStreaming) {
        await streamChatMessage(messagesWithInstructions, profileConfig, options, (chunk) => {
          if (chunk.error) {
            fail(extractErrorMessage(chunk.error));
            return;
          }
          if (chunk.content !== undefined) {
            setStreamingContent(chunk.content);
            const words = chunk.content.split(/\s+/).filter(Boolean).length;
            if (words - wordsShown >= 20) {
              wordsShown = words;
              updateActivity(activityId, { detail: `${selectedCharacter.name} is writing · ${words} words so far` });
            }
          }
          if (chunk.thinking !== undefined) setStreamingThinking(chunk.thinking);
          if (chunk.status !== undefined) setStreamStatus(chunk.status);
          if (chunk.done) finish(chunk.content, chunk.thinking);
        });
      } else {
        const response = await sendChatMessage(messagesWithInstructions, profileConfig, options);
        if (response.error) {
          fail(extractErrorMessage(response.error));
        } else {
          finish(response.content, response.thinking);
        }
      }
    } catch (err) {
      console.error("Chat request error:", err);
      fail(extractErrorMessage(err));
    } finally {
      // Stopped, or ended without a reply or an error: it leaves the list.
      dropActivityIfRunning(activityId);
      setIsLoading(false);
      setIsSending(false);
      setReplyConversationId(null);
      abortControllerRef.current = null;
      playNotificationSound();
      inputRef.current?.focus();
    }
  };

  // Chat functions
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || !currentConversation || !selectedPersona || !selectedCharacter) return;

    // If input is empty, generate alternative or resend last user message
    if (!input.trim()) {
      const lastMessage = currentConversation.messages[currentConversation.messages.length - 1];
      
      // If last message is assistant and we can select alternatives, generate new alternative
      if (lastMessage?.role === "assistant" && canSelectAlternatives) {
        await handleGenerateAlternative();
        return;
      }
      
      // Find the last user message
      const lastUserMessageIndex = currentConversation.messages.findLastIndex(m => m.role === "user");
      if (lastUserMessageIndex === -1) return; // No user message to resend
      
      // Use handleRetry logic to resend
      await handleRetry();
      return;
    }

    const userMessage = stripEmptyParts(input);
    if (!userMessage) return;
    setInput("");
    setAssist({ busy: false, before: null });
    setInputMode("free");

    // Lock the current AI alternative before sending new user message
    const baseMessages = lockSelectedAlternative() ?? currentConversation.messages;
    const updatedMessages: Message[] = [...baseMessages, { role: "user", content: userMessage }];
    updateConversationMessages(updatedMessages);
    setIsSending(true);
    // Auto summary is checked once the reply is saved (see effect below).
    autoSummarizePendingRef.current = true;

    await requestReply(updatedMessages, (reply) => {
      updateConversationMessages([...updatedMessages, replyMessage(reply)]);
    });
  };

  // Saves messages to the chat that was open when the request started, even
  // if the user has since switched to another chat.
  const updateConversationMessages = (messages: Message[]) => {
    if (!currentConversation) return;
    const id = currentConversation.id;
    const updatedAt = Date.now();
    // If the chat was cut back past the summarized part (edit and resend of
    // an early message), the summary describes messages that are gone.
    const apply = (c: Conversation): Conversation =>
      (c.lastSummarizedIndex ?? 0) > messages.length
        ? { ...c, messages, updatedAt, summaryMemory: undefined, lastSummarizedIndex: 0 }
        : { ...c, messages, updatedAt };
    setCurrentConversation((prev) => (prev && prev.id === id ? apply(prev) : prev));
    setConversations((prev) => prev.map((c) => (c.id === id ? apply(c) : c)));
  };
  
  // Lock the currently selected alternative as the main content
  const lockSelectedAlternative = (): Message[] | undefined => {
    if (!currentConversation || !canSelectAlternatives) return;
    
    const messages = currentConversation.messages;
    if (messages.length === 0) return;
    
    const lastMessage = messages[messages.length - 1];
    if (lastMessage.role !== "assistant" || !lastMessage.alternatives || lastMessage.alternatives.length <= 1) return;
    
    const idx = lastMessage.selectedAlternativeIndex ?? 0;
    const lockedMessage: Message = {
      ...lastMessage,
      content: lastMessage.alternatives[idx] ?? lastMessage.content,
      alternatives: undefined,
      selectedAlternativeIndex: undefined,
    };
    
    const updatedMessages = [...messages];
    updatedMessages[updatedMessages.length - 1] = lockedMessage;
    updateConversationMessages(updatedMessages);
    setCanSelectAlternatives(false);
    setSelectedAlternativeIndex(0);
    return updatedMessages;
  };
  

  // Helper function to capture debug payload for utility panel
  const captureDebugPayload = (
    model: string,
    characterContext: string,
    beforeContextInstructions: Message[],
    afterContextInstructions: Message[],
    conversationMessages: Message[],
    options: {
      temperature: number;
      maxTokens: number;
      topP: number;
      topK: number;
      enableThinking: boolean;
      thinkingLevel?: string;
      thinkingBudget?: string;
    }
  ) => {
    setApiDebugPayload(JSON.stringify({
      model,
      characterContext: characterContext.substring(0, 500) + (characterContext.length > 500 ? '...[truncated]' : ''),
      beforeContextInstructions: beforeContextInstructions.map(m => ({ role: m.role, content: m.content.substring(0, 200) + (m.content.length > 200 ? '...[truncated]' : '') })),
      messages: conversationMessages.map(m => ({ role: m.role, content: m.content.substring(0, 200) + (m.content.length > 200 ? '...[truncated]' : '') })),
      afterContextInstructions: afterContextInstructions.map(m => ({ role: m.role, content: m.content.substring(0, 200) + (m.content.length > 200 ? '...[truncated]' : '') })),
      options
    }, null, 2));
  };

  const handleSummarize = useCallback(async () => {
    if (!currentConversation || isSummarizing || isLoading) return;

    const msgs = currentConversation.messages;
    const sumConfig = globalSettings.summarization;
    if (!sumConfig.enabled) return;

    const lastIdx = currentConversation.lastSummarizedIndex ?? 0;
    const recentCount = sumConfig.recentMessagesCount ?? 10;
    const messagesToSummarize = getMessagesToSummarize(msgs, lastIdx, recentCount);

    if (messagesToSummarize.length === 0) {
      setErrorRef.current("Write a few lines first, then try again.", { title: "Nothing to summarize yet" });
      return;
    }

    setIsSummarizing(true);
    setErrorRef.current(null);
    const summaryTarget: ActivityTarget = { view: "chat", conversationId: currentConversation.id };
    const summaryJob = startActivity({
      kind: "summary",
      title: `Memory for ${currentConversation.title?.trim() || selectedCharacter?.name || "a story"}`,
      detail: `Summing up ${messagesToSummarize.length} messages…`,
      target: summaryTarget,
    });

    try {
      // Determine which provider to use for summarization
      const providerForSummarization = (sumConfig.provider || activeProvider) as LLMProviderType;
      const currentConfig = providerConfigs[providerForSummarization];
      const activeProfile = currentConfig?.profiles.find(p => p.id === currentConfig?.activeProfileId);

      const profileConfig: ProviderConfig = {
        ...currentConfig,
        apiKey: activeProfile?.apiKey || "",
        projectId: activeProfile?.projectId || "",
        serviceAccountJson: activeProfile?.serviceAccountJson,
        vertexMode: activeProfile?.vertexMode,
        vertexLocation: activeProfile?.vertexLocation,
        selectedModel: sumConfig.modelId || sumConfig.overrideModel || globalSettings.modelId || activeProfile?.selectedModel,
      };

      const sumConfigForService: SummarizationConfig = {
        enabled: sumConfig.enabled,
        trigger: sumConfig.trigger,
        quality: sumConfig.quality,
        overrideModel: sumConfig.modelId || sumConfig.overrideModel || undefined,
        temperature: sumConfig.temperature > 0 ? sumConfig.temperature : undefined,
        messageThreshold: sumConfig.messageThreshold,
        tokenThreshold: sumConfig.tokenThreshold,
        periodicInterval: sumConfig.periodicInterval,
        recentMessagesCount: sumConfig.recentMessagesCount,
        summaryLength: sumConfig.summaryLength,
      };

      setApiDebugPayload(JSON.stringify({
        model: profileConfig.selectedModel,
        characterContext: '',
        instructions: [{ role: "system", content: sumConfig.instructions || '' }],
        messages: messagesToSummarize.map(m => ({ role: m.role, content: m.content.substring(0, 200) + (m.content.length > 200 ? '...[truncated]' : '') })),
        options: {
          temperature: sumConfig.temperature,
          maxTokens: undefined,
          topP: undefined,
          topK: undefined,
          enableThinking: false,
        }
      }, null, 2));

      const result: SummarizationResult = await summarizeConversation({
        messages: messagesToSummarize,
        previousSummary: currentConversation.summaryMemory || null,
        config: sumConfigForService,
        providerConfig: profileConfig,
        customInstructions: sumConfig.instructions,
      });

      if (result.error) {
        console.error("Summarization error:", result.error);
        setErrorRef.current(extractErrorMessage(result.error), { title: "Couldn't update the story memory", action: { label: "Memory", onClick: () => { setSettingsReturn(null); setSettingsBackPage(null); setSettingsPage("memory"); setView("settings"); } } });
        failActivity(summaryJob, extractErrorMessage(result.error), { seen: isLookingAtRef.current(summaryTarget) });
        return;
      }

      const newIdx = getNewSummarizedIndex(msgs, recentCount);

      // Only the summary fields change, so messages sent meanwhile are kept.
      const id = currentConversation.id;
      const patch = { summaryMemory: result.summary, lastSummarizedIndex: newIdx, updatedAt: Date.now() };
      setCurrentConversation((prev) => (prev && prev.id === id ? { ...prev, ...patch } : prev));
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      // A summary needs no attention: it's listed, but never counted as new.
      finishActivity(summaryJob, "Story memory updated", { seen: true });
    } catch (err) {
      console.error("Summarization error:", err);
      if (!wasStopped()) {
        setErrorRef.current(extractErrorMessage(err), { title: "Couldn't update the story memory" });
        failActivity(summaryJob, extractErrorMessage(err), { seen: isLookingAtRef.current(summaryTarget) });
      }
    } finally {
      dropActivityIfRunning(summaryJob);
      setIsSummarizing(false);
    }
  }, [currentConversation, isSummarizing, isLoading, globalSettings.summarization, globalSettings.modelId, providerConfigs, activeProvider, selectedCharacter?.name]);

  const checkAndAutoSummarize = useCallback(() => {
    if (!currentConversation || isSummarizing || isLoading) return;

    const sumConfig = globalSettings.summarization;
    if (!sumConfig.enabled) return;

    const msgs = currentConversation.messages;
    const lastIdx = currentConversation.lastSummarizedIndex ?? 0;

    if (shouldTriggerSummarization(msgs, lastIdx, {
      enabled: sumConfig.enabled,
      trigger: sumConfig.trigger,
      quality: sumConfig.quality,
      messageThreshold: sumConfig.messageThreshold,
      tokenThreshold: sumConfig.tokenThreshold,
      periodicInterval: sumConfig.periodicInterval,
      recentMessagesCount: sumConfig.recentMessagesCount,
    })) {
      handleSummarize();
    }
  }, [currentConversation, isSummarizing, isLoading, globalSettings.summarization, handleSummarize]);

  // Check for auto summary after a reply has been saved, using the chat as it
  // is now rather than as it was when the message was sent.
  useEffect(() => {
    if (isLoading || !autoSummarizePendingRef.current) return;
    autoSummarizePendingRef.current = false;
    checkAndAutoSummarize();
  }, [isLoading, checkAndAutoSummarize]);

  // Starts a Say/Do/Narrate/Free part at the cursor: closes the part the
  // cursor is in, then inserts the new marks with the cursor between them.
  // Selected text is wrapped instead.
  const startInputPart = (mode: InputMode) => {
    const el = inputRef.current;
    const value = input;
    let start = el ? el.selectionStart : value.length;
    let end = el ? el.selectionEnd : value.length;
    const next = INPUT_MODES.find(m => m.id === mode)!;
    const current = INPUT_MODES.find(m => m.id === inputMode)!;

    let before: string;
    let middle = "";
    let after: string;
    if (start !== end) {
      before = value.slice(0, start);
      middle = value.slice(start, end);
      after = value.slice(end);
    } else {
      if (current.close && value.slice(start).startsWith(current.close)) {
        start += current.close.length;
        end = start;
      }
      before = value.slice(0, start);
      after = value.slice(end);
    }
    const gap = before && !/\s$/.test(before) && (next.open || mode === "free") ? " " : "";
    const newValue = before + gap + next.open + middle + next.close + after;
    const cursor = (before + gap + next.open + middle).length + (start !== end && mode !== "free" ? next.close.length : 0);

    // flushSync so the cursor is placed before the next key press arrives.
    flushSync(() => {
      setInput(newValue);
      setInputMode(start !== end ? "free" : mode);
    });
    inputRef.current?.focus();
    inputRef.current?.setSelectionRange(cursor, cursor);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
      return;
    }
    
    // Arrow key navigation for AI alternatives
    if (canSelectAlternatives && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        navigateAlternative(-1);
        return;
      }
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        navigateAlternative(1);
        return;
      }
    }
  };
  
  // Navigate to previous/next alternative
  const navigateAlternative = (direction: number) => {
    if (!currentConversation || !canSelectAlternatives) return;
    
    const messages = currentConversation.messages;
    if (messages.length === 0) return;
    
    const lastMessage = messages[messages.length - 1];
    if (lastMessage.role !== "assistant") return;
    
    const alternatives = lastMessage.alternatives && lastMessage.alternatives.length > 0
      ? lastMessage.alternatives
      : [lastMessage.content];
    const currentIndex = selectedAlternativeIndex || 0;
    const newIndex = Math.max(0, Math.min(alternatives.length - 1, currentIndex + direction));
    
    if (newIndex === currentIndex) return;
    
    setSelectedAlternativeIndex(newIndex);
    const updatedMessage: Message = {
      ...lastMessage,
      content: alternatives[newIndex] ?? lastMessage.content,
      alternatives: alternatives.length > 1 ? alternatives : undefined,
      selectedAlternativeIndex: alternatives.length > 1 ? newIndex : undefined,
    };
    const updatedMessages = [...messages];
    updatedMessages[updatedMessages.length - 1] = updatedMessage;
    updateConversationMessages(updatedMessages);
  };

  // Retry the last message (resend to AI)
  /** note: a one-time direction for this new take ("Rewrite with a note"); never saved. */
  const handleRetry = async (addAlternative: boolean = false, note?: string) => {
    if (isLoading || !currentConversation || !selectedPersona || !selectedCharacter) return;
    
    const messages = currentConversation.messages;
    const lastUserMessageIndex = messages.findLastIndex(m => m.role === "user");
    if (lastUserMessageIndex === -1) return;

    if (addAlternative) {
      // Keep the current reply and add the new one as another alternative.
      // The request must not see the reply it is an alternative to.
      const lastMsg = messages[messages.length - 1];
      if (lastMsg?.role !== "assistant") return;
      const history: Message[] = note?.trim()
        ? [...messages.slice(0, -1), { role: "user", content: instructionText("buttons.rewriteNote", { note: note.trim() }), isContinue: true }]
        : messages.slice(0, -1);
      await requestReply(history, (reply) => {
        const existingAlternatives = lastMsg.alternatives && lastMsg.alternatives.length > 0
          ? lastMsg.alternatives
          : [lastMsg.content];
        const content = replyMessage(reply).content;
        const newAlternatives = [...existingAlternatives, content];
        const newIndex = newAlternatives.length - 1;
        updateConversationMessages([
          ...messages.slice(0, -1),
          { ...lastMsg, content, alternatives: newAlternatives, selectedAlternativeIndex: newIndex },
        ]);
        setSelectedAlternativeIndex(newIndex);
        setCanSelectAlternatives(true);
      });
      return;
    }

    // Replace everything after the last user message (including a failed reply)
    const messagesBeforeRetry = messages.slice(0, lastUserMessageIndex + 1);
    updateConversationMessages(messagesBeforeRetry);
    await requestReply(messagesBeforeRetry, (reply) => {
      updateConversationMessages([...messagesBeforeRetry, replyMessage(reply)]);
      setCanSelectAlternatives(true);
      setSelectedAlternativeIndex(0);
    });
  };
  
  // Generate a new alternative AI response (adds to alternatives array instead of replacing)
  const handleGenerateAlternative = async () => {
    if (isLoading || !currentConversation || !selectedPersona || !selectedCharacter) return;
    
    const lastMessage = currentConversation.messages[currentConversation.messages.length - 1];
    if (lastMessage?.role !== "assistant") return;
    
    await handleRetry(true);
  };

  // Continue the last AI response (for incomplete responses)
  const handleContinue = async () => {
    if (isLoading || !currentConversation || !selectedPersona || !selectedCharacter) return;
    
    const messages = currentConversation.messages;
    const lastAssistantIdx = messages.findLastIndex(m => m.role === "assistant");
    if (lastAssistantIdx === -1) return;
    
    // The continue instruction is only sent, never saved to the chat.
    const history = [...messages, { role: "user" as const, content: instructionText("buttons.continue"), isContinue: true }];

    await requestReply(history, (reply) => {
      // Append to the last reply, keeping its thinking in front.
      const existing = messages[lastAssistantIdx];
      const existingThinking = extractThinkContent(existing.content) || "";
      const combinedThinking = existingThinking + (reply.thinking || "");
      const text = removeThinkTags(existing.content) + reply.text;
      const updated = [...messages];
      updated[lastAssistantIdx] = {
        ...existing,
        content: combinedThinking ? `<think>${combinedThinking}</think>\n\n${text}` : text,
      };
      updateConversationMessages(updated);
    });
  };

  /** Removes every line after `index`. Undo brings them back. */
  const handleRewind = (index: number) => {
    if (!currentConversation || isLoading) return;
    const before = currentConversation;
    if (index >= before.messages.length - 1) return;
    updateConversationMessages(before.messages.slice(0, index + 1));
    offerUndo({ type: "rewind", item: before, timestamp: Date.now() });
  };

  /** Copies the story up to `index` into a new story and opens it; the original stays as it is. */
  const handleBranch = (index: number) => {
    if (!currentConversation || isLoading) return;
    const source = currentConversation;
    const now = Date.now();
    const keep = index + 1;
    const title = (source.title?.trim() || selectedCharacter?.name || "Story").replace(/ \(branch\)$/, "");
    const summaryFits = (source.lastSummarizedIndex ?? 0) <= keep;
    const branch: Conversation = {
      id: crypto.randomUUID(),
      personaId: source.personaId,
      characterId: source.characterId,
      title: `${title} (branch)`,
      messages: source.messages.slice(0, keep).map((m) => ({ ...m })),
      createdAt: now,
      updatedAt: now,
      summaryMemory: summaryFits ? source.summaryMemory : undefined,
      lastSummarizedIndex: summaryFits ? source.lastSummarizedIndex : 0,
      branchOf: { id: source.id, title },
      castIds: source.castIds,
      nextSpeakerId: source.nextSpeakerId,
    };
    setConversations((prev) => [...prev, branch]);
    setCurrentConversation(branch);
    setVisibleMessageCount(20);
    addToast(`Started a branch of "${title}"`, "success");
  };

  // Delete a message from the conversation
  const handleDeleteMessage = (index: number) => {
    if (!currentConversation) return;
    
    const wasLastMessage = index === currentConversation.messages.length - 1;
    const deletedMessage = currentConversation.messages[index];
    const updatedMessages = currentConversation.messages.filter((_, i) => i !== index);
    
    // Special case: if deleting the last AI message with alternatives, delete only the selected alternative
    if (wasLastMessage && deletedMessage?.role === "assistant" && deletedMessage.alternatives && deletedMessage.alternatives.length > 1) {
      const currentIdx = deletedMessage.selectedAlternativeIndex ?? 0;
      const remainingAlternatives = deletedMessage.alternatives.filter((_, i) => i !== currentIdx);
      
      if (remainingAlternatives.length > 0) {
        const newIndex = Math.min(currentIdx, remainingAlternatives.length - 1);
        const updatedMessage: Message = {
          ...deletedMessage,
          content: remainingAlternatives[newIndex],
          alternatives: remainingAlternatives,
          selectedAlternativeIndex: newIndex,
        };
        const newMessages = [...currentConversation.messages];
        newMessages[index] = updatedMessage;
        updateConversationMessages(newMessages);
        setSelectedAlternativeIndex(newIndex);
        setCanSelectAlternatives(true);
        setShowMessageMenu(null);
        return;
      }
    }
    
    updateConversationMessages(updatedMessages);
    setShowMessageMenu(null);
    // Deleting a message inside the summarized part shifts the rest down by one.
    if (index < (currentConversation.lastSummarizedIndex ?? 0)) {
      const id = currentConversation.id;
      const shift = (c: Conversation): Conversation =>
        c.id === id ? { ...c, lastSummarizedIndex: Math.max(0, (c.lastSummarizedIndex ?? 0) - 1) } : c;
      setCurrentConversation((prev) => (prev ? shift(prev) : prev));
      setConversations((prev) => prev.map(shift));
    }
    
    // If we deleted the last user message, unlock alternatives on the new last message
    if (wasLastMessage && deletedMessage?.role === "user" && updatedMessages.length > 0) {
      const newLastMessage = updatedMessages[updatedMessages.length - 1];
      if (newLastMessage.role === "assistant" && newLastMessage.alternatives && newLastMessage.alternatives.length > 0) {
        setSelectedAlternativeIndex(newLastMessage.selectedAlternativeIndex ?? 0);
        setCanSelectAlternatives(true);
      }
    }
    
    // If we deleted the last AI message, disable selection
    if (wasLastMessage && deletedMessage?.role === "assistant") {
      setCanSelectAlternatives(false);
      setSelectedAlternativeIndex(0);
    }
  };

  // Start editing a message
  const handleStartEditMessage = (index: number) => {
    if (!currentConversation) return;
    
    const message = currentConversation.messages[index];
    
    // If editing the last AI message with alternatives, lock the selection first
    if (message.role === "assistant" && index === currentConversation.messages.length - 1 && message.alternatives && message.alternatives.length > 0) {
      const currentContent = message.alternatives[message.selectedAlternativeIndex ?? 0] ?? message.content;
      const updatedMessage: Message = {
        ...message,
        content: currentContent,
        alternatives: undefined,
        selectedAlternativeIndex: undefined,
      };
      const updatedMessages = [...currentConversation.messages];
      updatedMessages[index] = updatedMessage;
      updateConversationMessages(updatedMessages);
      setCanSelectAlternatives(false);
      setSelectedAlternativeIndex(0);
    }
    
    setEditingMessageIndex(index);
    setEditingMessageContent(message.content);
    setShowMessageMenu(null);
  };

  // Cancel editing
  const handleCancelEdit = () => {
    setEditingMessageIndex(null);
    setEditingMessageContent("");
  };

  // Save edited message
  const handleSaveEdit = async (index: number, retry: boolean = true) => {
    if (!currentConversation || !selectedPersona || !selectedCharacter) return;
    if (!editingMessageContent.trim()) return;
    
    const message = currentConversation.messages[index];
    const updatedMessages = [...currentConversation.messages];
    
    // If editing an AI message, lock alternatives and keep only the edited content
    if (message.role === "assistant") {
      updatedMessages[index] = {
        ...message,
        content: editingMessageContent.trim(),
        alternatives: undefined,
        selectedAlternativeIndex: undefined,
      };
      if (index === currentConversation.messages.length - 1) {
        setCanSelectAlternatives(false);
        setSelectedAlternativeIndex(0);
      }
    } else {
      updatedMessages[index] = { ...message, content: editingMessageContent.trim() };
    }
    
    setEditingMessageIndex(null);
    setEditingMessageContent("");

    // Editing a user message with retry: drop everything after it and ask again.
    if (message.role === "user" && retry) {
      const messagesAfterEdit = updatedMessages.slice(0, index + 1);
      updateConversationMessages(messagesAfterEdit);
      await requestReply(messagesAfterEdit, (reply) => {
        updateConversationMessages([...messagesAfterEdit, replyMessage(reply)]);
      });
    } else {
      updateConversationMessages(updatedMessages);
    }
  };

  const goBack = () => {
    if (view === "chat") {
      setView("home");
      setCurrentConversation(null);
    } else if (view === "generator" && currentGeneratorSession) {
      setCurrentGeneratorSession(null);
    } else if (view === "personas") {
      setView("settings");
    } else {
      setView("home");
    }
  };

  // Which main tab a screen belongs to (null inside a story).
  const hasPageHeader = view === "chat" || (view === "generator" && Boolean(currentGeneratorSession));
  const mainTab: MainTab | null =
    view === "home" || view === "newscene" ? "stories"
    : view === "cast" || view === "character" ? "cast"
    : view === "generator" ? "maker"
    : view === "settings" || view === "personas" ? "settings"
    : null;

  const goToTab = (tab: MainTab) => {
    if (tab === "maker") setCurrentGeneratorSession(null);
    if (tab === "settings") { setSettingsPage(null); setSettingsReturn(null); setSettingsBackPage(null); }
    setView(tab === "stories" ? "home" : tab === "maker" ? "generator" : tab);
  };

  /** Open one settings page. Back returns to the screen it was opened from. */
  const openSettings = (page: SettingsPageId) => {
    setSettingsReturn(view === "settings" ? null : view);
    // From one settings page to another (Story styles <-> Instructions), Back returns to the first.
    setSettingsBackPage(view === "settings" ? settingsPage : null);
    setSettingsPage(page);
    setShowScenePanel(false);
    setView("settings");
  };
  const closeSettingsPage = () => {
    if (settingsBackPage) {
      setSettingsPage(settingsBackPage);
      setSettingsBackPage(null);
      return;
    }
    setSettingsPage(null);
    if (settingsReturn) {
      setView(settingsReturn);
      setSettingsReturn(null);
    }
  };

  // Story styles. The active style's parts live in globalInstructions.instructions,
  // which every chat request reads; editing them updates the saved style too.
  const activeStyleId = globalInstructions.activeStyleId ?? null;
  const setStyleParts = (parts: Instruction[]) => {
    setGlobalInstructions(prev => ({ ...prev, instructions: parts }));
    if (activeStyleId) {
      setInstructionPresets(prev => prev.map(p => p.id === activeStyleId ? { ...p, instructions: parts, updatedAt: Date.now() } : p));
    }
  };
  const selectStyle = (id: string | null) => {
    const style = instructionPresets.find(p => p.id === id);
    setGlobalInstructions(prev => ({ ...prev, activeStyleId: style ? style.id : null, instructions: style ? style.instructions.map(i => ({ ...i })) : [] }));
  };
  const createStyle = (name: string, parts: Instruction[]) => {
    const style: InstructionPreset = { id: `preset_${Date.now()}`, name, instructions: parts, createdAt: Date.now(), updatedAt: Date.now() };
    setInstructionPresets(prev => [...prev, style]);
    setGlobalInstructions(prev => ({ ...prev, activeStyleId: style.id, instructions: parts.map(i => ({ ...i })) }));
    return style;
  };
  const renameStyle = (id: string, name: string) =>
    setInstructionPresets(prev => prev.map(p => p.id === id ? { ...p, name, updatedAt: Date.now() } : p));
  const deleteStyle = (id: string) => {
    if (id === DEFAULT_INSTRUCTION_PRESET.id) return;
    setInstructionPresets(prev => prev.filter(p => p.id !== id));
    if (id === activeStyleId) selectStyle(null);
  };
  /** Puts the built-in style's parts back to how the app ships them. */
  /** Changes one of the app's own instructions; null puts the original back. */
  const setInstructionOverride = (key: string, text: string | null) => {
    setGlobalInstructions((prev) => {
      const overrides = { ...(prev.overrides ?? {}) };
      if (text === null) delete overrides[key];
      else overrides[key] = text;
      return { ...prev, overrides: cleanOverrides(overrides) };
    });
  };

  /** Writes a style part from the user's words with the connected chat model. */
  /** The connected chat model's settings, for side requests like the writer. */
  const activeChatConfig = (): ProviderConfig => {
    const currentConfig = providerConfigs[activeProvider];
    const activeProfile = currentConfig?.profiles.find(p => p.id === currentConfig.activeProfileId) ?? currentConfig?.profiles[0];
    if (!currentConfig || !activeProfile) throw new Error("Connect a model first in Settings, Connection.");
    return {
      ...currentConfig,
      apiKey: activeProfile.apiKey || "",
      projectId: activeProfile.projectId || "",
      serviceAccountJson: activeProfile.serviceAccountJson,
      vertexMode: activeProfile.vertexMode,
      vertexLocation: activeProfile.vertexLocation,
      selectedModel: globalSettings.modelId || activeProfile.selectedModel,
    };
  };

  /**
   * The pen in the message box: rewrites the player's draft, or writes their
   * next line when the box is empty. The result goes in the box, not sent.
   */
  const [assist, setAssist] = useState<{ busy: boolean; before: string | null; controller?: AbortController }>({ busy: false, before: null });
  const assistInput = async () => {
    if (assist.busy) {
      assist.controller?.abort();
      setAssist((a) => ({ ...a, busy: false, controller: undefined }));
      return;
    }
    if (!currentConversation || !selectedPersona) return;
    const draft = input.trim();
    const you = selectedPersona.name;
    const controller = new AbortController();
    setAssist({ busy: true, before: null, controller });
    try {
      const cast = [selectedCharacter, ...sceneOthers(currentConversation)].filter((c): c is Character => Boolean(c));
      const about = [
        `[${you}]\n${selectedPersona.description || "No description."}`,
        ...cast.map((c) => `[${c.name}]\n${replaceMacros(c.description, you, c.name).slice(0, 600)}`),
      ].join("\n\n");
      const lines = currentConversation.messages
        .filter((m) => !m.isContinue && m.role !== "system")
        .slice(-12)
        .map((m) => `${m.role === "user" ? you : selectedCharacter?.name ?? "Story"}: ${replaceMacros(removeThinkTags(m.content), you, selectedCharacter?.name ?? "").trim()}`);
      const system = `${instructionText(draft ? "buttons.improve" : "buttons.writeForMe", { user: you })}\n\n${about}`;
      const user = [
        currentConversation.summaryMemory ? `Earlier in the story:\n${currentConversation.summaryMemory}` : "",
        `Story so far, latest last:\n${lines.join("\n\n") || "(nothing yet)"}`,
        draft ? `My draft:\n${draft}` : `Write ${you}'s next message.`,
      ].filter(Boolean).join("\n\n");
      const response = await sendChatMessage(
        [{ role: "system", content: system }, { role: "user", content: user }],
        activeChatConfig(),
        { temperature: 0.8, maxTokens: 800, topP: 1, topK: 40, enableThinking: false, abortController: controller }
      );
      if (controller.signal.aborted) return;
      if (response.error) throw new Error(extractErrorMessage(response.error));
      // Models sometimes start with "Name:" or wrap the whole line in a code fence.
      const written = removeThinkTags(response.content || "")
        .replace(/^```\w*\n?|```$/g, "")
        .trim()
        .replace(new RegExp(`^\\**${you.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\**:\\s*`, "i"), "");
      if (!written) throw new Error("the model sent an empty reply");
      setInput(written);
      setAssist({ busy: false, before: input });
      inputRef.current?.focus();
    } catch (e) {
      if (controller.signal.aborted) return;
      setAssist({ busy: false, before: null });
      setError(e instanceof Error ? e.message : String(e), { title: draft ? "Couldn't improve your line" : "Couldn't write your line" });
    }
  };

  const writeInstruction = async (ask: string, where: PartWhere, signal: AbortSignal, change?: { previous: string; request: string }) => {
    const config = activeChatConfig();
    const system = instructionText("writer.system", { when: instructionText(`writer.${where}`) });
    const user = change
      ? `What I want: ${ask}\n\nYour last version:\n${change.previous}\n\nChange it like this: ${change.request}`
      : `What I want: ${ask}`;
    const controller = new AbortController();
    signal.addEventListener("abort", () => controller.abort(), { once: true });
    const response = await sendChatMessage(
      [{ role: "system", content: system }, { role: "user", content: user }],
      config,
      { temperature: 0.7, maxTokens: 1500, topP: 1, topK: 40, enableThinking: false, abortController: controller }
    );
    if (response.error) throw new Error(extractErrorMessage(response.error));
    const written = parseWrittenInstruction(removeThinkTags(response.content || ""));
    if (!written.text) throw new Error("the model sent an empty reply");
    return written;
  };

  const writePart: WritePart = async (characterId, ask, signal, change, draft) => {
    const character = draft ?? characters.find((c) => c.id === characterId);
    if (!character) throw new Error("that character is gone");
    const system = `${instructionText("maker.part", { char: character.name })}\n\n[${character.name}]\n${replaceMacros(character.description, "{{user}}", character.name).slice(0, 2000)}`;
    const others = (character.parts ?? []).filter((p) => p.name.trim()).map((p) => `${p.name}${p.group ? ` (${p.group})` : ""}`);
    const user = [
      others.length ? `Parts the card already has: ${others.join(", ")}` : "",
      `What I want: ${ask}`,
      change ? `Your last version:\nName: ${change.previous.name}\nGroup: ${change.previous.group}\n${change.previous.text}\n\nChange it like this: ${change.request}` : "",
    ].filter(Boolean).join("\n\n");
    const controller = new AbortController();
    signal.addEventListener("abort", () => controller.abort(), { once: true });
    const response = await sendChatMessage(
      [{ role: "system", content: system }, { role: "user", content: user }],
      activeChatConfig(),
      { temperature: 0.8, maxTokens: 800, topP: 1, topK: 40, enableThinking: false, abortController: controller }
    );
    if (response.error) throw new Error(extractErrorMessage(response.error));
    const written = parseWrittenPart(removeThinkTags(response.content || ""));
    if (!written.text) throw new Error("the model sent an empty reply");
    return written;
  };

  /** Adds a written part to a saved character's card. */
  const addPartTo = (character: Character, part: CharacterPart) => {
    const fresh = characters.find((c) => c.id === character.id) ?? character;
    saveCharacter({ ...fresh, parts: [...(fresh.parts ?? []), part] });
  };

  /** Turns a story's card parts on or off for one character. */
  const setStoryPicks = (character: Character, picks: string[]) => {
    if (!currentConversation) return;
    patchCurrentConversation({ partPicks: { ...(currentConversation.partPicks ?? {}), [character.id]: picks } });
  };

  /** The next reply of the open (or latest) story, block by block, for Settings > Instructions. */
  const sentPreview = (): { title: string; blocks: SentBlock[] } | null => {
    const conversation = currentConversation ?? [...conversations].sort((a, b) => b.updatedAt - a.updatedAt)[0];
    const character = conversation && characters.find((c) => c.id === conversation.characterId);
    const persona = conversation && personas.find((p) => p.id === conversation.personaId);
    if (!conversation || !character || !persona) return null;
    const others = sceneOthers(conversation);
    const nextName = conversation.nextSpeakerId ? [character, ...others].find((c) => c.id === conversation.nextSpeakerId)?.name : undefined;
    const built = buildFullSystemPrompt(
      character,
      persona.name,
      personaContextText(persona, [character, ...others]),
      conversation.messages,
      globalInstructions,
      conversation.summaryMemory,
      others.length ? { others, nextName } : undefined,
      conversation.partPicks
    );
    const SOURCE = { card: "Your card", app: "App", memory: "Memory" } as const;
    const lines = conversation.messages.filter((m) => !m.isContinue && m.role !== "system");
    const recent = lines.slice(-2).map((m) => `${m.role === "user" ? persona.name : character.name}: ${removeThinkTags(m.content).replace(/\s+/g, " ").trim().slice(0, 160)}`);
    const fromLabel = (msg: { content: string }, label: { label: string; partId?: string; key?: string }): SentBlock => ({
      label: label.label,
      source: label.partId ? "Style" : label.key ? "App" : "Your card",
      text: msg.content,
      partId: label.partId,
      key: label.key,
    });
    return {
      title: conversation.title?.trim() || character.name,
      blocks: [
        ...built.opening.map((part) => ({ label: part.label, source: SOURCE[part.source], text: part.text, key: part.key })),
        ...built.beforeContextInstructions.map((msg, i) => fromLabel(msg, built.labels.before[i] ?? { label: "Part" })),
        {
          label: "The story so far",
          source: "Chat",
          text: `${lines.length === 1 ? "1 message" : `${lines.length} messages`}${built.inlineInstructions.length ? `, with ${built.inlineInstructions.length} style part${built.inlineInstructions.length === 1 ? "" : "s"} placed inside` : ""}${recent.length ? `\n…\n${recent.join("\n")}` : ""}`,
        },
        ...built.afterContextInstructions.map((msg, i) => fromLabel(msg, built.labels.after[i] ?? { label: "Part" })),
      ],
    };
  };

  const resetBuiltInStyle = () => {
    const parts = DEFAULT_INSTRUCTION_PRESET.instructions.map(i => ({ ...i }));
    setInstructionPresets(prev => prev.map(p => p.id === DEFAULT_INSTRUCTION_PRESET.id ? { ...DEFAULT_INSTRUCTION_PRESET, instructions: parts, updatedAt: Date.now() } : p));
    if (activeStyleId === DEFAULT_INSTRUCTION_PRESET.id) setGlobalInstructions(prev => ({ ...prev, instructions: parts.map(i => ({ ...i })) }));
  };
  const exportStyle = (id: string) => {
    const style = instructionPresets.find(p => p.id === id);
    if (!style) return;
    const blob = new Blob([JSON.stringify({ type: "roleplay-studio-style", version: 1, name: style.name, instructions: style.instructions }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${style.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "style"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /** Remove everything this app stores in the browser, then start fresh. */
  const deleteAllData = async () => {
    await clearConversations();
    await clearRestorePoints().catch(() => {});
    localStorage.removeItem(DAMAGE_OFFER_KEY);
    localStorage.removeItem(DAMAGE_NAMES_KEY);
    Object.keys(localStorage).filter(key => key.startsWith("chat_")).forEach(key => localStorage.removeItem(key));
    window.location.reload();
  };

  // New scene opens fresh each time, optionally with a character or persona already picked.
  const [newSceneInit, setNewSceneInit] = useState<{ characterId?: string; personaId?: string }>({});
  const [newSceneKey, setNewSceneKey] = useState(0);
  const openNewScene = (init: { characterId?: string; personaId?: string } = {}) => {
    const lastPersonaId = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt)[0]?.personaId;
    // A persona made for this character goes first.
    const linkedPersonaId = init.characterId ? personas.find((p) => p.characterId === init.characterId)?.id : undefined;
    setNewSceneInit({ personaId: init.personaId ?? linkedPersonaId ?? selectedPersona?.id ?? lastPersonaId, characterId: init.characterId });
    setNewSceneKey((k) => k + 1);
    setView("newscene");
  };


  // Recent chats across every persona and character, newest first (sidebar + home)
  const [chatSearch, setChatSearch] = useState("");
  const [showPersonaMenu, setShowPersonaMenu] = useState(false);
  const recentChats = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    return [...conversations]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((conversation) => {
        const character = characters.find((c) => c.id === conversation.characterId);
        const persona = personas.find((p) => p.id === conversation.personaId);
        if (!character || !persona) return null;
        const last = [...conversation.messages].reverse().find((m) => !m.isContinue && m.role !== "system");
        const preview = last
          ? removeThinkTags(last.content)
              .replace(/\{\{user\}\}/gi, persona.name)
              .replace(/\{\{char\}\}/gi, character.name)
              .replace(/^\[Narration:\s*/i, "")
              .replace(/\[\[([^\[\]\n]+)\]\]:?\s*/g, "$1: ")
              .replace(/[*_\[\]]/g, "")
              .replace(/\s+/g, " ")
              .trim()
          : "";
        return { conversation, character, persona, preview };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .filter((row) => !q || (row.conversation.title ?? "").toLowerCase().includes(q) || row.character.name.toLowerCase().includes(q) || row.persona.name.toLowerCase().includes(q) || row.preview.toLowerCase().includes(q))
  }, [conversations, characters, personas, chatSearch]);

  const openChat = (conversation: Conversation) => {
    const character = characters.find((c) => c.id === conversation.characterId);
    const persona = personas.find((p) => p.id === conversation.personaId);
    if (!character || !persona) return;
    setSelectedPersona(persona);
    setSelectedCharacter(character);
    setCurrentConversation(conversation);
    setVisibleMessageCount(20);
    setView("chat");
  };


  /** Change who you play in the open chat. Saved on the conversation. */
  const switchPersona = (persona: Persona) => {
    setShowPersonaMenu(false);
    if (!currentConversation || persona.id === currentConversation.personaId) return;
    const updated = { ...currentConversation, personaId: persona.id, updatedAt: Date.now() };
    setSelectedPersona(persona);
    setCurrentConversation(updated);
    setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const formatChatTime = (ts: number) => {
    const d = new Date(ts);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
    const days = Math.floor((now.getTime() - ts) / 86400000);
    if (days < 7) return d.toLocaleDateString([], { weekday: "short" });
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  };

  const lastPlayedByCharacter = useMemo(() => {
    const last: Record<string, number> = {};
    for (const c of conversations) last[c.characterId] = Math.max(last[c.characterId] ?? 0, c.updatedAt);
    return last;
  }, [conversations]);

  const providerName = AVAILABLE_PROVIDERS.find((p) => p.id === activeProvider)?.name || "AI";
  const activeModelId = globalSettings.modelId || getActiveProfile(activeProvider)?.selectedModel || "";
  const modelShort = activeModelId.split("/").pop() || "";
  const modelLabel = modelShort ? `${providerName} · ${modelShort}` : providerName;
  const isConnected = connectionStatus[activeProvider]?.status === "connected";

  // Rough size of what this browser stores, for the Backups page.
  const storageUse = useMemo(() => {
    if (view !== "settings" || settingsPage !== "backups") return { stories: 0, characters: 0, settings: 0 };
    const bytes = (value: unknown) => new Blob([JSON.stringify(value ?? "")]).size;
    let settings = 0;
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("chat_") && key !== CHARACTERS_KEY && key !== CONVERSATIONS_KEY) settings += (localStorage.getItem(key)?.length ?? 0) * 2;
    }
    return { stories: bytes(conversations), characters: bytes(characters), settings };
  }, [view, settingsPage, conversations, characters]);

  const activeStyleName = instructionPresets.find(p => p.id === activeStyleId)?.name;
  const changedInstructions = Object.keys(globalInstructions.overrides ?? {}).length;
  const appearanceLabel = useAppearanceLabel();
  const settingsSections: SettingsSection[] = [
    {
      title: "Model",
      rows: [
        { label: "Connection", value: providerName, onClick: () => openSettings("connection"), icon: <path strokeLinecap="round" strokeLinejoin="round" d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" /> },
        { label: "Writing and length", value: replyLengthLabel(globalSettings), onClick: () => openSettings("writing"), icon: <path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" /> },
      ],
    },
    {
      title: "Story",
      rows: [
        { label: "Story styles", value: activeStyleName ?? "None", onClick: () => openSettings("styles"), icon: <path strokeLinecap="round" d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /> },
        { label: "Instructions", value: changedInstructions ? `${changedInstructions} changed` : "All", onClick: () => openSettings("instructions"), icon: <path strokeLinecap="round" strokeLinejoin="round" d="M7 4h7l4 4v12H7zM14 4v4h4M10 12h5M10 16h5" /> },
        { label: "Memory", value: summaryLabel(globalSettings.summarization), onClick: () => openSettings("memory"), icon: <><circle cx="12" cy="12" r="8" /><path strokeLinecap="round" d="M12 8v4l3 2" /></> },
      ],
    },
    {
      title: "You",
      rows: [
        { label: "Personas", value: personas.length ? `${personas.length}` : undefined, onClick: () => setView("personas"), icon: <><circle cx="12" cy="8" r="4" /><path strokeLinecap="round" d="M4 21a8 8 0 0 1 16 0" /></> },
      ],
    },
    {
      title: "App",
      rows: [
        { label: "Appearance", value: appearanceLabel, onClick: () => openSettings("appearance"), icon: <><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" stroke="none" /></> },
      ],
    },
    {
      title: "Your data",
      rows: [
        { label: "Backups", value: backupLabel(autoExport), onClick: () => openSettings("backups"), icon: <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v11m-5-5 5 5 5-5M5 20h14" /> },
        { label: "Tools", value: "Logs", onClick: () => openSettings("tools"), icon: <path strokeLinecap="round" strokeLinejoin="round" d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" /> },
      ],
    },
  ];

  // Calculate total context tokens for current conversation
  const contextTokens = useMemo(() => {
    if (view !== "chat" || !currentConversation || !selectedCharacter || !selectedPersona) {
      return 0;
    }
    
    // Calculate system prompt tokens
    const { systemPrompt, characterContext, beforeContextInstructions, afterContextInstructions } = buildFullSystemPrompt(
      selectedCharacter,
      selectedPersona.name,
      personaContextText(selectedPersona, [selectedCharacter, ...sceneOthers(currentConversation)]),
      currentConversation.messages,
      globalInstructions,
      undefined,
      (() => {
        const others = (currentConversation.castIds ?? [])
          .filter((id) => id !== currentConversation.characterId)
          .map((id) => characters.find((c) => c.id === id))
          .filter((c): c is Character => Boolean(c));
        return others.length > 0 ? { others } : undefined;
      })(),
      currentConversation.partPicks
    );
    const systemTokens = estimateTokens(systemPrompt);
    
    // Calculate message tokens
    const messageTokens = currentConversation.messages.reduce((total, msg) => {
      const thinkContent = extractThinkContent(msg.content);
      return total + estimateTokens(msg.content) + (thinkContent ? estimateTokens(thinkContent) : 0);
    }, 0);
    
    return systemTokens + messageTokens;
  }, [view, currentConversation, selectedCharacter, selectedPersona, globalInstructions, characters]);

  const generatorContextTokens = useMemo(() => {
    if (view !== "generator" || !currentGeneratorSession) {
      return 0;
    }

    const systemTokens = estimateTokens(globalInstructions.overrides?.["maker.interview"] ?? DEFAULT_MAKER_PROMPT);

    const messageTokens = currentGeneratorSession.messages.reduce((total, msg) => {
      const thinkContent = extractThinkContent(msg.content);
      return total + estimateTokens(msg.content) + (thinkContent ? estimateTokens(thinkContent) : 0);
    }, 0);

    return systemTokens + messageTokens;
  }, [view, currentGeneratorSession, globalInstructions]);

  const replyHere = isLoading && replyConversationId === currentConversation?.id;

  // Story list marks: a reply being written, or one you haven't seen.
  const storyMarks: Record<string, "running" | "new"> = {};
  for (const a of activity) {
    if (a.kind !== "reply" || a.target.view !== "chat") continue;
    if (a.state === "running") storyMarks[a.target.conversationId] = "running";
    else if (a.state === "done" && !a.seen && !storyMarks[a.target.conversationId]) storyMarks[a.target.conversationId] = "new";
  }
  // The Maker answer being written shows only in the idea it belongs to.
  const makerStream = generatorSessionId && generatorSessionId === currentGeneratorSession?.id ? generatorStreamingContent : "";

  /** Opens the page an Activity item belongs to. */
  const openActivityTarget = (target: ActivityTarget) => {
    if (target.view === "chat") {
      const conversation = conversations.find((c) => c.id === target.conversationId);
      if (conversation) openChat(conversation);
      else addToast("That story was deleted.", "error");
    } else if (target.view === "portrait" && target.characterId.startsWith("scene:")) {
      const request = momentDrawsRef.current.get(target.characterId);
      const conversation = conversations.find((c) => c.id === (request?.conversationId ?? target.characterId.split(":")[1]));
      if (!conversation) {
        addToast("That story was deleted.", "error");
        return;
      }
      openChat(conversation);
      if (request) setMomentDraw(request);
    } else if (target.view === "portrait" && target.characterId.startsWith("persona:")) {
      setPersonaDraw({ personaId: target.characterId.slice("persona:".length), nonce: Date.now() });
      setView("personas");
    } else if (target.view === "portrait") {
      const character = characters.find((c) => c.id === target.characterId);
      if (!character) {
        addToast("That character was deleted.", "error");
        return;
      }
      setEditorTarget({ character, isSaved: true, returnTo: view === "character" ? "cast" : view, openPortrait: true, nonce: Date.now() });
      setView("character");
    } else {
      const session = generatorSessions.find((x) => x.id === target.sessionId);
      if (!session) {
        addToast("That Maker idea was deleted.", "error");
        return;
      }
      setCurrentGeneratorSession(session);
      setView("generator");
    }
  };

  return (
    <ActivityNav.Provider value={openActivityTarget}>
    <div className="flex flex-col h-dvh bg-page">
      <TopBar
        active={mainTab}
        onTab={goToTab}
        onNewScene={() => openNewScene()}
        modelLabel={modelLabel}
        connected={isConnected}
        onModel={() => setShowModelSheet(true)}
      />
      {(view === "home" || view === "cast" || (view === "settings" && !settingsPage) || view === "personas" || (view === "generator" && !currentGeneratorSession)) && (
        <BottomBar active={mainTab} onTab={goToTab} onNewScene={() => openNewScene()} />
      )}

      {/* Page header for screens inside a story, Maker and Personas (the main tabs draw their own) */}
      {hasPageHeader && (
      <header className={`flex-shrink-0 z-50 fixed top-0 lg:top-16 left-0 right-0 bg-page/90 backdrop-blur-xl border-b border-line ${view === "chat" ? "xl:pr-[320px]" : ""}`}>
        <div className="max-w-4xl mx-auto px-3 sm:px-4 py-3 sm:py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 overflow-hidden">
              <button
                onClick={() => goBack()}
                className="w-10 h-10 flex items-center justify-center hover:bg-sunken rounded-lg transition-colors flex-shrink-0"
                aria-label={view === "chat" ? "Back to stories" : "Back"}
              >
                <svg className="w-5 h-5 text-fg-muted" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6" />
                </svg>
              </button>
              <div className="min-w-0 flex-1 overflow-hidden">
                <h1 className={`text-lg sm:text-xl text-fg truncate ${view === "chat" ? "font-story font-medium" : "font-semibold"}`}>
                  {view === "chat" && currentConversation && selectedCharacter
                    ? currentConversation.title?.trim() || selectedCharacter.name
                    : currentGeneratorSession?.name?.trim() || "New idea"}
                </h1>
                <p className={`truncate ${view === "chat" ? "font-mono text-[11px] uppercase tracking-[0.08em] text-fg-muted" : "text-sm text-fg-muted"}`}>
                  {view === "chat" && currentConversation
                    ? `${sceneOthers(currentConversation).length > 0 ? `${sceneOthers(currentConversation).length + 1} characters · ` : currentConversation.title?.trim() && selectedCharacter ? `${selectedCharacter.name} · ` : ""}with ${selectedPersona?.name ?? "you"} · ${lineCountText(currentConversation.messages.filter(m => !m.isContinue).length)}`
                    : `~${generatorContextTokens.toLocaleString()} context tokens · ${providerName}`}
                </p>
              </div>
            </div>
            
            {/* Header Actions Burger Menu - Settings, Character Card, Utility */}
            <div className="relative flex items-center gap-1">
              {view === "chat" && currentConversation && (
                <button
                  onClick={() => setShowScenePanel(true)}
                  className="xl:hidden w-11 h-11 flex items-center justify-center rounded-xl text-fg-soft hover:bg-sunken transition-colors"
                  aria-label="Open scene panel"
                  title="Scene"
                >
                  <svg className="w-[22px] h-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M15 4v16" /></svg>
                </button>
              )}
            </div>
            
            {/* User menu and usage stats removed with Puter.js */}
          </div>
        </div>
      </header>
      )}

      {/* Undo Toast */}
      {showUndoToast && deletedItem && (
        <div className="fixed bottom-32 left-0 right-0 z-[1000] px-4 py-3">
          <div className="max-w-4xl mx-auto">
            <div className="bg-sunken border border-line-strong rounded-lg px-4 py-3 text-fg shadow-xl backdrop-blur-sm flex items-center justify-between">
              <div className="flex items-center gap-3">
                <svg className="w-5 h-5 text-warn-strong" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                <span className="text-sm">
                  {deletedItem.type === "persona" && `Deleted "${(deletedItem.item as Persona).name}"`}
                  {deletedItem.type === "character" && `Deleted "${(deletedItem.item as Character).name}"`}
                  {deletedItem.type === "conversation" && `Deleted conversation`}
                  {deletedItem.type === "rewind" && `Went back to an earlier line`}
                </span>
              </div>
              <button
                onClick={handleUndoDelete}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-warn hover:bg-warn-strong text-page rounded-lg transition-colors text-sm"
              >
                Undo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content - Add top padding for fixed header */}
      <div ref={scrollContainerRef} className={`flex-1 overflow-y-auto ${hasPageHeader ? "pt-20 lg:pt-[140px]" : "lg:mt-16"}`}>
        <div className={view === "home" || view === "cast" || view === "newscene" || view === "settings" || view === "character" || view === "personas" ? "" : view === "chat" ? "px-3 sm:px-4 pt-4 sm:pt-6" : "max-w-4xl mx-auto px-3 sm:px-4 pt-4 sm:pt-6 pb-28 lg:pb-6"}>
          {view === "home" && (
            <StoriesHome
              rows={recentChats}
              search={chatSearch}
              onSearch={setChatSearch}
              onOpen={openChat}
              onNewScene={() => openNewScene()}
              onRename={renameConversation}
              onDelete={(conversation) => deleteConversation(conversation.id)}
              fillNames={(text, persona, character) => replaceMacros(text, persona.name, character.name)}
              stripThinking={removeThinkTags}
              formatTime={formatChatTime}
              modelChip={<ModelChip label={modelShort || providerName} connected={isConnected} onClick={() => setShowModelSheet(true)} />}
              marks={storyMarks}
            />
          )}

          {view === "newscene" && (
            <NewScene
              key={newSceneKey}
              characters={characters}
              personas={personas}
              initialCharacterId={newSceneInit.characterId}
              initialPersonaId={newSceneInit.personaId}
              onBack={() => setView("home")}
              onStart={createConversation}
              onCreatePersona={addPersona}
              onNewCharacter={() => openCharacterEditor()}
              fillNames={(text, persona, character) => replaceMacros(text, persona?.name ?? "you", character.name)}
            />
          )}

          {view === "settings" && !settingsPage && <SettingsHome sections={settingsSections} />}
          {view === "settings" && settingsPage === "connection" && (
            <ConnectionPage
              onBack={closeSettingsPage}
              providerConfigs={providerConfigs}
              setProviderConfigs={setProviderConfigs}
              activeProvider={activeProvider}
              connectionStatus={connectionStatus}
              onConnect={handleConnectProvider}
              providerModels={providerModels}
              modelsFetching={modelsFetching}
              globalSettings={globalSettings}
              setGlobalSettings={setGlobalSettings}
              selectProfile={selectProfile}
              deleteProfile={deleteProfile}
            />
          )}
          {view === "settings" && settingsPage === "writing" && (
            <WritingPage
              onBack={closeSettingsPage}
              globalSettings={globalSettings}
              setGlobalSettings={setGlobalSettings}
              activeProvider={activeProvider}
              model={providerModels[activeProvider]?.find(m => m.id === globalSettings.modelId)}
            />
          )}
          {view === "settings" && settingsPage === "styles" && (
            <StylesPage
              onBack={closeSettingsPage}
              styles={instructionPresets}
              activeId={activeStyleId}
              parts={globalInstructions.instructions}
              onSelect={selectStyle}
              onPartsChange={setStyleParts}
              onCreate={createStyle}
              onRename={renameStyle}
              onDelete={deleteStyle}
              builtInId={DEFAULT_INSTRUCTION_PRESET.id}
              onResetBuiltIn={resetBuiltInStyle}
              onExport={exportStyle}
              importSlot={<StyleImportButton existingNames={instructionPresets.map(p => p.name)} onImport={(name, parts) => { void saveSettingsPoint("Before a style import").catch(() => {}); createStyle(name, parts); }} />}
              onOpenInstructions={() => openSettings("instructions")}
            />
          )}
          {view === "settings" && settingsPage === "instructions" && (
            <InstructionsPage
              onBack={closeSettingsPage}
              overrides={globalInstructions.overrides ?? {}}
              onOverride={setInstructionOverride}
              styleName={activeStyleName ?? null}
              styleParts={globalInstructions.instructions}
              onPartsChange={setStyleParts}
              partDefaults={activeStyleId === DEFAULT_INSTRUCTION_PRESET.id ? Object.fromEntries(DEFAULT_INSTRUCTION_PRESET.instructions.map(p => [p.id, p.content])) : {}}
              onOpenStyles={() => openSettings("styles")}
              summaryNotes={globalSettings.summarization.instructions ?? ""}
              onSummaryNotes={(text) => setGlobalSettings(prev => ({ ...prev, summarization: { ...prev.summarization, instructions: text } }))}
              writeInstruction={globalSettings.modelId ? writeInstruction : undefined}
              sentPreview={sentPreview}
            />
          )}
          {view === "settings" && settingsPage === "memory" && (
            <MemoryPage
              onBack={closeSettingsPage}
              globalSettings={globalSettings}
              setGlobalSettings={setGlobalSettings}
              activeProvider={activeProvider}
              providerModels={providerModels}
              story={currentConversation ? {
                title: currentConversation.title?.trim() || characters.find(c => c.id === currentConversation.characterId)?.name || "This story",
                lines: currentConversation.messages.filter(m => !m.isContinue).length,
                summary: currentConversation.summaryMemory,
              } : undefined}
              isSummarizing={isSummarizing}
              onSummarize={handleSummarize}
              onEditSummary={(text) => {
                if (!currentConversation) return;
                const id = currentConversation.id;
                const patch = { summaryMemory: text.trim() || undefined, updatedAt: Date.now() };
                setCurrentConversation(prev => (prev && prev.id === id ? { ...prev, ...patch } : prev));
                setConversations(prev => prev.map(c => (c.id === id ? { ...c, ...patch } : c)));
              }}
            />
          )}
          {view === "settings" && settingsPage === "backups" && (
            <BackupsPage
              onBack={closeSettingsPage}
              autoExport={autoExport}
              setAutoExport={setAutoExport}
              counts={{ stories: conversations.length, characters: characters.length, personas: personas.length }}
              storage={storageUse}
              onExport={handleExportData}
              onImport={handleImportData}
              onDeleteAll={deleteAllData}
              storyIds={new Set(conversations.map(c => c.id))}
              characterIds={new Set(characters.map(c => c.id))}
              onRestoreStory={(c) => void restoreStory(c)}
            />
          )}
          {view === "settings" && settingsPage === "appearance" && <AppearancePage onBack={closeSettingsPage} />}
          {view === "settings" && settingsPage === "tools" && (
            <ToolsPage
              onBack={closeSettingsPage}
              tags={currentConversation ? currentConversation.messages.flatMap((m, i) =>
                m.role === "assistant" ? extractAllTags(m.content).map(t => ({ line: i + 1, name: t.tagName, content: t.content })) : []
              ) : undefined}
              lastPayload={apiDebugPayload}
              onClearPayload={() => setApiDebugPayload(null)}
            />
          )}

          {view === "character" && editorTarget && (
            <CharacterEditor
              key={`${editorTarget.character.id}-${editorTarget.nonce ?? 0}`}
              // Back from a settings page, the editor reopens with what was saved meanwhile.
              initial={characters.find(c => c.id === editorTarget.character.id) ?? editorTarget.character}
              isSaved={editorTarget.isSaved}
              onSave={saveCharacter}
              onBack={() => setView(editorTarget.returnTo)}
              onPlay={(character) => {
                saveCharacter(character);
                openNewScene({ characterId: character.id });
              }}
              portrait={portraitTools}
              openPortrait={editorTarget.openPortrait}
              writePart={globalSettings.modelId ? writePart : undefined}
              initialTab={editorTarget.tab}
            />
          )}

          {partWriterFor && (
            <PartWriter
              characterId={partWriterFor.id}
              name={partWriterFor.name}
              groups={partGroups(characters.find((c) => c.id === partWriterFor.id) ?? partWriterFor).map((g) => g.name).filter(Boolean)}
              write={writePart}
              onAdd={(part) => addPartTo(partWriterFor, part)}
              onClose={() => setPartWriterFor(null)}
            />
          )}

          {view === "personas" && (
            <PersonasPage
              personas={personas}
              characters={characters}
              onBack={() => setView("settings")}
              onAdd={(name, description, avatar) => addPersona(name, description, avatar ? { avatar } : undefined)}
              onUpdate={updatePersona}
              onDelete={(persona) => deletePersona(persona.id)}
              onStartScene={selectPersona}
              portrait={portraitTools}
              drawFor={personaDraw}
            />
          )}

          {view === "cast" && (
            <CastGrid
              characters={characters}
              lastPlayed={lastPlayedByCharacter}
              sortOrder={characterSortOrder}
              onSortOrder={setCharacterSortOrder}
              onCreate={() => openCharacterEditor()}
              onImport={() => fileInputRef.current?.click()}
              onStartScene={(character) => openNewScene({ characterId: character.id })}
              onEdit={(character) => openCharacterEditor(character)}
              onDelete={(character) => deleteCharacter(character.id)}
              generatePersona={generatePersonaFor}
              onSavePersona={(character, draft) => addPersona(draft.name, draft.description, { characterId: character.id, relationship: draft.relationship }).id}
              onStartSceneAs={(character, personaId) => openNewScene({ characterId: character.id, personaId })}
              onAddPart={(character) => (globalSettings.modelId ? setPartWriterFor(character) : openCharacterEditor(character, {}, false, "parts"))}
              notice={
                importError ? (
                  <div className="bg-pen-tint border border-pen-line rounded-xl px-4 py-3 text-pen text-sm">{importError}</div>
                ) : importSuccess ? (
                  <div className="bg-ok-tint border border-ok-line rounded-xl px-4 py-3 text-ok text-sm">{importSuccess}</div>
                ) : null
              }
            />
          )}
          <input type="file" ref={fileInputRef} accept=".json,application/json" onChange={handleImportCharacter} className="hidden" />

          {/* Generator View */}
          {view === "generator" && (
            <div className="space-y-6">
              {!currentGeneratorSession ? (
                <MakerHome
                  sessions={generatorSessions}
                  onNew={startGeneratorSession}
                  onOpen={setCurrentGeneratorSession}
                  onRename={(session, name) => setGeneratorSessions((prev) => prev.map((x) => (x.id === session.id ? { ...x, name } : x)))}
                  onDelete={(session) => setGeneratorSessions((prev) => prev.filter((x) => x.id !== session.id))}
                  formatTime={formatChatTime}
                />
              ) : (
                <div className="mx-auto max-w-[680px]">
                   <div className="pb-40">
                     {currentGeneratorSession.messages.length === 0 && !makerStream ? (
                      <div className="py-10 flex flex-col gap-2">
                        <div className="label-mono text-pen">Maker</div>
                        <p className="m-0 font-story text-[19px] leading-relaxed text-fg">Who do you want to make? A line is enough: a job, a mood, a secret. I&apos;ll ask a few questions, and write the card when you say &ldquo;generate&rdquo;.</p>
                      </div>
                      ) : (
                        <div className="flex flex-col gap-6">
                            {currentGeneratorSession.messages.map((message, idx) => {
                               const isLastAssistant = message.role === "assistant" && idx === currentGeneratorSession.messages.length - 1;
                               const isEditing = editingGeneratorMessageIndex === idx;
                               const lastUserIndex = currentGeneratorSession.messages.map(m => m.role).lastIndexOf("user");
                               const isLastUserMessage = message.role === "user" && idx === lastUserIndex;
                               const generatorReply = message.role === "assistant" ? splitGeneratorReply(message.content) : null;

                               return (
                              <div
                                key={idx}
                                className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                              >
                                <div className={`flex flex-col min-w-0 ${message.role === "user" ? "max-w-[85%] items-end" : "w-full"}`}>
                                  {message.role === "assistant" && <div className="label-mono text-pen mb-1">Maker</div>}
                                  <div
                                    className={`w-full ${
                                      message.role === "user"
                                        ? "rounded-2xl px-4 py-3 bg-you-tint border border-you-line text-fg text-[15px]"
                                        : "font-story text-[17px] leading-relaxed text-fg"
                                    }`}
                                  >
                                    {isEditing ? (
                                      <div className="space-y-2">
                                        <textarea
                                          value={editingGeneratorMessageContent}
                                          onChange={(e) => setEditingGeneratorMessageContent(e.target.value)}
                                          className="w-full bg-raised text-fg rounded-lg px-3 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-pen border border-line-strong"
                                          rows={3}
                                          autoFocus
                                        />
                                        <div className="flex gap-2 justify-end">
                                          <button
                                            onClick={handleGeneratorCancelEdit}
                                            className="px-3 py-1 text-sm bg-line-strong text-fg rounded-lg hover:bg-line-strong transition-colors"
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            onClick={() => handleGeneratorSaveEdit(idx, false)}
                                            className="px-3 py-1 text-sm bg-line-strong text-fg rounded-lg hover:bg-fg-muted transition-colors"
                                          >
                                            Save
                                          </button>
                                          {message.role === "user" && (
                                            <button
                                              onClick={() => handleGeneratorRetryFromIndex(idx)}
                                              className="px-3 py-1 text-sm bg-pen text-on-pen rounded-lg hover:bg-pen-soft transition-colors"
                                            >
                                              Save & Retry
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    ) : (
                                      <>
                                        {generatorReply?.hasCard ? (
                                          <>
                                            {generatorReply.text && <FormattedText content={generatorReply.text} />}
                                            <div className={generatorReply.text ? "mt-3" : ""}>
                                              <CharacterCardPreview
                                                data={extractCharacterFieldsFromContent(message.content)}
                                                onSave={() => handleSaveCharacterFromGenerator(message.content)}
                                              />
                                            </div>
                                            {!generatorReply.complete && (
                                              <div role="status" className="mt-2 rounded-xl border border-warn-line bg-warn-tint px-3.5 py-2.5 font-sans text-[14px] text-fg flex flex-wrap items-center gap-x-3 gap-y-2">
                                                <span className="flex-1 min-w-[180px]">This card was cut off before the end. Some fields may be missing.</span>
                                                {isLastAssistant && !isGeneratorLoading && (
                                                  <button onClick={() => void handleFinishCard()} className="btn-pen h-9 px-3.5 text-[13.5px]">Finish the card</button>
                                                )}
                                              </div>
                                            )}
                                          </>
                                        ) : (
                                          <FormattedText content={message.content} />
                                        )}
                                        {isLastAssistant && !isGeneratorLoading && (
                                          <div className="mt-2 flex justify-end">
                                            <button
                                              onClick={handleGeneratorRetry}
                                              className="text-xs text-fg-muted hover:text-fg-soft transition-colors flex items-center gap-1"
                                              title="Regenerate response"
                                            >
                                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                              </svg>
                                              Regenerate
                                            </button>
                                          </div>
                                        )}
                                      </>
                                    )}
                                  </div>
                                   {!isEditing && (
                                     <div className="flex justify-start mt-1">
                                       <div className="flex gap-1">
                                        <button
                                          onClick={() => handleGeneratorStartEdit(idx)}
                                          className="p-1 text-fg-muted hover:text-fg-soft hover:bg-sunken rounded transition-colors"
                                          title="Edit message"
                                        >
                                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                          </svg>
                                        </button>
                                        {isLastUserMessage && idx < currentGeneratorSession.messages.length - 1 && (
                                          <button
                                            onClick={() => handleGeneratorRetryFromIndex(idx)}
                                            className="p-1 text-fg-muted hover:text-pen-soft hover:bg-sunken rounded transition-colors"
                                            title="Retry from this message"
                                          >
                                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                            </svg>
                                          </button>
                                        )}
                                        <button
                                          onClick={() => handleGeneratorDeleteMessage(idx)}
                                          className="p-1 text-fg-muted hover:text-pen hover:bg-sunken rounded transition-colors"
                                          title="Delete message"
                                        >
                                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                          </svg>
                                        </button>
                                      </div>
                                    </div>
                                   )}
                                  </div>
                                </div>
                              );
                            })}
                         {makerStream && (
                           <div className="flex flex-col" aria-live="polite">
                             <div className="label-mono text-pen mb-1">Maker</div>
                             <div className="w-full font-story text-[17px] leading-relaxed text-fg">
                               {cardStart(makerStream) >= 0 ? (
                                 <>
                                   {makerStream.slice(0, cardStart(makerStream)).trim() && (
                                     <FormattedText content={makerStream.slice(0, cardStart(makerStream)).trim()} />
                                   )}
                                   <p className="mt-2 text-sm text-fg-muted animate-pulse">Writing the character card…</p>
                                 </>
                               ) : (
                                 <FormattedText content={makerStream} />
                               )}
                              </div>
                            </div>
                          )}
                        </div>
                       )}
                    </div>
                     <ChatInput
                      value={generatorInput}
                      onChange={setGeneratorInput}
                      onSubmit={async () => {
                        if (!currentGeneratorSession || isGeneratorLoading) return;

                        const messages = currentGeneratorSession.messages;
                        const lastMessage = messages[messages.length - 1];
                        const isEmpty = !generatorInput.trim();

                        if (isEmpty) {
                          if (!lastMessage) return;
                          if (lastMessage.role === "assistant") {
                            await handleGeneratorRetry();
                            return;
                          }
                          if (lastMessage.role === "user") {
                            const lastUserIndex = messages.map(m => m.role).lastIndexOf("user");
                            if (lastUserIndex >= 0) {
                              await handleGeneratorRetryFromIndex(lastUserIndex);
                            }
                            return;
                          }
                        }

                         const userMessage = generatorInput.trim();
                         
                         // Add user message without instruction prefix - instructions are injected as system message on API side only
                         const newMessages = [...currentGeneratorSession.messages, { role: "user" as const, content: userMessage }];
                         // An unnamed idea takes its name from the first thing you wrote.
                         const name = currentGeneratorSession.name?.trim() || currentGeneratorSession.messages.some((m) => m.role === "user")
                           ? currentGeneratorSession.name
                           : userMessage.replace(/\s+/g, " ").slice(0, 40).trim();
                        setCurrentGeneratorSession({ ...currentGeneratorSession, name, messages: newMessages, updatedAt: Date.now() });
                         setGeneratorSessions(prev => prev.map(s => s.id === currentGeneratorSession.id ? { ...s, name, messages: newMessages, updatedAt: Date.now() } : s));
                         setGeneratorInput("");
                         await runMaker({ ...currentGeneratorSession, name, messages: newMessages }, newMessages);
                    }}
                     placeholder="Describe an idea, or answer the Maker"
                     disabled={isGeneratorLoading}
                     isLoading={isGeneratorLoading}
                     onCancel={isGeneratorLoading ? () => {
                       generatorAbortControllerRef.current?.abort();
                       setIsGeneratorLoading(false);
                       setGeneratorStreamingContent("");
                     } : undefined}
                   />
                </div>
              )}
            </div>
          )}

          {/* Chat View */}
          {view === "chat" && currentConversation && (
            <div className="pb-48 xl:pr-[320px] -mx-3 sm:-mx-4 px-3 sm:px-4">
              <div className="mx-auto max-w-[680px] px-1 sm:px-4">
              {selectedCharacter?.scenario?.trim() && (
                <div className="mb-8 border-y border-dashed border-line-strong py-4">
                  <div className="label-mono">Setting</div>
                  <p className="mt-1.5 font-story text-[15px] italic leading-relaxed text-fg-soft whitespace-pre-wrap line-clamp-4">
                    {selectedPersona ? replaceMacros(selectedCharacter.scenario, selectedPersona.name, selectedCharacter.name) : selectedCharacter.scenario}
                  </p>
                </div>
              )}
              {currentConversation.messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center min-h-[360px] text-center">
                  <h2 className="font-story text-3xl font-semibold text-fg mb-2">
                    {selectedCharacter?.name}
                  </h2>
                  <p className="text-fg-muted max-w-md">
                    {selectedCharacter?.description}
                  </p>
                  <p className="mt-6 text-sm text-fg-muted">Write the first line below.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-7">
                  {currentConversation.messages.filter(m => !m.isContinue).length > visibleMessageCount && (
                    <div className="flex justify-center">
                      <button
                        onClick={() => setVisibleMessageCount(prev => prev + 20)}
                        className="px-4 py-2 rounded-full border border-line-strong text-fg-muted hover:text-fg hover:bg-sunken transition-colors text-sm"
                      >
                        Show earlier ({currentConversation.messages.filter(m => !m.isContinue).length - visibleMessageCount} hidden)
                      </button>
                    </div>
                  )}
                  {currentConversation.messages
                    .map((message, idx) => ({ message, originalIndex: idx }))
                    .filter(({ message }) => !message.isContinue)
                    .slice(-visibleMessageCount)
                    .map(({ message, originalIndex }) => {
                    const thinkContent = message.role === "assistant"
                      ? extractThinkContent(message.content)
                      : null;
                    const rawContent = message.role === "assistant"
                      ? removeThinkTags(message.content)
                      : message.content;
                    const displayContent = selectedPersona && selectedCharacter
                      ? replaceMacros(rawContent, selectedPersona.name, selectedCharacter.name)
                      : rawContent;
                    const narration = /^\[Narration:\s*([\s\S]*)\]$/i.exec(displayContent.trim());

                    const isUser = message.role === "user";
                    const isEditing = editingMessageIndex === originalIndex;
                    const isLastMessage = originalIndex === currentConversation.messages.length - 1;
                    const isLastAssistantMessage = message.role === "assistant" && isLastMessage;

                    const alternatives = message.alternatives && message.alternatives.length > 0
                      ? message.alternatives
                      : [message.content];
                    const altIndex = selectedAlternativeIndex || 0;
                    const showAlternatives = isLastAssistantMessage && canSelectAlternatives && alternatives.length > 1;
                    const pickAlternative = (newIndex: number) => {
                      setSelectedAlternativeIndex(newIndex);
                      const updatedMessage: Message = {
                        ...message,
                        content: alternatives[newIndex] ?? message.content,
                        alternatives: alternatives.length > 1 ? alternatives : undefined,
                        selectedAlternativeIndex: alternatives.length > 1 ? newIndex : undefined,
                      };
                      const updatedMessages = [...currentConversation.messages];
                      updatedMessages[originalIndex] = updatedMessage;
                      updateConversationMessages(updatedMessages);
                    };
                    const userNarration = isUser ? narration : null;
                    const iconBtn = "w-10 h-10 flex items-center justify-center rounded-xl text-fg-muted hover:text-fg hover:bg-sunken transition-colors disabled:opacity-40";

                    return (
                      <section
                        key={originalIndex}
                        className="group relative flex flex-col gap-2"
                      >
                        {isEditing ? (
                          <div className="space-y-2">
                            <textarea
                              value={editingMessageContent}
                              onChange={(e) => setEditingMessageContent(e.target.value)}
                              className="w-full bg-raised text-fg font-story text-[17px] leading-relaxed rounded-xl px-4 py-3 resize-y focus:outline-none focus:ring-2 focus:ring-you border border-line-strong"
                              rows={4}
                              autoFocus
                            />
                            <div className="flex gap-2 justify-end">
                              <button onClick={handleCancelEdit} className="btn-quiet">
                                Cancel
                              </button>
                              <button onClick={() => handleSaveEdit(originalIndex, false)} className="btn-quiet">
                                Save
                              </button>
                              {isUser && (
                                <button onClick={() => handleSaveEdit(originalIndex, true)} disabled={isLoading} className="btn-pen h-10 px-4 text-sm">
                                  Save & retry
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <>
                            {thinkContent && (
                              <ThinkingSection
                                content={selectedPersona && selectedCharacter
                                  ? replaceMacros(thinkContent, selectedPersona.name, selectedCharacter.name)
                                  : thinkContent}
                                signature={message.signature}
                                modelName={message.modelName}
                              />
                            )}
                            {userNarration ? (
                              <div className="flex flex-col gap-1 border-l-2 border-line-strong pl-3">
                                <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-muted">Your direction</div>
                                <p className="m-0 font-mono text-[14px] leading-relaxed text-fg-soft whitespace-pre-wrap">{userNarration[1]}</p>
                              </div>
                            ) : (
                              <ScriptText
                                content={displayContent}
                                speaker={isUser ? selectedPersona?.name : selectedCharacter?.name}
                                mainCharacter={selectedCharacter?.name}
                                isUser={isUser}
                                renderMoment={(moment) => renderMoment(moment, true)}
                              />
                            )}

                            {(() => {
                              const tags = extractAllTags(message.content);
                              if (tags.length === 0) return null;
                              return (
                                <div className="mt-2 pt-3 border-t border-line space-y-2">
                                  {tags.map((tag, tagIdx) => (
                                    <div key={tagIdx} className="text-xs">
                                      <div className="inline-block px-2 py-0.5 rounded-md mb-1 border border-line-strong font-mono text-fg-muted">
                                        &lt;{tag.tagName}&gt;
                                      </div>
                                      <div className="text-fg-soft ml-2 whitespace-pre-wrap">{tag.content}</div>
                                    </div>
                                  ))}
                                </div>
                              );
                            })()}

                            {!(showAlternatives || isLastAssistantMessage) ? (
                              <button
                                onClick={() => setShowMessageMenu(originalIndex)}
                                className={`absolute top-0 right-0 ${isUser && !userNarration ? "right-auto left-0" : "-mt-2"} w-9 h-9 flex items-center justify-center rounded-lg text-fg-muted hover:text-fg hover:bg-sunken [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition`}
                                aria-label="More for this line"
                                title="More"
                              >
                                <svg className="w-[18px] h-[18px]" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
                              </button>
                            ) : (
                            <div className="flex flex-wrap items-center -ml-2.5">
                              {showAlternatives && (
                                <>
                                  <button
                                    onClick={() => pickAlternative(Math.max(0, altIndex - 1))}
                                    disabled={altIndex === 0 || isLoading}
                                    className={iconBtn}
                                    aria-label="Previous take"
                                  >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6" /></svg>
                                  </button>
                                  <span className="font-mono text-[11px] text-fg-muted tabular-nums">TAKE {altIndex + 1}/{alternatives.length}</span>
                                  <button
                                    onClick={() => pickAlternative(Math.min(alternatives.length - 1, altIndex + 1))}
                                    disabled={altIndex >= alternatives.length - 1 || isLoading}
                                    className={iconBtn}
                                    aria-label="Next take"
                                  >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m9 6 6 6-6 6" /></svg>
                                  </button>
                                  <button
                                    onClick={() => lockSelectedAlternative()}
                                    disabled={isLoading}
                                    className="h-10 px-2.5 text-sm font-semibold text-pen hover:text-pen-soft transition-colors disabled:opacity-40"
                                    title="Keep this take and drop the others"
                                  >
                                    Keep
                                  </button>
                                </>
                              )}
                              {isLastAssistantMessage && (
                                <button onClick={() => handleRetry()} disabled={isLoading} className={iconBtn} aria-label="New take" title="New take">
                                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth={1.9} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" /></svg>
                                </button>
                              )}
                              <button onClick={() => setShowMessageMenu(originalIndex)} className={iconBtn} aria-label="More for this line" title="More">
                                <svg className="w-[18px] h-[18px]" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
                              </button>
                            </div>
                            )}
                          </>
                        )}
                      </section>
                    );
                  })}
                  {!replyHere && replyError && replyError.conversationId === currentConversation.id && (() => {
                    const why = explainReplyError(replyError.raw);
                    const lastIsUser = currentConversation.messages[currentConversation.messages.length - 1]?.role === "user";
                    return (
                      <div role="alert" className={`flex flex-col gap-1.5 -mt-2 ${lastIsUser ? "items-end text-right" : "items-start"}`}>
                        <span className="flex items-center gap-1.5 text-[13px] font-medium text-pen-soft">
                          <svg className="w-[15px] h-[15px] flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path strokeLinecap="round" d="M12 7.5v5.5M12 16.5h.01" /></svg>
                          No reply · {why.short}
                        </span>
                        <span className="flex gap-1.5">
                          <button onClick={() => handleRetry()} className="h-9 px-3.5 rounded-full bg-pen text-on-pen text-[13.5px] font-semibold hover:bg-pen-soft">Try again</button>
                          <button onClick={() => setShowReplyErrorWhy(true)} className="h-9 px-3 rounded-full border border-line-strong bg-raised text-[13.5px] text-fg hover:bg-sunken">Why?</button>
                        </span>
                      </div>
                    );
                  })()}
                  {replyHere && (() => {
                    const streamText = selectedPersona && selectedCharacter ? replaceMacros(streamingContent, selectedPersona.name, selectedCharacter.name) : streamingContent;
                    return (
                    <section className="flex flex-col gap-2" aria-live="polite">
                      {streamingThinking && (
                        <div className="text-sm italic text-fg-muted whitespace-pre-wrap line-clamp-3 font-story">
                          {selectedPersona && selectedCharacter ? replaceMacros(streamingThinking, selectedPersona.name, selectedCharacter.name) : streamingThinking}
                        </div>
                      )}
                      {streamingContent ? (
                        <ScriptText content={streamText} speaker={selectedCharacter?.name} mainCharacter={selectedCharacter?.name} streaming renderMoment={(moment) => renderMoment(moment, false)} />
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: speakerColor(selectedCharacter?.name ?? "", selectedCharacter?.name) }}>
                            {selectedCharacter?.name}
                          </span>
                          <span className="text-sm italic text-fg-muted font-story">{streamStatus || (streamingThinking ? "is thinking" : "is writing")}</span>
                          <span className="flex gap-1" aria-hidden="true">
                            <span className="w-1.5 h-1.5 bg-fg-muted rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                            <span className="w-1.5 h-1.5 bg-fg-muted rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                            <span className="w-1.5 h-1.5 bg-fg-muted rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                          </span>
                        </div>
                      )}
                    </section>
                    );
                  })()}
                  <div ref={messagesEndRef} />
                </div>
              )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Message actions sheet */}
      {view === "chat" && currentConversation && showMessageMenu !== null && currentConversation.messages[showMessageMenu] && (() => {
        const index = showMessageMenu;
        const message = currentConversation.messages[index];
        const isUser = message.role === "user";
        const isLast = index === currentConversation.messages.length - 1;
        const text = removeThinkTags(message.content);
        const shown = selectedPersona && selectedCharacter ? replaceMacros(text, selectedPersona.name, selectedCharacter.name) : text;
        const direction = isUser ? shown.trim().match(/^\[Narration:\s*([\s\S]*)\]$/i) : null;
        const canExtend = isLast && !isUser;
        const close = () => setShowMessageMenu(null);
        const tile = "h-[72px] rounded-2xl border border-line bg-raised text-fg text-xs font-medium flex flex-col items-center justify-center gap-1.5 hover:bg-sunken transition-colors disabled:opacity-40";
        const row = "w-full min-h-[52px] flex items-center gap-3.5 text-left border-b border-line last:border-b-0 hover:bg-sunken/60 transition-colors";
        return (
          <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center">
            <button className="absolute inset-0 bg-[#18181B]/45" aria-label="Close" onClick={close} />
            <div role="dialog" aria-modal="true" aria-label="This line" className="relative w-full sm:max-w-md bg-page rounded-t-3xl sm:rounded-3xl px-5 pt-3 pb-6 max-h-[85vh] overflow-y-auto">
              <div className="w-10 h-1 rounded-full bg-line-strong mx-auto mb-3 sm:hidden" aria-hidden="true" />
              <div className="label-mono mb-2">This line</div>
              <div className="rounded-2xl border border-line bg-raised px-4 py-3 max-h-40 overflow-hidden">
                <div className="line-clamp-4">
                  {direction ? (
                    <>
                      <div className="label-mono mb-1">Your direction</div>
                      <p className="m-0 font-mono text-[14px] leading-relaxed text-fg-soft whitespace-pre-wrap">{direction[1]}</p>
                    </>
                  ) : (
                    <ScriptText content={shown} speaker={isUser ? selectedPersona?.name : selectedCharacter?.name} mainCharacter={selectedCharacter?.name} isUser={isUser} renderMoment={(moment) => renderMoment(moment, false)} />
                  )}
                </div>
                {message.modelName && <div className="font-mono text-[11px] text-fg-muted mt-2 uppercase">{message.modelName}</div>}
              </div>
              <div className={`grid ${canExtend ? "grid-cols-4" : "grid-cols-2"} gap-2 mt-4`}>
                {canExtend && <button className={tile} disabled={isLoading} onClick={() => { close(); handleRetry(); }}>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" /></svg>New take
                </button>}
                <button className={tile} onClick={() => { close(); handleStartEditMessage(index); }}>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9l-4-4L4 16z" /></svg>Edit
                </button>
                <button className={tile} onClick={() => { navigator.clipboard?.writeText(shown); close(); }}>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg>Copy
                </button>
                {canExtend && <button className={tile} disabled={isLoading} onClick={() => { close(); handleContinue(); }}>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>Keep writing
                </button>}
              </div>
              <div className="mt-3">
                {canExtend && (
                  <button className={row} disabled={isLoading} onClick={() => { close(); setRewriteNote(""); }}>
                    <svg className="w-5 h-5 text-fg-muted" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h10M4 18h7M17 14l3 3-3 3M20 17h-6" /></svg>
                    <span className="flex-1"><span className="block text-[15px] font-medium">Rewrite with a note</span><span className="block text-[12.5px] text-fg-muted">Say what to change; it becomes another take</span></span>
                  </button>
                )}
                {!isLast && (
                  <button className={row} disabled={isLoading} onClick={() => { close(); handleRewind(index); }}>
                    <svg className="w-5 h-5 text-fg-muted" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
                    <span className="flex-1"><span className="block text-[15px] font-medium">Go back to here</span><span className="block text-[12.5px] text-fg-muted">Removes the {lineCountText(currentConversation.messages.length - 1 - index)} after this one</span></span>
                  </button>
                )}
                <button className={row} disabled={isLoading} onClick={() => { close(); handleBranch(index); }}>
                  <svg className="w-5 h-5 text-fg-muted" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="8" r="2" /><path strokeLinecap="round" d="M6 7v10M18 10c0 4-6 3-12 7" /></svg>
                  <span className="flex-1"><span className="block text-[15px] font-medium">Branch from here</span><span className="block text-[12.5px] text-fg-muted">Starts a copy of the story up to this line</span></span>
                </button>
                <button className={`${row} text-pen`} onClick={() => { close(); handleDeleteMessage(index); }}>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
                  <span className="flex-1"><span className="block text-[15px] font-medium">Delete this line</span><span className="block text-[12.5px] text-fg-muted">Removes it from the story</span></span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Add a character to the open scene */}
      {showModelSheet && (
        <ModelSheet
          provider={activeProvider}
          providerName={AVAILABLE_PROVIDERS.find(p => p.id === activeProvider)?.name || "AI"}
          modelId={globalSettings.modelId || getActiveProfile(activeProvider)?.selectedModel || ""}
          modelName={providerModels[activeProvider]?.find(m => m.id === (globalSettings.modelId || getActiveProfile(activeProvider)?.selectedModel))?.name}
          settings={globalSettings}
          setSettings={setGlobalSettings}
          onChangeModel={() => { setShowModelSheet(false); setShowReplyErrorWhy(false); openSettings("connection"); }}
          onMoreSettings={() => { setShowModelSheet(false); openSettings("writing"); }}
          onClose={() => setShowModelSheet(false)}
        />
      )}

      {showReplyErrorWhy && replyError && currentConversation && replyError.conversationId === currentConversation.id && (() => {
        const why = explainReplyError(replyError.raw);
        const lastUser = currentConversation.messages.findLastIndex(m => m.role === "user");
        return (
          <Sheet label="Why there was no reply" onClose={() => setShowReplyErrorWhy(false)}>
            <div className="flex flex-col gap-3">
              <h2 className="m-0 font-story text-[22px] font-medium text-fg">{selectedCharacter ? `${selectedCharacter.name}'s reply didn't come through` : "The reply didn't come through"}</h2>
              <p className="m-0 text-[14px] leading-relaxed text-fg-soft">{why.long}</p>
              <p className="m-0 font-mono text-[11.5px] leading-relaxed text-fg-soft bg-sunken rounded-lg px-2.5 py-2 whitespace-pre-wrap break-words max-h-40 overflow-y-auto">{replyError.raw}</p>
              <div className="flex flex-wrap gap-2">
                {/* The button that helps most comes first: a model the plan lacks won't work on a retry. */}
                {why.fix === "model" && (
                  <button onClick={() => { setShowReplyErrorWhy(false); setShowModelSheet(true); }} className="btn-pen h-11 px-4">Change model</button>
                )}
                <button onClick={() => { setShowReplyErrorWhy(false); handleRetry(); }} className={`${why.fix === "model" ? "btn-quiet" : "btn-pen"} h-11 px-4`}>Try again</button>
                {why.fix === "key" ? (
                  <button onClick={() => { setShowReplyErrorWhy(false); openSettings("connection"); }} className="btn-quiet h-11 px-4">Check my key</button>
                ) : why.fix !== "model" && (
                  <button onClick={() => { setShowReplyErrorWhy(false); setShowModelSheet(true); }} className="btn-quiet h-11 px-4">Change model</button>
                )}
                {lastUser >= 0 && (
                  <button onClick={() => { setShowReplyErrorWhy(false); handleStartEditMessage(lastUser); }} className="btn-quiet h-11 px-4">Edit my line</button>
                )}
              </div>
            </div>
          </Sheet>
        );
      })()}

      {storyVersions && currentConversation && (
        <StoryVersionsSheet
          versions={storyVersions}
          title={currentConversation.title || "This story"}
          onRestore={(c) => void restoreStory(c)}
          onClose={() => setStoryVersions(null)}
        />
      )}

      {damageOffer && (
        <Sheet label="Saved data couldn't be read" onClose={closeDamageOffer}>
          <div className="flex flex-col gap-4">
            <h2 className="m-0 font-story text-[22px] font-medium text-fg">Some saved data couldn&apos;t be read</h2>
            <p className="m-0 text-[14px] leading-relaxed text-fg-soft">
              Damaged: {damagedNames().map(k => DAMAGED_NAMES[k] ?? k).join(", ")}. A restore point from {pointTime(damageOffer.at)} has a good copy.
            </p>
            <p className="m-0 text-[14px] leading-relaxed text-fg-soft">Restoring brings back your settings, characters and keys from then. Stories are not changed. The page reloads.</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={closeDamageOffer} className="btn-quiet h-12">Keep as is</button>
              <button
                onClick={async () => { await restoreSettingsPoint(damageOffer.id); closeDamageOffer(); window.location.reload(); }}
                className="btn-pen h-12"
              >
                Restore
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {view === "chat" && currentConversation && selectedCharacter && addingToCast && (
        <Sheet label="Add a character" onClose={() => setAddingToCast(false)}>
          <div className="label-mono mb-1">Add to this scene</div>
          <p className="m-0 mb-3 text-[13px] text-fg-muted">They join from the next reply on. Earlier lines stay as they are.</p>
          <div className="flex flex-col">
            {characters
              .filter((c) => c.id !== selectedCharacter.id && !(currentConversation.castIds ?? []).includes(c.id))
              .map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    patchCurrentConversation({ castIds: [...(currentConversation.castIds ?? []), c.id] });
                    setAddingToCast(false);
                  }}
                  className="w-full min-h-[56px] flex items-center gap-3 text-left border-b border-line last:border-b-0 hover:bg-sunken/60 transition-colors"
                >
                  <Avatar name={c.name} src={c.avatar} size={38} />
                  <span className="flex-1 min-w-0">
                    <span className="block font-story text-[16px] text-fg truncate">{c.name}</span>
                    <span className="block text-[12.5px] text-fg-muted truncate">{replaceMacros(c.description, selectedPersona?.name ?? "you", c.name)}</span>
                  </span>
                </button>
              ))}
          </div>
        </Sheet>
      )}

      {/* Rewrite with a note */}
      {view === "chat" && currentConversation && momentDraw?.conversationId === currentConversation.id && (
        <PortraitStudio
          key={momentDraw.jobId}
          characterId={momentDraw.jobId}
          name={momentDraw.name}
          description={momentDraw.description}
          tools={portraitTools}
          onUse={(image) => {
            const { conversationId, tagName, looks } = momentDraw;
            saveScenePortrait(conversationId, tagName, looks, image).catch((e) =>
              setError(e instanceof Error ? e.message : String(e), { title: "Couldn't save the portrait" })
            );
          }}
          onClose={() => setMomentDraw(null)}
        />
      )}

      {view === "chat" && currentConversation && rewriteNote !== null && (
        <Sheet label="Rewrite with a note" onClose={() => setRewriteNote(null)}>
          <div className="label-mono mb-2">Rewrite with a note</div>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const note = rewriteNote.trim();
              if (!note) return;
              setRewriteNote(null);
              void handleRetry(true, note);
            }}
          >
            <p className="m-0 text-sm text-fg-soft">What should be different? The new version is added as another take, so the old one stays.</p>
            <textarea
              value={rewriteNote}
              onChange={(e) => setRewriteNote(e.target.value)}
              placeholder="e.g. make her angrier, and keep it short"
              rows={3}
              autoFocus
              className="w-full bg-raised text-fg text-[16px] leading-relaxed rounded-xl px-4 py-3 resize-y focus:outline-none focus:ring-2 focus:ring-pen border border-line-strong"
            />
            <div className="flex gap-2 justify-end">
              <button type="button" className="btn-quiet" onClick={() => setRewriteNote(null)}>Cancel</button>
              <button type="submit" className="btn-pen h-10 px-4 text-sm" disabled={!rewriteNote.trim() || isLoading}>Rewrite</button>
            </div>
          </form>
        </Sheet>
      )}

      {/* Scroll to bottom button */}
      {view === "chat" && currentConversation && showScrollToBottom && (
        <button
          onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })}
          className="fixed bottom-40 sm:bottom-44 left-1/2 xl:left-[calc(50%-160px)] -translate-x-1/2 z-[60] flex items-center gap-2 px-4 py-2 bg-sunken border border-line-strong text-fg rounded-full shadow-lg hover:bg-line-strong transition-all"
          title="Scroll to bottom"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
          </svg>
          <span className="text-sm">Scroll to bottom</span>
        </button>
      )}


      {view === "chat" && currentConversation && selectedCharacter && (() => {
        const modelId = globalSettings.modelId || getActiveProfile(activeProvider)?.selectedModel || "";
        const providerName = AVAILABLE_PROVIDERS.find(p => p.id === activeProvider)?.name || "AI";
        const card = "rounded-2xl border border-line bg-raised";
        const row = "w-full min-h-[52px] flex items-center gap-3.5 px-1 text-left border-b border-line last:border-b-0 hover:bg-sunken/60 transition-colors";
        const chev = <svg className="w-4 h-4 text-fg-muted" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m9 6 6 6-6 6" /></svg>;
        const scenario = selectedCharacter.scenario?.trim()
          ? (selectedPersona ? replaceMacros(selectedCharacter.scenario, selectedPersona.name, selectedCharacter.name) : selectedCharacter.scenario)
          : "";
        const panelBody = (
          <div className="flex flex-col gap-5 h-full overflow-y-auto px-5 pb-6">
            {scenario && (
              <section>
                <div className="label-mono mb-2">Setting</div>
                <p className={`${card} m-0 px-4 py-3 font-story text-[15px] leading-relaxed text-fg-soft whitespace-pre-wrap line-clamp-5`}>{scenario}</p>
              </section>
            )}
            <section className="flex flex-col gap-2">
              <div className="label-mono">Cast</div>
              {[selectedCharacter, ...sceneOthers(currentConversation)].map((member, i) => (
                <div key={member.id} className={`${card} flex items-center`}>
                  <button
                    onClick={() => { setShowScenePanel(false); openCharacterEditor(member); }}
                    className="flex-1 min-w-0 p-3 flex items-center gap-3 text-left rounded-2xl hover:bg-sunken/60 transition-colors"
                  >
                    {member.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={member.avatar} alt="" className="w-11 h-11 rounded-full object-cover flex-shrink-0" />
                    ) : (
                      <span className="w-11 h-11 rounded-full flex-shrink-0 flex items-center justify-center font-story text-lg text-white" style={{ background: speakerSolid(member.name, selectedCharacter.name) }}>
                        {member.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="flex-1 min-w-0">
                      <span className="block font-story text-[17px] text-fg truncate">{member.name}</span>
                      <span className="block text-[12.5px] text-fg-muted truncate">{replaceMacros(member.description, selectedPersona?.name ?? "you", member.name)}</span>
                    </span>
                    {i === 0 && chev}
                  </button>
                  {i > 0 && (
                    <button
                      onClick={() => {
                        const castIds = (currentConversation.castIds ?? []).filter((id) => id !== member.id);
                        patchCurrentConversation({
                          castIds: castIds.length ? castIds : undefined,
                          ...(currentConversation.nextSpeakerId === member.id ? { nextSpeakerId: undefined } : {}),
                        });
                      }}
                      className="h-11 px-3 mr-1 rounded-xl text-[13px] font-medium text-fg-soft hover:text-pen hover:bg-sunken flex-shrink-0"
                      aria-label={`Remove ${member.name} from this scene`}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              {characters.some((c) => c.id !== selectedCharacter.id && !(currentConversation.castIds ?? []).includes(c.id)) && (
                <button onClick={() => setAddingToCast(true)} className="rounded-2xl border border-dashed border-line-strong py-3 text-[14px] font-medium text-fg-soft hover:bg-sunken/60 transition-colors">
                  + Add a character
                </button>
              )}
              {[selectedCharacter, ...sceneOthers(currentConversation)].map((member) => {
                const fresh = characters.find((c) => c.id === member.id) ?? member;
                const hasParts = partGroups(fresh).length > 0;
                return (
                  <div key={`parts-${member.id}`} className={`${card} p-3.5 flex flex-col gap-3`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-story text-[16px] text-fg">{member.name.split(" ")[0]}&apos;s parts</span>
                      {hasParts && <span className="text-[12px] text-fg-muted">From the next reply</span>}
                    </div>
                    {hasParts ? (
                      <PartPicks character={fresh} picks={picksFor(fresh, currentConversation.partPicks)} onChange={(picks) => setStoryPicks(fresh, picks)} />
                    ) : (
                      <p className="m-0 -mt-1 text-[13px] text-fg-muted">Switchable facts, like married or widowed, that you turn on per story.</p>
                    )}
                    <div className="flex gap-2">
                      <button
                        onClick={() => (globalSettings.modelId ? setPartWriterFor(fresh) : (setShowScenePanel(false), openCharacterEditor(fresh, {}, false, "parts")))}
                        className="btn-quiet h-10 flex-1"
                      >
                        + Add a part
                      </button>
                      <button onClick={() => { setShowScenePanel(false); openCharacterEditor(fresh, {}, false, "parts"); }} className="btn-quiet h-10 flex-1">
                        Edit parts
                      </button>
                    </div>
                  </div>
                );
              })}
              {selectedPersona && (
                <div className={`${card} p-3 flex items-center gap-3`}>
                  <span className="w-11 h-11 rounded-full flex-shrink-0 flex items-center justify-center font-story text-lg text-on-you bg-you">
                    {selectedPersona.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-2"><span className="font-story text-[17px] text-fg truncate">{selectedPersona.name}</span><span className="font-mono text-[10px] font-semibold text-you bg-you-tint px-1.5 py-0.5 rounded">YOU</span></span>
                    <span className="block text-[12.5px] text-fg-muted truncate">{selectedPersona.description}</span>
                  </span>
                </div>
              )}
            </section>
            <section>
              <div className="label-mono mb-2">Story so far</div>
              <div className={`${card} px-4 py-3 bg-note`}>
                {currentConversation.summaryMemory?.trim() ? (
                  <p className="m-0 font-story text-[15px] leading-relaxed text-fg-soft whitespace-pre-wrap line-clamp-[8]">{currentConversation.summaryMemory}</p>
                ) : (
                  <p className="m-0 text-[13px] leading-relaxed text-fg-muted">No summary yet. Long stories get one so the model remembers early scenes.</p>
                )}
              </div>
            </section>
            <section className="flex flex-col">
              <div className="label-mono mb-1">This story</div>
              <button className={row} onClick={() => openSettings("styles")}>
                <span className="flex-1"><span className="block text-[15px] font-medium text-fg">Story style</span><span className="block text-[12.5px] text-fg-muted">How replies are written</span></span>{chev}
              </button>
              <button className={row} onClick={() => openSettings("memory")}>
                <span className="flex-1"><span className="block text-[15px] font-medium text-fg">Memory</span><span className="block text-[12.5px] text-fg-muted">Summaries of earlier scenes</span></span>{chev}
              </button>
              <button className={row} onClick={() => void openStoryVersions(currentConversation.id)}>
                <span className="flex-1"><span className="block text-[15px] font-medium text-fg">Earlier versions</span><span className="block text-[12.5px] text-fg-muted">Go back to how this story was</span></span>{chev}
              </button>
              <button className={row} onClick={() => openSettings("tools")}>
                <span className="flex-1"><span className="block text-[15px] font-medium text-fg">Tools</span><span className="block text-[12.5px] text-fg-muted">Tags, logs, last request</span></span>{chev}
              </button>
              <button className={row} onClick={() => { setShowScenePanel(false); setShowModelSheet(true); }}>
                <span className="flex-1 min-w-0"><span className="block text-[15px] font-medium text-fg">Model</span><span className="block font-mono text-[11px] text-fg-muted truncate" title={modelId}>{providerName}{modelId ? ` · ${modelId.split("/").pop()}` : ""} · ~{contextTokens.toLocaleString()} tokens</span></span>{chev}
              </button>
            </section>
          </div>
        );
        return (
          <>
            <aside className="hidden xl:flex flex-col fixed top-[137px] right-0 bottom-0 w-[320px] pt-6 border-l border-line bg-page z-40">
              <h2 className="m-0 px-5 pb-3 font-story text-[22px] font-medium text-fg">Scene</h2>
              {panelBody}
            </aside>
            {showScenePanel && (
              <div className="xl:hidden fixed inset-0 z-[70]">
                <button className="absolute inset-0 bg-[#18181B]/45" aria-label="Close scene panel" onClick={() => setShowScenePanel(false)} />
                <aside className="absolute top-0 right-0 bottom-0 w-[min(360px,92vw)] bg-page border-l border-line flex flex-col pt-4">
                  <div className="flex items-center justify-between pl-5 pr-3 pb-2">
                    <h2 className="m-0 font-story text-[22px] font-medium text-fg">Scene</h2>
                    <button
                      onClick={() => setShowScenePanel(false)}
                      className="w-11 h-11 flex items-center justify-center rounded-xl text-fg-muted hover:text-fg hover:bg-sunken"
                      aria-label="Close"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                  </div>
                  {panelBody}
                </aside>
              </div>
            )}
          </>
        );
      })()}

      {view === "chat" && currentConversation && (
        <div className="fixed bottom-0 left-0 right-0 xl:right-[320px] border-t border-line bg-raised z-50">
          <div className="max-w-[680px] mx-auto px-3 sm:px-4 pt-2.5 pb-3 sm:pb-4">
            <form onSubmit={handleSubmit} className="flex flex-col gap-2">
              {selectedCharacter && sceneOthers(currentConversation).length > 0 && (
                <div role="radiogroup" aria-label="Who replies next" className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
                  <span className="label-mono mr-0.5 flex-shrink-0">Next</span>
                  {[{ id: undefined as string | undefined, name: "Anyone" }, ...[selectedCharacter, ...sceneOthers(currentConversation)].map((c) => ({ id: c.id as string | undefined, name: c.name }))].map((option) => {
                    const on = (currentConversation.nextSpeakerId ?? undefined) === option.id;
                    return (
                      <button
                        key={option.id ?? "anyone"}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => patchCurrentConversation({ nextSpeakerId: option.id })}
                        className={`h-8 px-3 rounded-full text-[13px] font-medium flex-shrink-0 transition-colors ${on ? "bg-fg text-page" : "border border-line-strong bg-raised text-fg-soft hover:bg-sunken"}`}
                      >
                        {option.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex items-center gap-2">
                <div className="relative flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowPersonaMenu((v) => !v)}
                    aria-expanded={showPersonaMenu}
                    aria-haspopup="menu"
                    className="h-9 px-2.5 rounded-xl border border-you-line bg-you-tint text-you font-mono text-xs font-semibold uppercase tracking-[0.1em] flex items-center gap-1 max-w-[120px]"
                    title="Change who you play"
                  >
                    <span className="truncate">{selectedPersona?.name}</span>
                    <svg className="w-3 h-3 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" d="m6 9 6 6 6-6" /></svg>
                  </button>
                  {showPersonaMenu && (
                    <>
                      <button type="button" className="fixed inset-0 z-10 cursor-default" aria-label="Close" onClick={() => setShowPersonaMenu(false)} />
                      <div role="menu" className="absolute bottom-full left-0 mb-2 z-20 w-56 max-h-64 overflow-y-auto rounded-xl border border-line-strong bg-raised shadow-xl py-1">
                        <div className="px-3 py-1.5 label-mono">Play as</div>
                        {personas.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={p.id === selectedPersona?.id}
                            onClick={() => switchPersona(p)}
                            className={`w-full px-3 py-2.5 text-left text-sm flex items-center justify-between gap-2 hover:bg-sunken ${p.id === selectedPersona?.id ? "text-you font-semibold" : "text-fg"}`}
                          >
                            <span className="truncate">{p.name}</span>
                            {p.id === selectedPersona?.id && <span aria-hidden="true">✓</span>}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
                <div role="radiogroup" aria-label="Line type" className="flex-1 grid grid-cols-4 gap-0.5 bg-sunken rounded-xl p-[3px]">
                  {INPUT_MODES.map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      role="radio"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => startInputPart(mode.id)}
                      aria-checked={inputMode === mode.id}
                      title={mode.hint}
                      className={`h-[30px] rounded-[9px] text-[13px] font-semibold transition-colors ${
                        inputMode === mode.id ? "bg-raised text-fg shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-fg-muted hover:text-fg"
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    isLoading && !replyHere
                      ? "Another story's reply is being written. Send when it's done."
                      : inputMode === "do"
                      ? `What does ${selectedPersona?.name ?? "your character"} do?`
                      : inputMode === "narrate"
                      ? "Describe the scene or what happens next…"
                      : inputMode === "say"
                      ? `What does ${selectedPersona?.name ?? "your character"} say?`
                      : "Write freely, or tap Say / Do / Narrate…"
                  }
                  rows={1}
                  aria-label="Your message"
                  className={`flex-1 bg-page text-fg placeholder-fg-muted border border-line-strong rounded-2xl px-3.5 py-3 resize-none focus:outline-none focus:border-fg-muted focus-visible:outline-none ${
                    inputMode === "narrate" ? "font-mono text-[14px]" : inputMode === "do" ? "font-story italic text-[16px]" : "font-story text-[17px]"
                  }`}
                  style={{ minHeight: "48px", maxHeight: "140px" }}
                  disabled={replyHere}
                />
                <div className="flex-shrink-0 flex flex-col gap-1.5">
                {!replyHere && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void assistInput()}
                    disabled={isLoading && !assist.busy}
                    className="flex-shrink-0 w-12 h-10 flex items-center justify-center rounded-2xl border border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-sunken transition-colors disabled:opacity-50"
                    title={assist.busy ? "Stop" : input.trim() ? "Improve my line" : "Write my line for me"}
                    aria-label={assist.busy ? "Stop writing" : input.trim() ? "Improve my line" : "Write my line for me"}
                  >
                    {assist.busy ? (
                      <span className="w-5 h-5 rounded-full border-2 border-line-strong border-t-pen animate-spin" aria-hidden="true" />
                    ) : (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L18.5 9.5l-4-4L4 16zM13.5 6.5l4 4M19 2.5v3M17.5 4h3" />
                      </svg>
                    )}
                  </button>
                )}
                {replyHere ? (
                  <button
                    key="stop"
                    type="button"
                    onClick={(e) => {
                      // React swaps this button for the Send button during the
                      // click; without this the click would also send.
                      e.preventDefault();
                      abortControllerRef.current?.abort();
                      setIsLoading(false);
                      setIsSending(false);
                      setStreamingContent("");
                      setStreamingThinking("");
                    }}
                    className="flex-shrink-0 w-12 h-12 flex items-center justify-center rounded-2xl border border-line-strong bg-raised text-fg hover:text-pen hover:bg-sunken transition-colors"
                    title="Stop"
                    aria-label="Stop"
                  >
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
                  </button>
                ) : (
                  <button
                    key="send"
                    type="submit"
                    disabled={isLoading}
                    className="flex-shrink-0 w-12 h-12 flex items-center justify-center bg-pen text-on-pen rounded-2xl hover:bg-pen-soft transition-colors disabled:opacity-50"
                    title={isLoading ? "Wait for the other story's reply" : input.trim() ? "Send" : "Empty: new reply or resend last"}
                    aria-label="Send"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5M5 12l7-7 7 7" />
                    </svg>
                  </button>
                )}
                </div>
              </div>
            </form>
            <div className="flex items-center justify-between gap-3 mt-2 text-xs text-fg-muted">
              {assist.busy ? (
                <span className="truncate">{assist.before === null && input.trim() ? "Improving your line…" : "Writing your line…"}</span>
              ) : assist.before !== null ? (
                <span className="truncate">
                  {assist.before.trim() ? "Improved. Edit or send." : "Written for you. Edit or send."}{" "}
                  <button type="button" onClick={() => { setInput(assist.before ?? ""); setAssist({ busy: false, before: null }); }} className="font-semibold text-fg underline underline-offset-2">Undo</button>
                </span>
              ) : (
                <span className="truncate">{INPUT_MODES.find((m) => m.id === inputMode)?.hint}</span>
              )}
              {!isLoading && currentConversation.messages[currentConversation.messages.length - 1]?.role === "assistant" && (
                <button type="button" onClick={() => handleContinue()} className="flex-shrink-0 font-semibold text-pen hover:text-pen-soft">
                  Keep writing this reply
                </button>
              )}
            </div>
          </div>
        </div>
      )}




   
     <Toasts toasts={toasts} onDismiss={removeToast} raised={view === "chat" || (view === "generator" && !!currentGeneratorSession)} />

     {/* In a chat or the Maker, it sits above the message box. */}
     <ActivityToast isLookingAt={isLookingAt} raised={view === "chat" || (view === "generator" && !!currentGeneratorSession)} />
     </div>
    </ActivityNav.Provider>
   );
}
