// LLM Provider implementations

import { fetchHordeWorkers, hordeModelsFromWorkers, runHordeJob } from "./horde";
import {
  LLMProviderType,
  LLMProvider,
  LLMModel,
  ProviderConfig,
  Message,
  VertexMode,
  VertexLocation,
  ThinkingLevel,
  ThinkingBudget,
  FetchedModel,
  ChatResponse,
  StreamCallback,
  TestConnectionResult,
} from "./types";

import { extractErrorMessage } from "./errorUtils";
import { readJson, type ChatOptions } from "./providers/request";
import { googleAIStudio, googleVertex } from "./providers/gemini";
import { cloudflare, cohere, customOpenAI, groq, nvidiaNim, ollama, ollamaFetch, openRouter, stepFun, zai } from "./providers/openai-compatible";


// Re-export types for convenience
export type { LLMProviderType, ProviderConfig, Message, LLMModel, LLMProvider, VertexMode, VertexLocation, ThinkingLevel, ThinkingBudget, FetchedModel, ChatResponse, StreamCallback, TestConnectionResult };

// Default models for providers
export const DEFAULT_KOBOLD_HORDE_MODEL = "koboldcpp/L3-8B-Stheno-v3.2";
/** AI Horde accepts this key for anonymous use (lowest queue priority). */
export const HORDE_ANONYMOUS_KEY = "0000000000";

// Available providers configuration
export const AVAILABLE_PROVIDERS: LLMProvider[] = [
  {
    id: "google-ai-studio",
    name: "Google AI Studio",
    description: "Google's Gemini models via AI Studio API",
    requiresApiKey: true,
    models: [
      {
        id: "gemini-2.0-flash",
        name: "Gemini 2.0 Flash",
        provider: "google-ai-studio",
        contextWindow: 1048576,
        maxTokens: 8192,
        supportsThinking: true,
      },
      {
        id: "gemini-2.0-flash-lite",
        name: "Gemini 2.0 Flash Lite",
        provider: "google-ai-studio",
        contextWindow: 1048576,
        maxTokens: 8192,
        supportsThinking: false,
      },
      {
        id: "gemini-1.5-pro",
        name: "Gemini 1.5 Pro",
        provider: "google-ai-studio",
        contextWindow: 2097152,
        maxTokens: 8192,
        supportsThinking: false,
      },
      {
        id: "gemini-1.5-flash",
        name: "Gemini 1.5 Flash",
        provider: "google-ai-studio",
        contextWindow: 1048576,
        maxTokens: 8192,
        supportsThinking: false,
      },
    ],
  },
  {
    id: "google-vertex",
    name: "Google Vertex AI",
    description: "Enterprise Google AI via Vertex AI platform",
    requiresApiKey: true,
    requiresProjectId: true,
    requiresServiceAccount: true,
    models: [
      {
        id: "gemini-3.1-flash-lite-preview",
        name: "Gemini 3.1 Flash-Lite Preview",
        provider: "google-vertex",
        contextWindow: 1048576,
        maxTokens: 65536,
        supportsThinking: false,
      },
      {
        id: "gemini-3.1-pro-preview",
        name: "Gemini 3.1 Pro Preview",
        provider: "google-vertex",
        contextWindow: 1048576,
        maxTokens: 65536,
        supportsThinking: true,
      },
      {
        id: "gemini-3-flash-preview",
        name: "Gemini 3 Flash Preview",
        provider: "google-vertex",
        contextWindow: 1048576,
        maxTokens: 65536,
        supportsThinking: true,
      },
      {
        id: "gemini-2.5-pro",
        name: "Gemini 2.5 Pro",
        provider: "google-vertex",
        contextWindow: 1048576,
        maxTokens: 65536,
        supportsThinking: true,
      },
      {
        id: "gemini-2.5-flash",
        name: "Gemini 2.5 Flash",
        provider: "google-vertex",
        contextWindow: 1048576,
        maxTokens: 65536,
        supportsThinking: true,
      },
      {
        id: "gemini-2.5-flash-lite",
        name: "Gemini 2.5 Flash-Lite",
        provider: "google-vertex",
        contextWindow: 1048576,
        maxTokens: 65536,
        supportsThinking: false,
      },
      {
        id: "gemini-2.0-flash",
        name: "Gemini 2.0 Flash",
        provider: "google-vertex",
        contextWindow: 1048576,
        maxTokens: 8192,
        supportsThinking: true,
      },
    ],
  },
  {
    id: "nvidia-nim",
    name: "NVIDIA NIM",
    description: "NVIDIA's AI models via NIM API",
    requiresApiKey: true,
    models: [
      {
        id: "deepseek-ai/deepseek-r1",
        name: "DeepSeek R1",
        provider: "nvidia-nim",
        contextWindow: 131072,
        maxTokens: 16384,
        supportsThinking: true,
      },
      {
        id: "z-ai/glm4.7",
        name: "GLM 4.7",
        provider: "nvidia-nim",
        contextWindow: 131072,
        maxTokens: 16384,
        supportsThinking: false,
      },
      {
        id: "meta/llama-3.3-70b-instruct",
        name: "Llama 3.3 70B Instruct",
        provider: "nvidia-nim",
        contextWindow: 131072,
        maxTokens: 4096,
        supportsThinking: false,
      },
      {
        id: "mistralai/mistral-large",
        name: "Mistral Large",
        provider: "nvidia-nim",
        contextWindow: 131072,
        maxTokens: 4096,
        supportsThinking: false,
      },
      {
        id: "mistralai/codestral-22b-instruct-v0.1",
        name: "Codestral 22B",
        provider: "nvidia-nim",
        contextWindow: 32768,
        maxTokens: 4096,
        supportsThinking: false,
      },
    ],
  },
  {
    id: "groq",
    name: "Groq",
    description: "Fast AI inference with free tier - supports Llama, Mixtral, and Gemma models",
    requiresApiKey: true,
    models: [
      {
        id: "llama-3.3-70b-versatile",
        name: "Llama 3.3 70B Versatile",
        provider: "groq",
        contextWindow: 8192,
        maxTokens: 8192,
        supportsThinking: false,
      },
      {
        id: "llama-3.1-70b-versatile",
        name: "Llama 3.1 70B Versatile",
        provider: "groq",
        contextWindow: 8192,
        maxTokens: 8192,
        supportsThinking: false,
      },
      {
        id: "llama-3.1-8b-instant",
        name: "Llama 3.1 8B Instant",
        provider: "groq",
        contextWindow: 8192,
        maxTokens: 8192,
        supportsThinking: false,
      },
      {
        id: "mixtral-8x7b-32768",
        name: "Mixtral 8x7B",
        provider: "groq",
        contextWindow: 32768,
        maxTokens: 32768,
        supportsThinking: false,
      },
      {
        id: "gemma2-9b-it",
        name: "Gemma 2 9B",
        provider: "groq",
        contextWindow: 8192,
        maxTokens: 8192,
        supportsThinking: false,
      },
    ],
  },
  {
    id: "open-router",
    name: "Open Router",
    description: "Access to 300+ LLMs via Open Router API - supports OpenAI, Anthropic, Meta, and more",
    requiresApiKey: true,
    models: [
      {
        id: "anthropic/claude-3.5-sonnet",
        name: "Claude 3.5 Sonnet",
        provider: "open-router",
        contextWindow: 200000,
        maxTokens: 8192,
        supportsThinking: false,
      },
      {
        id: "anthropic/claude-3-opus",
        name: "Claude 3 Opus",
        provider: "open-router",
        contextWindow: 200000,
        maxTokens: 4096,
        supportsThinking: false,
      },
      {
        id: "openai/gpt-4o",
        name: "GPT-4o",
        provider: "open-router",
        contextWindow: 128000,
        maxTokens: 16384,
        supportsThinking: false,
      },
      {
        id: "openai/gpt-4o-mini",
        name: "GPT-4o Mini",
        provider: "open-router",
        contextWindow: 128000,
        maxTokens: 16384,
        supportsThinking: false,
      },
      {
        id: "meta-llama/llama-3.3-70b-instruct",
        name: "Llama 3.3 70B",
        provider: "open-router",
        contextWindow: 128000,
        maxTokens: 8192,
        supportsThinking: false,
      },
      {
        id: "deepseek/deepseek-chat",
        name: "DeepSeek Chat",
        provider: "open-router",
        contextWindow: 64000,
        maxTokens: 8192,
        supportsThinking: false,
      },
      {
        id: "deepseek/deepseek-reasoner",
        name: "DeepSeek Reasoner",
        provider: "open-router",
        contextWindow: 64000,
        maxTokens: 8192,
        supportsThinking: true,
      },
      {
        id: "google/gemini-2.0-flash",
        name: "Gemini 2.0 Flash",
        provider: "open-router",
        contextWindow: 1048576,
        maxTokens: 8192,
        supportsThinking: true,
      },
      {
        id: "mistralai/mistral-large",
        name: "Mistral Large",
        provider: "open-router",
        contextWindow: 128000,
        maxTokens: 8192,
        supportsThinking: false,
      },
      {
        id: "qwen/qwen2.5-72b-instruct",
        name: "Qwen 2.5 72B",
        provider: "open-router",
        contextWindow: 32768,
        maxTokens: 8192,
        supportsThinking: false,
      },
    ],
  },
   {
     id: "kobold-horde",
     name: "KoboldAI Horde",
     description: "Distributed AI text generation via AI Horde network",
     requiresApiKey: true,
    models: [
      {
        id: DEFAULT_KOBOLD_HORDE_MODEL,
        name: "L3 8B Stheno v3.2",
        provider: "kobold-horde",
        contextWindow: 8192,
        maxTokens: 4096,
        supportsThinking: false,
      },
      {
        id: "koboldcpp/mini-magnum-12b-v1.1",
        name: "Mini Magnum 12B v1.1",
        provider: "kobold-horde",
        contextWindow: 4096,
        maxTokens: 2048,
        supportsThinking: false,
      },
      {
        id: "koboldcpp/gemma-4-31B-it-heretic",
        name: "Gemma 4 31B Instruct",
        provider: "kobold-horde",
        contextWindow: 8192,
        maxTokens: 4096,
        supportsThinking: false,
      },
      {
        id: "koboldcpp/Cydonia-24B-v4.3",
        name: "Cydonia 24B v4.3",
        provider: "kobold-horde",
        contextWindow: 8192,
        maxTokens: 4096,
        supportsThinking: false,
      },
      {
        id: "koboldcpp/Dolphin3.0-Llama3.1-8B-Q8_0",
        name: "Dolphin 3.0 Llama 3.1 8B",
        provider: "kobold-horde",
        contextWindow: 8192,
        maxTokens: 4096,
        supportsThinking: false,
      },
    ],
   },
   {
    id: "ollama",
    name: "Self-Hosted (Ollama)",
    description: "Self-hosted LLMs via Ollama with OpenAI-compatible API",
    requiresApiKey: false, // API key is optional for remote setups
    models: [], // Models are fetched dynamically from the Ollama server
  },
   {
     id: "cohere",
     name: "Cohere",
     description: "Cohere free tier models via OpenAI-compatible API",
     requiresApiKey: true,
     models: [
       {
         id: "command-r7b-12-2025",
         name: "Command R7B",
         provider: "cohere",
         contextWindow: 128000,
         maxTokens: 4096,
         supportsThinking: false,
       },
    {
      id: "command-r-08-2025",
      name: "Command R",
      provider: "cohere",
      contextWindow: 128000,
      maxTokens: 4096,
      supportsThinking: false,
    },
  ],
    },
  {
    id: "stepfun",
    name: "StepFun",
    description: "StepFun AI models via OpenAI-compatible API - Step 5 Preview, Step 3.7 Flash, and Step 3.5 Flash",
    requiresApiKey: true,
    models: [
      {
        id: "step-5-preview",
        name: "Step 5 Preview",
        provider: "stepfun",
        contextWindow: 131072,
        maxTokens: 8192,
        supportsThinking: false,
      },
      {
        id: "step-3.7-flash",
        name: "Step 3.7 Flash",
        provider: "stepfun",
        contextWindow: 131072,
        maxTokens: 8192,
        supportsThinking: false,
      },
      {
        id: "step-3.5-flash",
        name: "Step 3.5 Flash",
        provider: "stepfun",
        contextWindow: 131072,
        maxTokens: 8192,
        supportsThinking: false,
      },
    ],
  },
  {
    id: "zai",
    name: "Z.AI",
    description: "GLM models from Zhipu, with free Flash models",
    requiresApiKey: true,
    models: [
      { id: "glm-4.7-flash", name: "GLM-4.7 Flash", provider: "zai", contextWindow: 200000, maxTokens: 8192, supportsThinking: true },
      { id: "glm-4.6v-flash", name: "GLM-4.6V Flash", provider: "zai", contextWindow: 128000, maxTokens: 8192, supportsThinking: true },
      { id: "glm-4.5-flash", name: "GLM-4.5 Flash", provider: "zai", contextWindow: 128000, maxTokens: 8192, supportsThinking: true },
    ],
  },
  {
    id: "cloudflare",
    name: "Cloudflare Workers AI",
    description: "Open models on Cloudflare, free up to 10,000 neurons a day",
    requiresApiKey: true,
    models: [
      { id: "@cf/openai/gpt-oss-120b", name: "gpt-oss-120b", provider: "cloudflare", contextWindow: 128000, maxTokens: 8192 },
      { id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", name: "llama-3.3-70b-instruct-fp8-fast", provider: "cloudflare", contextWindow: 24000, maxTokens: 4096 },
    ],
  },
  {
    id: "custom-openai",
     name: "Custom OpenAI",
     description: "Any OpenAI-compatible API endpoint with custom base URL and API key",
     requiresApiKey: true,
     models: [
       {
         id: "gpt-4o",
         name: "GPT-4o",
         provider: "custom-openai",
         contextWindow: 128000,
         maxTokens: 16384,
         supportsThinking: false,
       },
       {
         id: "gpt-4o-mini",
         name: "GPT-4o Mini",
         provider: "custom-openai",
         contextWindow: 128000,
         maxTokens: 16384,
         supportsThinking: false,
       },
     ],
   },
  ];

// Chat response interface - now imported from types.ts
// Streaming callback type - now imported from types.ts

// Base chat function type
type ChatFunction = (
  messages: Message[],
  config: ProviderConfig,
  options: ChatOptions
) => Promise<ChatResponse>;

/** Sampler settings sent with every Horde job; length and context are chosen per job. */
function hordeParams(options: { temperature: number; topP: number; topK: number }) {
  return {
    temperature: options.temperature,
    top_p: options.topP,
    top_k: options.topK,
    typical: 1,
    rep_pen: 1.1,
    rep_pen_range: 4096,
    rep_pen_slope: 10,
    singleline: false,
    min_p: 0,
    use_default_badwordsids: true,
    stop_sequence: ["\nUser:"],
  };
}

// AI Horde chat implementation - jobs are queued, so the browser polls (src/lib/horde.ts)
export const chatWithKoboldHorde: ChatFunction = async (messages, config, options) => {
  try {
    const content = await runHordeJob({
      apiKey: config.apiKey || HORDE_ANONYMOUS_KEY,
      model: config.selectedModel || DEFAULT_KOBOLD_HORDE_MODEL,
      messages,
      systemPrompt: options.systemPrompt,
      maxTokens: options.maxTokens,
      params: hordeParams(options),
      signal: options.abortController?.signal,
    });
    return { content: cleanHordeReply(content) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Unknown error occurred" };
  }
};

// AI Horde has no token streaming: the queue status is shown while waiting, then the whole reply arrives.
export const streamWithKoboldHorde = async (
  messages: Message[],
  config: ProviderConfig,
  options: ChatOptions,
  onChunk: StreamCallback
) => {
  try {
    const content = await runHordeJob({
      apiKey: config.apiKey || HORDE_ANONYMOUS_KEY,
      model: config.selectedModel || DEFAULT_KOBOLD_HORDE_MODEL,
      messages,
      systemPrompt: options.systemPrompt,
      maxTokens: options.maxTokens,
      params: hordeParams(options),
      signal: options.abortController?.signal,
      onWaiting: (status) => onChunk({ status }),
    });
    onChunk({ status: "" });
    onChunk({ content: cleanHordeReply(content), done: true });
  } catch (error) {
    onChunk({ status: "" });
    onChunk({ error: error instanceof Error ? error.message : "Unknown error occurred" });
  }
};

/** Cuts the reply where the model starts writing the user's next turn. */
function cleanHordeReply(text: string): string {
  return text.split(/\n(?:User|Assistant):/)[0].trim();
}


// Main chat function that routes to the correct provider
export const sendChatMessage = async (
  messages: Message[],
  config: ProviderConfig,
  options: ChatOptions
): Promise<ChatResponse> => {
  const provider = providerRegistry.get(config.type);
  if (!provider) {
    return { error: `Unknown provider: ${config.type}` };
  }
  return provider.chat(messages, config, options);
};

// Main streaming function that routes to the correct provider
export const streamChatMessage = async (
  messages: Message[],
  config: ProviderConfig,
  options: ChatOptions,
  onChunk: StreamCallback
): Promise<void> => {
  const provider = providerRegistry.get(config.type);
  if (!provider) {
    onChunk({ error: `Unknown provider: ${config.type}` });
    return;
  }
  return provider.stream(messages, config, options, onChunk);
};

// Get models for a provider
export const getModelsForProvider = (
  providerType: LLMProviderType
): LLMModel[] => {
  const provider = providerRegistry.get(providerType);
  return provider?.models || [];
};

// Test connection for a provider
export const testProviderConnection = async (
  providerType: LLMProviderType,
  config: ProviderConfig
): Promise<TestConnectionResult> => {
  const provider = providerRegistry.get(providerType);
  if (!provider) {
    return { success: false, message: `Unknown provider: ${providerType}` };
  }
  return provider.connectionTest(config);
};

/** Sends a tiny chat request to check the key, model and address together. */
const pingProvider = async (
  providerType: LLMProviderType,
  config: ProviderConfig
): Promise<TestConnectionResult> => {
  const provider = providerRegistry.get(providerType);
  if (!provider) {
    return { success: false, message: `Unknown provider: ${providerType}` };
  }
  const result = await provider.chat([{ role: "user", content: "Hi" }], config, {
    temperature: 0,
    maxTokens: 5,
    topP: 1,
    topK: 1,
  });
  return result.error
    ? { success: false, message: extractErrorMessage(result.error) }
    : { success: true, message: `${provider.name} connection successful!` };
};

// Get default model for a provider
export const getDefaultModelForProvider = (providerType: LLMProviderType): string => {
  const models = getModelsForProvider(providerType);
  if (models.length > 0) {
    return models[0].id;
  }
  return "";
};

export const fetchModelsFromProvider = async (
  providerType: LLMProviderType,
  config: ProviderConfig
): Promise<{ models: FetchedModel[]; error?: string }> => {
  try {
    const provider = providerRegistry.get(providerType);
    if (!provider) {
      return { models: [], error: `Unknown provider: ${providerType}` };
    }

    if (!provider.supportsModelFetch || !provider.modelFetch) {
      return { models: provider.models.map((m) => ({ id: m.id, name: m.name, provider: providerType })) };
    }

    return provider.modelFetch(config);
  } catch (error) {
    return { 
      models: [], 
      error: error instanceof Error ? error.message : "Unknown error occurred" 
    };
  }
};

/** Asks the server for a provider's model list. The key goes in the body, never the URL. */
function postModelsRequest(provider: string, apiKey: string, extra: Record<string, unknown> = {}) {
  return fetch("/api/models", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider, apiKey, ...extra }),
  });
}

const activeProfileOf = (config: ProviderConfig) =>
  config.profiles?.find((p) => p.id === config.activeProfileId) ?? config.profiles?.[0];

/** Model list through /api/models; extra carries the settings the service's URL needs. */
const fetchListedModels = (provider: "zai" | "cloudflare") => async (config: ProviderConfig): Promise<{ models: FetchedModel[]; error?: string }> => {
  if (!config.apiKey) return { models: [], error: "API key is required" };
  const profile = activeProfileOf(config);
  const extra = provider === "zai" ? { region: profile?.zaiRegion ?? "intl" } : { accountId: profile?.accountId?.trim() };
  try {
    const response = await postModelsRequest(provider, config.apiKey, extra);
    const data = await readJson(response);
    if (!response.ok || data.error) return { models: [], error: extractErrorMessage(data.error) || `HTTP ${response.status}` };
    return { models: data.models || [] };
  } catch (error) {
    return { models: [], error: extractErrorMessage(error) };
  }
};

const fetchStepFunModels = async (config: ProviderConfig): Promise<{ models: FetchedModel[]; error?: string }> => {
  if (!config.apiKey) {
    return { models: [], error: "API key is required" };
  }
  try {
    const response = await postModelsRequest("stepfun", config.apiKey);
    const data = await readJson(response);
    if (!response.ok || data.error) {
      return { models: [], error: extractErrorMessage(data.error) || `HTTP ${response.status}` };
    }
    return { models: data.models || [] };
  } catch (error) {
    return { models: getModelsForProvider("stepfun") };
  }
};

// Model fetch implementations for each provider
const fetchGoogleAIStudioModels = async (config: ProviderConfig): Promise<{ models: FetchedModel[]; error?: string }> => {
  if (!config.apiKey) {
    return { models: [], error: "API key is required" };
  }
  try {
    const response = await postModelsRequest("google-ai-studio", config.apiKey);
    const data = await readJson(response);
    if (!response.ok || data.error) {
      return { models: [], error: data.error || `HTTP ${response.status}` };
    }
    return { models: data.models || [] };
  } catch (error) {
    return { models: [], error: error instanceof Error ? error.message : "Unknown error" };
  }
};

/** Where the last Vertex model list from AI Studio is kept between visits. */
const VERTEX_MODELS_CACHE_KEY = "chat_vertex_models_cache";

/** AI Studio models that Vertex doesn't serve for chat: embeddings, speech, image, live, aliases. */
const NOT_VERTEX_CHAT = /embedding|tts|image|live|native-audio|aqa|robotics|computer-use|-latest$|-exp/;

function readVertexModelCache(): FetchedModel[] | null {
  try {
    const raw = localStorage.getItem(VERTEX_MODELS_CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as { models?: FetchedModel[] }) : null;
    return parsed?.models?.length ? parsed.models : null;
  } catch {
    return null;
  }
}

/**
 * Vertex can't list models with an API key (Google answers "API keys are not
 * supported by this API"). So the list comes from AI Studio, which uses the
 * same Gemini model names: when an AI Studio key is connected, its Gemini chat
 * models replace the saved list. Otherwise the last saved list is used, and
 * the built-in list only when nothing was ever fetched.
 */
const fetchGoogleVertexModels = async (config: ProviderConfig): Promise<{ models: FetchedModel[]; error?: string }> => {
  if (config.aiStudioApiKey) {
    try {
      const response = await postModelsRequest("google-ai-studio", config.aiStudioApiKey);
      const data = await readJson(response);
      const models = ((data.models || []) as FetchedModel[])
        .filter(m => m.id.startsWith("gemini-") && !NOT_VERTEX_CHAT.test(m.id))
        .map(m => ({ ...m, provider: "google-vertex" }));
      if (response.ok && models.length > 0) {
        try {
          localStorage.setItem(VERTEX_MODELS_CACHE_KEY, JSON.stringify({ models, fetchedAt: Date.now() }));
        } catch {
          // Storage full: the list still works for this visit.
        }
        return { models };
      }
    } catch {
      // Fall through to the saved or built-in list.
    }
  }
  return { models: readVertexModelCache() ?? getModelsForProvider("google-vertex") };
};

const fetchNvidiaNimModels = async (config: ProviderConfig): Promise<{ models: FetchedModel[]; error?: string }> => {
  if (!config.apiKey) {
    return { models: [], error: "API key is required" };
  }
  try {
    const response = await postModelsRequest("nvidia-nim", config.apiKey);
    const data = await readJson(response);
    if (!response.ok || data.error) {
      return { models: [], error: data.error || `HTTP ${response.status}` };
    }
    return { models: data.models || [] };
  } catch (error) {
    return { models: [], error: error instanceof Error ? error.message : "Unknown error" };
  }
};

const fetchGroqModels = async (config: ProviderConfig): Promise<{ models: FetchedModel[]; error?: string }> => {
  if (!config.apiKey) {
    return { models: [], error: "API key is required" };
  }
  try {
    const groqResponse = await postModelsRequest("groq", config.apiKey);
    const groqData = await readJson(groqResponse);
    if (!groqResponse.ok || groqData.error) {
      return { models: [], error: groqData.error || `HTTP ${groqResponse.status}` };
    }
    return { models: groqData.models || [] };
  } catch (error) {
    return { models: [], error: error instanceof Error ? error.message : "Unknown error" };
  }
};

const fetchOpenRouterModels = async (config: ProviderConfig): Promise<{ models: FetchedModel[]; error?: string }> => {
  if (!config.apiKey) {
    return { models: [], error: "API key is required" };
  }
  try {
    const response = await postModelsRequest("open-router", config.apiKey);
    const data = await readJson(response);
    if (!response.ok || data.error) {
      return { models: [], error: data.error || `HTTP ${response.status}` };
    }
    return { models: data.models || [] };
  } catch (error) {
    return { models: [], error: error instanceof Error ? error.message : "Unknown error" };
  }
};

const fetchKoboldHordeModels = async (_config: ProviderConfig): Promise<{ models: FetchedModel[]; error?: string }> => {
  try {
    // Built from online workers so each model carries the real limits on offer.
    const models = hordeModelsFromWorkers(await fetchHordeWorkers(true));
    if (models.length === 0) return { models: [], error: "No AI Horde text workers are online right now" };
    return { models };
  } catch (error) {
    return { models: [], error: error instanceof Error ? error.message : "Couldn't load AI Horde workers" };
  }
};

const fetchCohereModels = async (config: ProviderConfig): Promise<{ models: FetchedModel[]; error?: string }> => {
  if (!config.apiKey) {
    return { models: [], error: "API key is required" };
  }
  try {
    const response = await fetch("/api/cohere", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        endpoint: "models",
        apiKey: config.apiKey,
      }),
    });
    if (!response.ok) {
      const errorData = await readJson(response);
      return { models: [], error: extractErrorMessage(errorData.error) || `HTTP ${response.status}` };
    }
    const data = await readJson(response);
    // Cohere lists models by name (no id field).
    const models: FetchedModel[] = (data.models || [])
      .filter((model: { name?: string }) => model.name && !model.name.includes("embed"))
      .map((model: { name: string; context_length?: number }) => ({
        id: model.name,
        provider: "cohere",
        name: model.name,
        context: model.context_length,
      }));
    return { models };
  } catch (error) {
    return { models: getModelsForProvider("cohere") };
  }
};

const fetchOllamaModels = async (config: ProviderConfig): Promise<{ models: FetchedModel[]; error?: string }> => {
  try {
    const apiKey = config.apiKey || "";
    const activeProfile = config.profiles.find(p => p.id === config.activeProfileId) || config.profiles[0];
    const response = await ollamaFetch(activeProfile?.baseUrl, "models", apiKey);
    const data = await readJson(response);
    if (!response.ok || data.error) {
      return { models: [], error: extractErrorMessage(data.error) || `HTTP ${response.status}` };
    }
    // OpenAI-style list: { data: [{ id }] }
    const models: FetchedModel[] = (data.data || []).map((model: { id: string }) => ({
      id: model.id,
      provider: "ollama",
      name: model.id,
    }));
    return { models };
  } catch (error) {
    return { models: [], error: error instanceof Error ? error.message : "Unknown error" };
  }
};

// Register all providers in the registry
import { providerRegistry } from "./providers/registry";

providerRegistry.register({
  id: "google-ai-studio",
  name: "Google AI Studio",
  description: "Google's Gemini models via AI Studio API",
  requiresApiKey: true,
  supportsProfiles: false,
  supportsModelFetch: true,
  defaultModel: "gemini-2.0-flash",
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "google-ai-studio")?.models || [],
  chat: googleAIStudio.chat,
  stream: googleAIStudio.stream,
  connectionTest: (config) => pingProvider("google-ai-studio", config),
  modelFetch: fetchGoogleAIStudioModels,
});

providerRegistry.register({
  id: "google-vertex",
  name: "Google Vertex AI",
  description: "Enterprise Google AI via Vertex AI platform",
  requiresApiKey: true,
  requiresProjectId: true,
  requiresServiceAccount: true,
  supportsProfiles: false,
  supportsModelFetch: true,
  modelFetch: fetchGoogleVertexModels,
  defaultModel: "gemini-2.5-flash",
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "google-vertex")?.models || [],
  chat: googleVertex.chat,
  stream: googleVertex.stream,
  connectionTest: (config) => pingProvider("google-vertex", config),
});

providerRegistry.register({
  id: "nvidia-nim",
  name: "NVIDIA NIM",
  description: "NVIDIA's AI models via NIM API",
  requiresApiKey: true,
  supportsProfiles: false,
  supportsModelFetch: true,
  defaultModel: "moonshotai/kimi-k2-thinking",
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "nvidia-nim")?.models || [],
  chat: nvidiaNim.chat,
  stream: nvidiaNim.stream,
  connectionTest: (config) => pingProvider("nvidia-nim", config),
  modelFetch: fetchNvidiaNimModels,
});

providerRegistry.register({
  id: "groq",
  name: "Groq",
  description: "Fast AI inference via Groq API",
  requiresApiKey: true,
  supportsProfiles: false,
  supportsModelFetch: true,
  defaultModel: "llama-3.1-8b-instant",
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "groq")?.models || [],
  chat: groq.chat,
  stream: groq.stream,
  connectionTest: (config) => pingProvider("groq", config),
  modelFetch: fetchGroqModels,
});

providerRegistry.register({
  id: "open-router",
  name: "Open Router",
  description: "Access multiple AI models through Open Router",
  requiresApiKey: true,
  supportsProfiles: false,
  supportsModelFetch: true,
  defaultModel: "google/gemini-2.0-flash",
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "open-router")?.models || [],
  chat: openRouter.chat,
  stream: openRouter.stream,
  connectionTest: (config) => pingProvider("open-router", config),
  modelFetch: fetchOpenRouterModels,
});

providerRegistry.register({
  id: "kobold-horde",
  name: "AI Horde",
  description: "Distributed AI text generation via AI Horde network",
  requiresApiKey: true,
  supportsProfiles: false,
  supportsModelFetch: true,
  defaultModel: DEFAULT_KOBOLD_HORDE_MODEL,
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "kobold-horde")?.models || [],
  chat: chatWithKoboldHorde,
  stream: streamWithKoboldHorde,
  connectionTest: (config) => pingProvider("kobold-horde", config),
  modelFetch: fetchKoboldHordeModels,
});

providerRegistry.register({
  id: "cohere",
  name: "Cohere",
  description: "Cohere free tier models via OpenAI-compatible API",
  requiresApiKey: true,
  supportsProfiles: false,
  supportsModelFetch: true,
  defaultModel: "command-r7b-12-2025",
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "cohere")?.models || [],
  chat: cohere.chat,
  stream: cohere.stream,
  connectionTest: (config) => pingProvider("cohere", config),
  modelFetch: fetchCohereModels,
});

providerRegistry.register({
  id: "ollama",
  name: "Self-Hosted (Ollama)",
  description: "Self-hosted LLMs via Ollama with OpenAI-compatible API",
  requiresApiKey: false,
  supportsProfiles: true,
  supportsModelFetch: true,
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "ollama")?.models || [],
  chat: ollama.chat,
  stream: ollama.stream,
  connectionTest: (config) => pingProvider("ollama", config),
  modelFetch: fetchOllamaModels,
});

providerRegistry.register({
  id: "custom-openai",
  name: "Custom OpenAI",
  description: "Any OpenAI-compatible API endpoint with custom base URL and API key",
  requiresApiKey: true,
  supportsProfiles: true,
  supportsModelFetch: false,
  defaultModel: "gpt-4o",
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "custom-openai")?.models || [],
  chat: customOpenAI.chat,
  stream: customOpenAI.stream,
  connectionTest: (config) => pingProvider("custom-openai", config),
});

providerRegistry.register({
  id: "stepfun",
  name: "StepFun",
  description: "StepFun AI models via OpenAI-compatible API",
  requiresApiKey: true,
  supportsProfiles: false,
  supportsModelFetch: true,
  defaultModel: "step-3.5-flash",
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "stepfun")?.models || [],
  chat: stepFun.chat,
  stream: stepFun.stream,
  connectionTest: (config) => pingProvider("stepfun", config),
  modelFetch: fetchStepFunModels,
});

providerRegistry.register({
  id: "zai",
  name: "Z.AI",
  description: "GLM models from Zhipu",
  requiresApiKey: true,
  supportsProfiles: false,
  supportsModelFetch: true,
  defaultModel: "glm-4.7-flash",
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "zai")?.models || [],
  chat: zai.chat,
  stream: zai.stream,
  connectionTest: (config) => pingProvider("zai", config),
  modelFetch: fetchListedModels("zai"),
});

providerRegistry.register({
  id: "cloudflare",
  name: "Cloudflare Workers AI",
  description: "Open models on Cloudflare's network",
  requiresApiKey: true,
  supportsProfiles: false,
  supportsModelFetch: true,
  defaultModel: "@cf/openai/gpt-oss-120b",
  models: AVAILABLE_PROVIDERS.find((p) => p.id === "cloudflare")?.models || [],
  chat: cloudflare.chat,
  stream: cloudflare.stream,
  connectionTest: (config) => pingProvider("cloudflare", config),
  modelFetch: fetchListedModels("cloudflare"),
});

/** Every service, in the order the app lists them. */
export const PROVIDER_IDS: LLMProviderType[] = AVAILABLE_PROVIDERS.map((p) => p.id);

export { providerRegistry };
