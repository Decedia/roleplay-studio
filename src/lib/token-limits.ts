/**
 * Reply length used when "Use custom output/context sizes" is off.
 *
 * Providers report a model's largest possible reply, and for some models that
 * equals the whole context window (OpenRouter lists GLM with 1,048,576 for
 * both). Asking for that much leaves no room for the prompt, so the provider
 * rejects every request. Roleplay replies never need more than a few thousand
 * tokens, so the automatic size stays well inside the window.
 */
export const AUTO_MAX_OUTPUT_TOKENS = 8192;

export function autoMaxTokens(model?: { max_tokens?: number; context?: number } | null): number {
  const modelMax = model?.max_tokens || 4000;
  const context = model?.context || 128000;
  return Math.max(100, Math.min(modelMax, AUTO_MAX_OUTPUT_TOKENS, Math.floor(context / 4)));
}
