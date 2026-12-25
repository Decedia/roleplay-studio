// Which Cloudflare Workers AI models the free plan can use. Cloudflare's model
// list doesn't say; a paid-only model answers 403 "not available on the Workers
// Free plan". So the app starts from the models known to need Workers Paid and
// remembers any other model that answers that way.

/** Large models Cloudflare documents as "Paid access required" (GLM 5, DeepSeek V4, Kimi K2). */
const KNOWN_PAID = /\/(glm-5|deepseek-v4|kimi-k2)/i;

/** True for a model the Workers Free plan can't run. Names without @cf/ or @hf/ are third-party, billed models. */
export function cloudflarePaidOnly(id: string, learned: readonly string[] = []): boolean {
  return !/^@(cf|hf)\//i.test(id) || KNOWN_PAID.test(id) || learned.includes(id);
}

const LEARNED_KEY = "chat_cf_paid_models";

export function learnedPaidModels(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(LEARNED_KEY) || "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Remembers a model that answered "not available on the Workers Free plan". */
export function rememberPaidModel(id: string) {
  const list = learnedPaidModels();
  if (list.includes(id)) return;
  try {
    localStorage.setItem(LEARNED_KEY, JSON.stringify([...list, id]));
  } catch {
    // storage full: the model just stays listed as free
  }
}

/** The error text for a model the user's plan doesn't include. */
export const PLAN_LIMIT = /free plan|paid plan|upgrade (your|to a) plan|not available on (the|your)\b.*plan|requires a paid/i;
