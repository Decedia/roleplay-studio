import type { ChatResponse, Message, ProviderConfig, StreamCallback, ThinkingBudget, ThinkingLevel } from "../types";
import { extractErrorMessage } from "../errorUtils";
import { arrangeMessages, errorText, isAbort, readEvents, readJson, sendWithRetry, type ChatOptions } from "./request";

const THINKING_BUDGETS: Record<ThinkingBudget, number> = { NONE: 0, LOW: 1024, MEDIUM: 4096, HIGH: 8192 };

/**
 * Builds Gemini's thinkingConfig for a model, or null when the model doesn't think.
 * Gemini 2.5 takes a token budget; Gemini 3 and later take a level.
 * With thinking off we ask for the least thinking the model allows, because
 * sending nothing lets 2.5 Flash and Gemini 3 think at their default.
 */
export function geminiThinkingConfig(
  model: string | undefined,
  options: { enableThinking?: boolean; thinkingLevel?: ThinkingLevel; thinkingBudget?: ThinkingBudget }
): Record<string, unknown> | null {
  const id = (model || "").toLowerCase();
  const version = id.match(/gemini-(\d+)(?:\.(\d+))?/);
  if (!version) return null;
  const major = Number(version[1]);
  const minor = Number(version[2] || 0);
  const isPro = id.includes("-pro");
  const on = !!options.enableThinking;

  if (major === 2 && minor === 5) {
    const budget = on ? THINKING_BUDGETS[options.thinkingBudget || "LOW"] : 0;
    if (budget === 0) {
      // 2.5 Pro can't stop thinking, so leave it at its default.
      return isPro ? null : { thinkingBudget: 0 };
    }
    return { thinkingBudget: budget, includeThoughts: true };
  }

  if (major >= 3) {
    // Gemini 4 can't stop thinking and rejects "minimal"; Pro models also lack it.
    if (!on) return { thinkingLevel: isPro || major >= 4 ? "low" : "minimal" };
    const level = (options.thinkingLevel || "HIGH").toLowerCase();
    // Pro models only offer low and high.
    const thinkingLevel = isPro && level === "medium" ? "high" : level;
    return { thinkingLevel, includeThoughts: true };
  }

  return null;
}

/** Splits Gemini reply parts into reply text and thinking (thought parts carry thought: true). */
export function splitGeminiParts(parts: { text?: string; thought?: boolean }[] | undefined): { text: string; thinking: string } {
  let text = "";
  let thinking = "";
  for (const part of parts || []) {
    if (!part.text) continue;
    if (part.thought) thinking += part.text;
    else text += part.text;
  }
  return { text, thinking };
}

/** Explains why Gemini returned no text, or null when it wasn't blocked. */
function geminiBlockReason(data: {
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string }[];
}): string | null {
  const reason = data?.promptFeedback?.blockReason;
  if (reason) return `Gemini blocked this message (${reason}). Try changing your last message.`;
  const finish = data?.candidates?.[0]?.finishReason;
  if (finish && ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"].includes(finish)) {
    return `Gemini stopped this reply (${finish}). Try Rewrite, or change your last message.`;
  }
  return null;
}

function buildBody(messages: Message[], config: ProviderConfig, options: ChatOptions) {
  const { system, turns } = arrangeMessages(messages, options.systemPrompt);
  const generationConfig: Record<string, unknown> = {
    temperature: options.temperature,
    maxOutputTokens: options.maxTokens,
    topP: options.topP,
    topK: options.topK,
  };
  const thinkingConfig = geminiThinkingConfig(config.selectedModel, options);
  if (thinkingConfig) generationConfig.thinkingConfig = thinkingConfig;
  return {
    contents: turns.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.content }] })),
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    generationConfig,
  };
}

interface GeminiSpec {
  label: string;
  check: (config: ProviderConfig) => string | null;
  send: (config: ProviderConfig, body: unknown, stream: boolean, signal?: AbortSignal) => Promise<Response>;
}

function gemini(spec: GeminiSpec) {
  const chat = async (messages: Message[], config: ProviderConfig, options: ChatOptions): Promise<ChatResponse> => {
    const missing = spec.check(config);
    if (missing) return { error: missing };
    try {
      const body = buildBody(messages, config, options);
      const signal = options.abortController?.signal;
      const response = await sendWithRetry(() => spec.send(config, body, false, signal), spec.label, options);
      const data = await readJson(response);
      if (!response.ok || data.error) return { error: errorText(spec.label, response.status, data.error ?? data) };
      const { text, thinking } = splitGeminiParts(data.candidates?.[0]?.content?.parts);
      const blocked = geminiBlockReason(data);
      if (!text && blocked) return { error: blocked };
      return { content: text, thinking: thinking || undefined };
    } catch (error) {
      return { error: extractErrorMessage(error) };
    }
  };

  const stream = async (messages: Message[], config: ProviderConfig, options: ChatOptions, onChunk: StreamCallback): Promise<void> => {
    const missing = spec.check(config);
    if (missing) {
      onChunk({ error: missing });
      return;
    }
    let content = "";
    let thinking = "";
    let blocked: string | null = null;
    try {
      const body = buildBody(messages, config, options);
      const signal = options.abortController?.signal;
      const response = await sendWithRetry(() => spec.send(config, body, true, signal), spec.label, {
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
        blocked = geminiBlockReason(data) || blocked;
        const parts = splitGeminiParts(data.candidates?.[0]?.content?.parts);
        if (parts.thinking) {
          thinking += parts.thinking;
          onChunk({ thinking });
        }
        if (parts.text) {
          content += parts.text;
          onChunk({ content });
        }
      });
      if (failed || (!content && blocked)) {
        onChunk({ error: failed || blocked || "" });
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

export const googleAIStudio = gemini({
  label: "Google AI Studio",
  check: (config) => (config.apiKey ? null : "Add your Google AI Studio API key in Settings, Connection."),
  send: (config, body, stream, signal) =>
    fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${config.selectedModel}:${stream ? "streamGenerateContent?alt=sse" : "generateContent"}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": config.apiKey ?? "" },
        body: JSON.stringify(body),
        signal,
      }
    ),
});

export const googleVertex = gemini({
  label: "Vertex AI",
  check: (config) =>
    !config.apiKey
      ? "Add your Vertex AI API key in Settings, Connection."
      : !config.projectId
        ? "Add your Google Cloud project ID in Settings, Connection."
        : null,
  // The route streams on PATCH and answers whole on POST.
  send: (config, body, stream, signal) =>
    fetch("/api/vertex-ai", {
      method: stream ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: `${config.selectedModel}:${stream ? "streamGenerateContent?alt=sse" : "generateContent"}`,
        apiKey: config.apiKey,
        projectId: config.projectId,
        location: config.vertexLocation || "global",
        payload: body,
      }),
      signal,
    }),
});
