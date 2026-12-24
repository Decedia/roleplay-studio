// Finds and reads the character card JSON in a Maker reply. Models often break
// strict JSON: no code fence, raw line breaks inside strings, trailing commas,
// or a reply cut off by the length limit. This reads all of those, and says
// whether the card came out whole.

export interface CardFound {
  data: Record<string, unknown>;
  /** False when the reply stopped before the card's JSON was closed. */
  complete: boolean;
  /** The reply with the card's block taken out. */
  text: string;
}

/** Where a card starts in a reply (a ```json fence or a bare object with "name"), or -1. */
export function cardStart(content: string): number {
  const fence = content.search(/```(?:json|JSON)?\s*\n?\s*\{/);
  const bare = content.search(/\{\s*"(?:name|spec|data)"\s*:/);
  if (fence < 0) return bare;
  if (bare < 0) return fence;
  return Math.min(fence, bare);
}

interface Candidate {
  raw: string;
  start: number;
  end: number;
  closed: boolean;
}

function candidates(content: string): Candidate[] {
  const out: Candidate[] = [];
  const fence = /```(?:json|JSON)?[^\S\n]*\n?/g;
  let m: RegExpExecArray | null;
  while ((m = fence.exec(content))) {
    const bodyStart = m.index + m[0].length;
    const close = content.indexOf("```", bodyStart);
    const body = content.slice(bodyStart, close < 0 ? undefined : close);
    if (body.trimStart().startsWith("{")) {
      out.push({ raw: body, start: m.index, end: close < 0 ? content.length : close + 3, closed: close >= 0 });
    }
    if (close < 0) break;
    fence.lastIndex = close + 3;
  }
  if (out.length === 0) {
    const bare = content.search(/\{\s*"(?:name|spec|data)"\s*:/);
    if (bare >= 0) out.push({ raw: content.slice(bare), start: bare, end: content.length, closed: true });
  }
  return out.reverse(); // the newest card wins
}

/**
 * Makes model JSON parseable: escapes raw control characters inside strings,
 * drops trailing commas, and closes whatever a cut-off reply left open.
 * Returns the fixed text and whether anything had to be closed.
 */
export function repairJson(raw: string): { text: string; truncated: boolean; end: number } {
  let out = "";
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  let started = false;
  let endedAt = -1;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (!started) {
      if (ch !== "{") continue;
      started = true;
    }
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === "\\") {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === "\n") out += "\\n";
      else if (ch === "\r") continue;
      else if (ch === "\t") out += "\\t";
      else out += ch;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === "{" || ch === "[") {
      stack.push(ch === "{" ? "}" : "]");
      out += ch;
    } else if (ch === "}" || ch === "]") {
      out = out.replace(/,\s*$/, "");
      stack.pop();
      out += ch;
      if (stack.length === 0) {
        endedAt = i;
        break;
      }
    } else out += ch;
  }
  const truncated = endedAt < 0;
  if (truncated) {
    if (escaped) out = out.slice(0, -1);
    if (inString) out += '"';
    // Drop a half-written pair: a dangling key, colon or comma.
    out = out.replace(/\s+$/, "");
    out = out.replace(/,\s*"(?:[^"\\]|\\.)*"\s*$/, "").replace(/\{\s*"(?:[^"\\]|\\.)*"\s*$/, "{");
    out = out.replace(/,\s*"(?:[^"\\]|\\.)*"\s*:\s*$/, "").replace(/:\s*$/, ": null").replace(/,\s*$/, "");
    while (stack.length) out += stack.pop();
  }
  return { text: out, truncated, end: truncated ? raw.length : endedAt + 1 };
}

function tryParse(text: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The newest card in a reply, read as leniently as possible. */
export function findCard(content: string): CardFound | null {
  for (const c of candidates(content)) {
    const strict = c.closed ? tryParse(c.raw.trim()) : null;
    let data = strict;
    let complete = Boolean(strict);
    if (!data) {
      const fixed = repairJson(c.raw);
      data = tryParse(fixed.text);
      complete = Boolean(data) && !fixed.truncated && c.closed;
    }
    if (!data) continue;
    // A bare object (no fence) ends where its braces close, not at the end of the reply.
    const end = c.end === content.length && !content.slice(c.start).startsWith("```") ? c.start + repairJson(c.raw).end : c.end;
    const card = data.spec === "chara_card_v2" && data.data && typeof data.data === "object" ? (data.data as Record<string, unknown>) : data;
    if (typeof card.name !== "string" || !card.name.trim()) continue;
    const text = (content.slice(0, c.start) + content.slice(end)).trim();
    return { data: card, complete, text };
  }
  return null;
}

/** Joins a cut-off reply and the model's continuation, dropping a restarted card. */
export function joinContinuation(partial: string, more: string): string {
  const restart = cardStart(more);
  // The model started the card over instead of continuing it.
  if (restart >= 0 && restart < 40) return partial.slice(0, cardStart(partial)) + more.slice(restart);
  return partial + more.replace(/^```(?:json)?\s*\n?/, "");
}
