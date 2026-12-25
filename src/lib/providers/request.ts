import type { Message, ThinkingBudget, ThinkingLevel } from "../types";
import { extractErrorMessage } from "../errorUtils";

/** Settings every chat request takes. */
export interface ChatOptions {
  temperature: number;
  maxTokens: number;
  topP: number;
  topK: number;
  systemPrompt?: string;
  enableThinking?: boolean;
  thinkingLevel?: ThinkingLevel;
  thinkingBudget?: ThinkingBudget;
  abortController?: AbortController;
  /** Called while waiting to retry a busy service; "" clears it. */
  onStatus?: (status: string) => void;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/**
 * Splits a request into a system prompt and chat turns, keeping every message
 * where it was put.
 *
 * System messages before the chat (character context, "before the story"
 * parts) become the system prompt. System messages later on ("after the
 * story" and in-chat parts) stay at their spot as user turns, because most
 * services accept a system prompt only at the top and would otherwise move
 * them there. Turns from the same side next to each other are joined, since
 * several services reject two user turns in a row.
 */
export function arrangeMessages(messages: Message[], systemPrompt?: string): { system: string; turns: ChatTurn[] } {
  const system: string[] = systemPrompt?.trim() ? [systemPrompt.trim()] : [];
  const turns: ChatTurn[] = [];
  let leading = true;
  for (const message of messages) {
    const content = message.content ?? "";
    if (message.role === "system" && leading) {
      if (content.trim()) system.push(content);
      continue;
    }
    leading = false;
    if (!content.trim()) continue;
    const role = message.role === "assistant" ? "assistant" : "user";
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content += `\n\n${content}`;
    else turns.push({ role, content });
  }
  return { system: system.join("\n\n"), turns };
}

/** Reads a JSON body without throwing; anything else (often an HTML error page) becomes { error }. */
export async function readJson(response: Response): Promise<any> {
  const fallback = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`;
  let text = "";
  try {
    text = await response.text();
  } catch {
    return { error: fallback };
  }
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    const plain = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    return { error: plain ? `${fallback}: ${plain.slice(0, 300)}` : fallback };
  }
}

const PLAN_LIMIT = /free plan|paid plan|upgrade (your|to a) plan|not available on (the|your)\b.*plan|requires a paid/i;

/** One plain-words error for a failed reply, the same for every service. */
export function errorText(service: string, status: number, detail: unknown): string {
  const raw = extractErrorMessage(detail);
  const said = raw && raw !== "An unknown error occurred." && !/^HTTP \d+$/.test(raw) ? ` ${service} said: ${raw}` : "";
  // Some services answer 403 for a model the plan doesn't include; that isn't a key problem.
  if (PLAN_LIMIT.test(raw)) return `${service} doesn't offer this model on your plan. Pick another model in Settings, Connection.${said}`;
  if (status === 401 || status === 403) return `${service} didn't accept the API key. Check it in Settings, Connection.${said}`;
  if (status === 404) return `${service} couldn't find this model or address. Pick another model in Settings, Connection.${said}`;
  if (status === 429) return `${service} is busy, or you've reached its limit for now. Wait a minute or pick another model.${said}`;
  if (status === 504) return raw;
  if (status >= 500) return `${service} had a problem on its side (error ${status}). Try again in a moment.${said}`;
  return said ? said.trim() : `${service} answered with error ${status}.`;
}

/** Services that are busy say so with these; the request can simply be sent again. */
const RETRY_STATUSES = new Set([429, 502, 503, 529]);
const RETRY_WAITS = [3, 8];

const wait = (seconds: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, seconds * 1000);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    }, { once: true });
  });

/**
 * Sends a request, and sends it again up to twice when the service is busy
 * (429 or 503). Waits as long as the service asks (Retry-After, up to 20 s),
 * otherwise 3 s and then 8 s, and reports the wait through onStatus.
 */
export async function sendWithRetry(send: () => Promise<Response>, service: string, options: Pick<ChatOptions, "abortController" | "onStatus">): Promise<Response> {
  const signal = options.abortController?.signal;
  for (let attempt = 0; ; attempt++) {
    const response = await send();
    if (!RETRY_STATUSES.has(response.status) || attempt >= RETRY_WAITS.length) {
      if (attempt > 0) options.onStatus?.("");
      return response;
    }
    const asked = Number(response.headers.get("retry-after"));
    const seconds = asked > 0 && asked <= 20 ? asked : RETRY_WAITS[attempt];
    await response.body?.cancel().catch(() => {});
    options.onStatus?.(`is waiting: ${service} is busy, trying again in ${seconds} s`);
    await wait(seconds, signal);
  }
}

/**
 * Reads a server-sent event stream, calling onData with each parsed JSON
 * event. onData returns an error message to stop reading.
 */
export async function readEvents(response: Response, onData: (data: any) => string | void): Promise<string | void> {
  const reader = response.body?.getReader();
  if (!reader) return "The service sent no reply stream.";
  const decoder = new TextDecoder();
  let buffer = "";
  const handle = (line: string): string | void => {
    if (!line.startsWith("data:")) return;
    const json = line.slice(5).trim();
    if (!json || json === "[DONE]") return;
    let data: unknown;
    try {
      data = JSON.parse(json);
    } catch {
      return;
    }
    return onData(data);
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const stop = handle(line);
      if (stop) {
        await reader.cancel().catch(() => {});
        return stop;
      }
    }
  }
  return handle(buffer);
}

export const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";
