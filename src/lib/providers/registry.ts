import {
  LLMProviderType,
  LLMProvider,
  LLMModel,
  ProviderConfig,
  Message,
  ChatResponse,
  StreamCallback,
  TestConnectionResult,
  FetchedModel,
} from "../types";
import type { ChatOptions } from "./request";

export interface ProviderDefinition {
  id: LLMProviderType;
  name: string;
  description: string;
  requiresApiKey: boolean;
  requiresProjectId?: boolean;
  requiresServiceAccount?: boolean;
  supportsProfiles: boolean;
  supportsModelFetch: boolean;
  defaultModel?: string;
  models: LLMModel[];
  chat: (
    messages: Message[],
    config: ProviderConfig,
    options: ChatOptions
  ) => Promise<ChatResponse>;
  stream: (
    messages: Message[],
    config: ProviderConfig,
    options: ChatOptions,
    onChunk: StreamCallback
  ) => Promise<void>;
  connectionTest: (config: ProviderConfig) => Promise<TestConnectionResult>;
  modelFetch?: (
    config: ProviderConfig
  ) => Promise<{ models: FetchedModel[]; error?: string }>;
}

type ProviderRegistryMap = Map<LLMProviderType, ProviderDefinition>;

class ProviderRegistry {
  private providers: ProviderRegistryMap = new Map();

  register(def: ProviderDefinition) {
    if (this.providers.has(def.id)) {
      console.warn(`Provider ${def.id} is already registered. Overwriting.`);
    }
    this.providers.set(def.id, def);
  }

  get(id: LLMProviderType): ProviderDefinition | undefined {
    return this.providers.get(id);
  }

  getAll(): ProviderDefinition[] {
    return Array.from(this.providers.values());
  }

  toLLMProviderArray(): LLMProvider[] {
    return this.getAll().map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      requiresApiKey: p.requiresApiKey,
      requiresProjectId: p.requiresProjectId,
      requiresServiceAccount: p.requiresServiceAccount,
      models: p.models,
    }));
  }

  getDefaultModel(id: LLMProviderType): string | undefined {
    return this.get(id)?.defaultModel;
  }
}

export const providerRegistry = new ProviderRegistry();

export type { ProviderRegistryMap };
