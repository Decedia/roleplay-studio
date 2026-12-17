/**
 * Reply and memory sizes when the user hasn't typed their own numbers.
 *
 * Providers report a model's largest possible reply, and for some models that
 * equals the whole context window (OpenRouter lists GLM with 1,048,576 for
 * both). Asking for that much leaves no room for the prompt, so the provider
 * rejects every request. Replies therefore stay well inside the window.
 */
export const AUTO_MAX_OUTPUT_TOKENS = 8192;

export type ReplyLength = "short" | "medium" | "long";

/** Largest reply asked for at each length. The story style decides the usual length; this is the cap. */
export const REPLY_LENGTH_CAPS: Record<ReplyLength, number> = {
  short: 1200,
  medium: AUTO_MAX_OUTPUT_TOKENS,
  long: 16384,
};

type ModelLimits = { max_tokens?: number; context?: number } | null | undefined;

export function autoMaxTokens(model?: ModelLimits, length: ReplyLength = "medium"): number {
  const modelMax = model?.max_tokens || 4000;
  const context = model?.context || 128000;
  return Math.max(100, Math.min(modelMax, REPLY_LENGTH_CAPS[length], Math.floor(context / 4)));
}

interface SizeSettings {
  useCustomSize: boolean;
  replyLength?: ReplyLength;
  memoryWindow?: number;
  maxTokens: number;
  maxContextTokens: number;
}

/**
 * Reply cap and memory window for a model. Custom sizes are the user's own
 * numbers and never change with the model.
 */
export function limitsForModel(settings: SizeSettings, model?: ModelLimits): { maxTokens: number; maxContextTokens: number } {
  if (settings.useCustomSize) {
    return { maxTokens: settings.maxTokens, maxContextTokens: settings.maxContextTokens };
  }
  const context = model?.context || 128000;
  return {
    maxTokens: autoMaxTokens(model, settings.replyLength),
    maxContextTokens: settings.memoryWindow ? Math.min(settings.memoryWindow, context) : context,
  };
}
