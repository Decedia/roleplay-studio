// Core types for the chat application

// User persona (who the user is roleplaying as)
export interface Persona {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  /** Character this persona was made for; their relationship goes into scenes with them. */
  characterId?: string;
  /** How the persona and that character know each other. */
  relationship?: string;
  /** Picture: uploaded or drawn, 512 px WebP data URL. */
  avatar?: string;
}

// AI character (who the AI roleplays as)
export interface Character {
  id: string;
  name: string;
  description: string;
  firstMessage: string;
  // SillyTavern extended fields
  mesExample?: string;
  scenario?: string;
  creatorNotes?: string;
  tags?: string[];
  avatar?: string; // URL or base64
  // Instruction fields (SillyTavern style)
  systemPrompt?: string; // Main system prompt override
  postHistoryInstructions?: string; // Instructions after chat history
  characterBook?: CharacterBook; // Lorebook for dynamic context
  // Alternate greetings
  alternateGreetings?: string[];
  /** Switchable parts the player turns on per story (Married / Widow, a secret). */
  parts?: CharacterPart[];
  createdAt: number;
}

/** Extra card text sent when it's on. Parts sharing a group are pick-one. */
export interface CharacterPart {
  id: string;
  name: string;
  text: string;
  /** Pick-one group name; unset means a plain on/off part. */
  group?: string;
  /** On when a story starts. */
  on?: boolean;
}

// Character Book (Lorebook) - dynamic context based on keywords
export interface CharacterBook {
  entries: CharacterBookEntry[];
  scanDepth?: number; // How many messages to scan for keywords
  tokenBudget?: number; // Max tokens for lorebook content
  recursiveScanning?: boolean; // Scan triggered entries for more keywords
}

export interface CharacterBookEntry {
  id: number;
  keys: string[]; // Keywords that trigger this entry
  secondaryKeys?: string[]; // Additional keywords (optional)
  content: string; // The content to insert
  extensions?: Record<string, unknown>;
  enabled: boolean;
  insertionOrder: number; // Order of insertion (lower = earlier)
  caseSensitive?: boolean;
  name?: string; // Entry name for organization
  priority?: number; // Higher priority = more important
  position?: "before_char" | "after_char" | "before_example" | "after_example";
  // Exclusion/inclusion
  excludeRecursion?: boolean;
  preventRecursion?: boolean;
  // Selective logic
  selectiveLogic?: number; // 0 = AND, 1 = NOT, 2 = NOT OR
  group?: string;
  groupOverride?: boolean;
  // Metadata
  comment?: string;
  constant?: boolean; // Always include
  depth?: number; // How far back to insert
  selectivity?: number;
}

// SillyTavern Character Card V2 format
export interface SillyTavernCharacterCard {
  // V1 fields
  name: string;
  description: string;
  first_mes: string;
  mes_example?: string;
  scenario?: string;
  creator_notes?: string;
  tags?: string[];
  avatar?: string;
  // V2 instruction fields
  system_prompt?: string;
  post_history_instructions?: string;
  character_book?: CharacterBook;
  alternate_greetings?: string[];
  // V2 fields
  spec?: string;
  spec_version?: string;
  data?: {
    name: string;
    description: string;
    first_mes: string;
    mes_example?: string;
    scenario?: string;
    creator_notes?: string;
    tags?: string[];
    avatar?: string;
    system_prompt?: string;
    post_history_instructions?: string;
    character_book?: CharacterBook;
    alternate_greetings?: string[];
    extensions?: Record<string, unknown>;
  };
}

// Chat message
export interface Message {
  id?: string; // Optional ID for tracking
  role: "system" | "user" | "assistant";
  content: string;
  isContinue?: boolean; // Flag for continue instruction messages (hidden in UI)
  signature?: string; // Model signature (e.g., "Gemini Flash")
  modelName?: string; // Full model name for display
  timestamp?: number; // Message timestamp
  alternatives?: string[]; // Alternative AI responses for selection
  selectedAlternativeIndex?: number; // Currently selected alternative index
}

// Conversation between a persona and character
export interface Conversation {
  id: string;
  personaId: string;
  characterId: string;
  /** Name the player gave the story; the character's name is shown when empty. */
  title?: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
  // Summarization fields
  summaryMemory?: string; // Compressed past context from summarization
  lastSummarizedIndex?: number; // Index of last message included in summary
  /** Other characters in a group scene, besides characterId (who opened it). */
  castIds?: string[];
  /** Group scenes: the character who replies next; unset lets the model choose. */
  nextSpeakerId?: string;
  /** The story this one was branched from, by "Branch from here". */
  branchOf?: { id: string; title: string };
  /** Card parts this story uses, by character id; a character not listed uses its defaults. */
  partPicks?: Record<string, string[]>;
}

// Generator conversation (standalone session for character generation)
export interface GeneratorConversation {
  id: string;
  name?: string;
  messages: Array<{role: "user" | "assistant", content: string, isContinue?: boolean}>;
  createdAt: number;
  updatedAt: number;
}

// LLM Provider types
export type LLMProviderType = "google-ai-studio" | "google-vertex" | "nvidia-nim" | "groq" | "open-router" | "kobold-horde" | "ollama" | "cohere" | "custom-openai" | "stepfun" | "zai" | "cloudflare";

export interface LLMProvider {
  id: LLMProviderType;
  name: string;
  description: string;
  requiresApiKey: boolean;
  requiresProjectId?: boolean; // For Vertex AI
  requiresServiceAccount?: boolean; // For Vertex AI
  models: LLMModel[];
}

export interface LLMModel {
  id: string;
  name: string;
  provider: LLMProviderType;
  contextWindow?: number;
  maxTokens?: number;
  supportsThinking?: boolean;
}

/** Z.AI keys work only on the site they were made on: z.ai (international) or bigmodel.cn (China). */
export type ZaiRegion = "intl" | "cn";

// Vertex AI mode type
export type VertexMode = "express" | "full";

// Vertex AI locations
export type VertexLocation = "global" | "us-central1" | "us-east1" | "us-west1" | "europe-west1" | "europe-west4" | "asia-east1" | "asia-northeast1" | "asia-southeast1";

// Provider profile for storing multiple API keys
// Each profile represents a different API key/project combination
export interface ProviderProfile {
    id: string;
    name: string; // Profile name (project name or date/time)
    apiKey?: string;
    projectId?: string; // For Vertex AI
    serviceAccountJson?: string; // For Vertex AI
    vertexMode?: VertexMode; // For Vertex AI
    vertexLocation?: VertexLocation; // For Vertex AI
    accessToken?: string; // For Vertex AI
    selectedModel?: string;
    baseUrl?: string; // For Ollama and other custom endpoints
    accountId?: string; // For Cloudflare Workers AI
    zaiRegion?: ZaiRegion; // For Z.AI: which of its two sites the key is from
    lastUsedPreset?: string; // For remembering the last used preset
    createdAt: number;
}

// Provider configurations (stored in localStorage)
export interface ProviderConfig {
  type: LLMProviderType;
  // Legacy properties for backward compatibility
  apiKey?: string;
  projectId?: string; // For Vertex AI
  serviceAccountJson?: string; // For Vertex AI
  vertexMode?: VertexMode; // For Vertex AI: express (API key only) or full (project ID + service account)
  vertexLocation?: VertexLocation; // For Vertex AI: server location
  selectedModel?: string;
  /** Vertex only: an AI Studio key used to fetch the current Gemini model list. Never saved. */
  aiStudioApiKey?: string;
  // New profile-based storage
  profiles: ProviderProfile[];
  activeProfileId: string | null;
  isEnabled: boolean;
}

// Thinking level for Gemini models
export type ThinkingLevel = "LOW" | "MEDIUM" | "HIGH";
export type ThinkingBudget = "NONE" | "LOW" | "MEDIUM" | "HIGH";


// Global settings

// Instruction role type - who the instruction appears to be from
export type InstructionRole = "system" | "user" | "assistant";

// Instruction position type - where in the message flow it goes
export type InstructionPosition = "before_context" | "after_context" | "inline_with_message";

// Individual instruction entry (SillyTavern-style)
export interface Instruction {
  id: string;
  name: string; // User-friendly name for tracking
  content: string; // The instruction text
  role: InstructionRole; // Who this instruction appears to be from
  position: InstructionPosition; // Before or after context, or inline with message
  enabled: boolean; // Whether this instruction is active
  order: number; // For sorting within position
  inlineIndex?: number; // Index for inline_with_message position (0 = after last user message, 1 = before that, etc.)
}

// Instruction preset for saving/loading instruction lists
export interface InstructionPreset {
  id: string;
  name: string;
  instructions: Instruction[];
  createdAt: number;
  updatedAt: number;
}

// Global instructions (SillyTavern-style)

// Model cost structure

// Missing types for Chat component

export interface FetchedModel {
   id: string;
   provider: string;
   name: string;
   context?: number;
   max_tokens?: number;
   supportsThinking?: boolean;
   workerCount?: number;
   performance?: number;
   /** Free to use, for services whose free models don't say "free" in their ID. */
   free?: boolean;
 }

// Provider chat response interface
export interface ChatResponse {
  content?: string;
  thinking?: string;
  error?: string;
}

// Streaming callback type for provider responses
/** status: a short wait message shown instead of "writing", e.g. a queue position. */
export type StreamCallback = (chunk: { content?: string; thinking?: string; status?: string; done?: boolean; error?: string }) => void;

// Provider connection test result interface
export interface TestConnectionResult {
  success: boolean;
  message: string;
}

// App settings (one source for Chat and SettingsModal)
export type SummarizationTrigger = "manual" | "auto-length" | "periodic";
export type SummarizationQuality = "fast" | "balanced" | "detailed";

export interface SummarizationSettings {
  enabled: boolean;
  trigger: SummarizationTrigger;
  quality: SummarizationQuality;
  overrideModel: string;
  temperature: number;
  messageThreshold: number;
  tokenThreshold: number;
  periodicInterval: number;
  recentMessagesCount: number;
  provider?: string;
  modelId?: string;
  instructions?: string;
  summaryLength?: number; // Max tokens for summary output
}

export interface GlobalSettings {
  temperature: number;
  maxTokens: number;
  maxContextTokens: number;
  topP: number;
  topK: number;
  modelId: string;
  enableThinking: boolean;
  thinkingLevel: "LOW" | "MEDIUM" | "HIGH"; // Thinking level for Gemini models
  thinkingBudget: "NONE" | "LOW" | "MEDIUM" | "HIGH"; // Thinking budget for Gemini 2.5 models
  useCustomSize: boolean; // Enable custom context/output sizes
  /** Reply cap when sizes are automatic (default medium). */
  replyLength?: "short" | "medium" | "long";
  /** Memory window in tokens when sizes are automatic; empty means the model's whole window. */
  memoryWindow?: number;
  enableStreaming: boolean; // Enable/disable streaming for all AI responses
  dingWhenUnfocused: boolean; // Play notification sound when AI finishes and window is unfocused
  summarization: SummarizationSettings; // Summarization configuration
}

export interface GlobalInstructions {
  // Parts of the active story style; what every chat request sends
  instructions: Instruction[];
  /** Story style (instruction preset) whose parts are in `instructions`; null when none is picked. */
  activeStyleId?: string | null;
  /** The app's own instructions the user changed, by key (see lib/instructions.ts). */
  overrides?: Record<string, string>;
}

export interface AutoExportSettings {
  enabled: boolean;
  intervalMinutes: number;
  /** Backups leave API keys out unless the user turns this on. */
  includeKeys?: boolean;
  /** When the last backup file was saved, by hand or automatically. */
  lastExportedAt?: number;
}

export interface ConnectionStatus {
  status: "disconnected" | "connected" | "testing" | "error";
  message?: string;
  lastTested?: number;
}

export interface ModelCost {
  currency?: string;
  tokens?: number;
  input?: number;
  output?: number;
}

export interface Model {
  id: string;
  provider?: string;
  name?: string;
  aliases?: string[];
  context?: number;
  max_tokens?: number;
  cost?: ModelCost;
}
