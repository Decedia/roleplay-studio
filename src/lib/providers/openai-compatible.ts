import type { ChatResponse, Message, ProviderConfig, StreamCallback } from "../types";
import { extractErrorMessage } from "../errorUtils";
import { recordRateLimits } from "../service-limits";
import { arrangeMessages, errorText, isAbort, readEvents, readJson, sendWithRetry, type ChatOptions } from "./request";

/**
 * One implementation for every service that speaks the OpenAI chat
 * completions format. A spec says only how to reach the service.
 */
interface OpenAISpec {
  /** Name used in error text, e.g. "OpenRouter". */
  label: string;
  /** Sends top_k; only services that accept it. */
  topK?: boolean;
  /** Sends OpenRouter's reasoning effort when thinking is on. */
  reasoning?: boolean;
  /** Sends Z.AI's thinking switch, on or off, from the Thinking setting. */
  thinkingSwitch?: boolean;
  /** Returns a message when the settings can't work, e.g. a missing key. */
  check?: (config: ProviderConfig) => string | null;
  send: (config: ProviderConfig, payload: Record<string, unknown>, stream: boolean, signal?: AbortSignal) => Promise<Response>;
}

type Chat = (messages: Message[], config: ProviderConfig, options: ChatOptions) => Promise<ChatResponse>;
type Stream = (messages: Message[], config: ProviderConfig, options: ChatOptions, onChunk: StreamCallback) => Promise<void>;

function buildPayload(spec: OpenAISpec, messages: Message[], config: ProviderConfig, options: ChatOptions, stream: boolean) {
  const { system, turns } = arrangeMessages(messages, options.systemPrompt);
  return {
    model: config.selectedModel,
    messages: system ? [{ role: "system", content: system }, ...turns] : turns,
    temperature: options.temperature,
    max_tokens: options.maxTokens,
    top_p: options.topP,
    ...(spec.topK ? { top_k: options.topK } : {}),
    // Thinking off sends nothing, so the model keeps its default: some models
    // must think and reject effort "none".
    ...(spec.reasoning && options.enableThinking ? { reasoning: { effort: (options.thinkingLevel || "MEDIUM").toLowerCase() } } : {}),
    ...(spec.thinkingSwitch ? { thinking: { type: options.enableThinking ? "enabled" : "disabled" } } : {}),
    ...(stream ? { stream: true } : {}),
  };
}

/** OpenRouter can send thinking only as reasoning_details pieces; joins their readable text. */
function reasoningDetailsText(details: unknown): string {
  if (!Array.isArray(details)) return "";
  return details
    .map((d: { type?: string; text?: unknown; summary?: unknown }) => (typeof d?.text === "string" ? d.text : typeof d?.summary === "string" ? d.summary : ""))
    .join("");
}

export function openAICompatible(spec: OpenAISpec): { chat: Chat; stream: Stream } {
  const chat: Chat = async (messages, config, options) => {
    const missing = spec.check?.(config);
    if (missing) return { error: missing };
    try {
      const payload = buildPayload(spec, messages, config, options, false);
      const signal = options.abortController?.signal;
      const response = await sendWithRetry(() => spec.send(config, payload, false, signal), spec.label, options);
      const data = await readJson(response);
      if (!response.ok || data.error) return { error: errorText(spec.label, response.status, data.error ?? data) };
      const message = data.choices?.[0]?.message;
      const thinking = message?.reasoning || message?.reasoning_content || "";
      return { content: message?.content || "", thinking: thinking || undefined };
    } catch (error) {
      return { error: extractErrorMessage(error) };
    }
  };

  const stream: Stream = async (messages, config, options, onChunk) => {
    const missing = spec.check?.(config);
    if (missing) {
      onChunk({ error: missing });
      return;
    }
    let content = "";
    let thinking = "";
    try {
      const payload = buildPayload(spec, messages, config, options, true);
      const signal = options.abortController?.signal;
      const response = await sendWithRetry(() => spec.send(config, payload, true, signal), spec.label, {
        abortController: options.abortController,
        onStatus: (status) => onChunk({ status }),
      });
      if (!response.ok) {
        const data = await readJson(response);
        onChunk({ error: errorText(spec.label, response.status, data.error ?? data) });
        return;
      }
      const failed = await readEvents(response, (data) => {
        if (data.error) return `${spec.label} stopped the reply: ${extractErrorMessage(data.error)}`;
        const delta = data.choices?.[0]?.delta;
        const reasoning = delta?.reasoning || delta?.reasoning_content || reasoningDetailsText(delta?.reasoning_details);
        if (reasoning) {
          thinking += reasoning;
          onChunk({ thinking });
        }
        if (delta?.content) {
          content += delta.content;
          onChunk({ content });
        }
      });
      if (failed) {
        onChunk({ error: failed });
        return;
      }
      onChunk({ content, thinking, done: true });
    } catch (error) {
      // Stop keeps what was written so far.
      if (isAbort(error) || options.abortController?.signal.aborted) onChunk({ content, thinking, done: true });
      else onChunk({ error: extractErrorMessage(error) });
    }
  };

  return { chat, stream };
}

const needsKey = (label: string) => (config: ProviderConfig) => (config.apiKey ? null : `Add your ${label} API key in Settings, Connection.`);

/** Calls one of the app's bearer-key proxy routes (src/app/api/<route>). */
function viaRoute(route: string, extra?: (config: ProviderConfig) => Record<string, unknown>): OpenAISpec["send"] {
  return async (config, payload, stream, signal) => {
    const response = await fetch(route, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: "chat/completions", apiKey: config.apiKey, payload, stream, ...extra?.(config) }),
      signal,
    });
    recordRateLimits(config.type, response.headers);
    return response;
  };
}

const activeProfile = (config: ProviderConfig) =>
  config.profiles.find((p) => p.id === config.activeProfileId) ?? config.profiles[0];

/** True for a server on the user's own computer or home network. */
function isLocalUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.replace(/^\[|\]$/g, "");
    return (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host === "::1" ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    );
  } catch {
    return false;
  }
}

export const DEFAULT_OLLAMA_URL = "http://localhost:11434/v1";

/**
 * Turns whatever address was saved into the OpenAI-style base URL the app
 * calls ({base}/chat/completions, {base}/models). Older presets saved full
 * endpoints such as /api/chat or /v1/chat/completions, which never worked.
 */
export function ollamaBaseUrl(raw: string | undefined): string {
  let url = (raw ?? "").trim().replace(/\/+$/, "");
  if (!url) return DEFAULT_OLLAMA_URL;
  url = url.replace(/\/(chat\/)?completions$/, "").replace(/\/models$/, "");
  url = url.replace(/\/api\/(v1\/)?(chat|generate)$/, "/v1");
  try {
    const parsed = new URL(url);
    if (parsed.pathname === "/" || parsed.pathname === "") return `${parsed.origin}/v1`;
  } catch {
    // Left as typed; the request will say it can't reach it.
  }
  return url;
}

/**
 * Calls a self-hosted server. Local servers are called straight from the
 * browser, because the website's server can't reach the user's computer.
 * Public URLs go through /api/ollama.
 */
export async function ollamaFetch(
  rawBaseUrl: string | undefined,
  path: "chat/completions" | "models",
  apiKey: string,
  options: { payload?: unknown; stream?: boolean; signal?: AbortSignal } = {}
): Promise<Response> {
  const baseUrl = ollamaBaseUrl(rawBaseUrl);
  if (!isLocalUrl(baseUrl)) {
    return fetch("/api/ollama", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl, path, apiKey, payload: options.payload, stream: options.stream }),
      signal: options.signal,
    });
  }
  const isPost = path === "chat/completions";
  try {
    return await fetch(`${baseUrl}/${path}`, {
      method: isPost ? "POST" : "GET",
      headers: {
        ...(isPost ? { "Content-Type": "application/json" } : {}),
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: isPost ? JSON.stringify(options.payload ?? {}) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    const origin = typeof window !== "undefined" ? window.location.origin : "this website";
    throw new Error(
      `Could not reach ${baseUrl}. Check that the server is running and allows this website: ` +
        `for Ollama, start it with OLLAMA_ORIGINS=${origin} (or OLLAMA_ORIGINS=*), then try again.`
    );
  }
}

export const nvidiaNim = openAICompatible({ label: "NVIDIA NIM", topK: true, check: needsKey("NVIDIA NIM"), send: viaRoute("/api/nvidia-nim") });
export const groq = openAICompatible({ label: "Groq", check: needsKey("Groq"), send: viaRoute("/api/groq") });
export const openRouter = openAICompatible({ label: "OpenRouter", topK: true, reasoning: true, check: needsKey("OpenRouter"), send: viaRoute("/api/open-router") });
export const cohere = openAICompatible({ label: "Cohere", check: needsKey("Cohere"), send: viaRoute("/api/cohere") });
export const stepFun = openAICompatible({ label: "StepFun", check: needsKey("StepFun"), send: viaRoute("/api/stepfun") });

export const zai = openAICompatible({
  label: "Z.AI",
  thinkingSwitch: true,
  check: needsKey("Z.AI"),
  send: viaRoute("/api/zai", (config) => ({ region: activeProfile(config)?.zaiRegion ?? "intl" })),
});

export const cloudflare = openAICompatible({
  label: "Cloudflare",
  check: (config) =>
    !config.apiKey ? "Add your Cloudflare API token in Settings, Connection." : !activeProfile(config)?.accountId?.trim() ? "Add your Cloudflare account ID in Settings, Connection." : null,
  send: viaRoute("/api/cloudflare", (config) => ({ accountId: activeProfile(config)?.accountId?.trim() })),
});

export const customOpenAI = openAICompatible({
  label: "Your service",
  topK: true,
  check: (config) =>
    !config.apiKey ? "Add your API key in Settings, Connection." : !activeProfile(config)?.baseUrl?.trim() ? "Add the service address in Settings, Connection." : null,
  send: viaRoute("/api/custom-openai", (config) => ({ baseUrl: activeProfile(config)?.baseUrl?.trim() })),
});

export const ollama = openAICompatible({
  label: "Your server",
  send: (config, payload, stream, signal) =>
    ollamaFetch(activeProfile(config)?.baseUrl, "chat/completions", config.apiKey || "", { payload, stream, signal }),
});
