/*
 * Turns a provider's error text into a short line for under the player's
 * message and a plain explanation for the "Why?" sheet. The raw text is kept
 * for the details box.
 */

export interface ReplyErrorText {
  /** A few words: "Model is busy". */
  short: string;
  /** One or two sentences on what happened and what to do. */
  long: string;
  /** What helps most, so the sheet can put that button first. */
  fix: "retry" | "model" | "key" | "edit";
}

const RULES: { test: RegExp; text: ReplyErrorText }[] = [
  {
    test: /on your plan|free plan|paid plan|upgrade (your|to a) plan|requires a paid/i,
    text: { short: "Not on your plan", long: "This service doesn't let your plan use this model. Pick another model, or upgrade your plan with the service.", fix: "model" },
  },
  {
    test: /\b(401|403)\b|api key|invalid.*key|unauthori[sz]ed|permission denied|forbidden|add your .* key/i,
    text: { short: "Key not accepted", long: "The service didn't accept your API key. Check it in Settings, Connection, or make a new one.", fix: "key" },
  },
  {
    test: /\b(429|503|529)\b|rate.?limit|too many requests|overloaded|busy|capacity|try again later|unavailable/i,
    text: { short: "Model is busy", long: "The model is busy right now. Your line is saved. Try again in a minute, or pick another model.", fix: "retry" },
  },
  {
    test: /\b402\b|credit|quota|billing|insufficient|payment required/i,
    text: { short: "Out of credits", long: "This service says you've used up your credits or quota. Pick a free model, or add credits with the provider.", fix: "model" },
  },
  {
    test: /\b404\b|model.*(not found|does not exist|not available|unknown)|no endpoints/i,
    text: { short: "Model not found", long: "The service doesn't have this model any more, or not for your key. Pick another model.", fix: "model" },
  },
  {
    test: /context|too long|maximum.*tokens|token limit|too many tokens/i,
    text: { short: "Story too long for this model", long: "The story plus instructions is longer than this model can read. Lower Memory in Settings, Writing, or pick a model with a longer memory.", fix: "model" },
  },
  {
    test: /safety|blocked|prohibited|content policy|moderation|flagged|empty reply|recitation/i,
    text: { short: "Reply was blocked", long: "The model's safety filter stopped this reply. Try again, or change your last line.", fix: "edit" },
  },
  {
    test: /timeout|timed out|failed to fetch|network|ECONN|fetch failed|load failed/i,
    text: { short: "Couldn't reach the service", long: "The service didn't answer. Check your connection and try again.", fix: "retry" },
  },
];

export function explainReplyError(raw: string): ReplyErrorText {
  for (const rule of RULES) if (rule.test.test(raw)) return rule.text;
  return { short: "No reply", long: "Something went wrong getting the reply. Your line is saved, so you can try again.", fix: "retry" };
}
