"use client";

import { Fragment, useMemo, type CSSProperties, type ReactNode } from "react";
import { parseRoleplayText, type TextSegment } from "@/lib/text-formatter";
import { SafeHtml, richInline } from "@/lib/html-render";
import { CollapsibleTagSection } from "./CollapsibleTagSection";

/*
 * Renders roleplay text so each kind reads differently:
 *   - spoken words: a bubble tinted with the speaker's colour
 *   - *actions* and thoughts: grey (thoughts purple) italic lines
 *   - narration: plain prose
 * Multi-character replies use [[Name]] tag lines; each tagged part gets its
 * own speaker.
 */

export interface SpeakerPart {
  /** Character name, or null for text before the first tag. */
  speaker: string | null;
  text: string;
  /** Set on a part that is only a story moment line ([Enter: …] etc.). */
  moment?: StoryMoment;
}

/** Someone enters, changes how they look, or comes back: drawn as a card. */
export interface StoryMoment {
  kind: "enter" | "look" | "return";
  name: string;
  /** Short description of how they look; empty for most returns. */
  looks: string;
}

// [Enter: Mira | silver braid], [Look: Mira | soaked cloak], [Return: Corin], alone on a line.
const MOMENT_LINE = /^[ \t]*\[(enter|enters|look|new look|return|returns|back):[ \t]*([^|\[\]\n]{1,40}?)[ \t]*(?:\|[ \t]*([^\[\]\n]*?))?[ \t]*\][ \t]*$/i;

/** Reads a story moment line, or null when the line is anything else. */
export function parseMoment(line: string): StoryMoment | null {
  const m = MOMENT_LINE.exec(line);
  if (!m) return null;
  const word = m[1].toLowerCase();
  const kind = word.startsWith("enter") ? "enter" : word.includes("look") ? "look" : "return";
  const name = m[2].replace(/[*"]/g, "").trim();
  return name ? { kind, name, looks: (m[3] ?? "").trim() } : null;
}

// A line starting with [[Name]], optionally followed by ":" and text.
const TAG_LINE = /^[ \t]*\[\[([^\[\]\n]{1,40})\]\]:?[ \t]*/;

/** Splits a reply into one part per [[Name]] tag line; one untagged part when there are none. */
export function splitSpeakerParts(content: string): SpeakerPart[] {
  const parts: SpeakerPart[] = [];
  let current: SpeakerPart = { speaker: null, text: "" };
  for (const line of content.split("\n")) {
    const moment = parseMoment(line);
    if (moment) {
      // The moment is its own part; the tag comes right before that person's part.
      if (current.speaker !== null || current.text.trim()) parts.push(current);
      parts.push({ speaker: null, text: "", moment });
      current = { speaker: moment.name, text: "" };
      continue;
    }
    const match = TAG_LINE.exec(line);
    if (match) {
      if (current.speaker !== null || current.text.trim()) parts.push(current);
      current = { speaker: match[1].trim(), text: line.slice(match[0].length) };
    } else {
      current.text += (current.text ? "\n" : "") + line;
    }
  }
  if (current.speaker !== null || current.text.trim()) parts.push(current);
  return parts.map((p) => ({ ...p, text: p.text.trim() })).filter((p) => p.moment || p.speaker !== null || p.text);
}

const NARRATOR_NAMES = new Set(["narrator", "narration", "scene"]);

// Solid fills behind white initials; the same in every theme.
export const SPEAKER_SOLID = ["#B24A1C", "#1F6F6B", "#8A6A12", "#3E7C3A", "#A3376A", "#7A5230"];
// Text colours: --speaker-n in globals.css, lighter on dark themes so labels stay readable.
export const SPEAKER_COLORS = SPEAKER_SOLID.map((_, i) => `var(--speaker-${i + 1})`);
export const YOU_COLOR = "var(--color-you)";

/** The main character always gets the first colour; others a stable one from their name. */
/** "Mira" in a [[Mira]] tag is the same person as the card "Mira Vance". */
function isSameCharacter(name: string, mainCharacter: string): boolean {
  const a = name.trim().toLowerCase();
  const b = mainCharacter.trim().toLowerCase();
  return a === b || b.split(/\s+/)[0] === a;
}

function speakerIndex(name: string, mainCharacter?: string): number {
  if (mainCharacter && isSameCharacter(name, mainCharacter)) return 0;
  let hash = 0;
  for (const ch of name.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return 1 + (hash % (SPEAKER_SOLID.length - 1));
}

/** Text colour for a speaker (a CSS var, follows the theme). */
export function speakerColor(name: string, mainCharacter?: string): string {
  return SPEAKER_COLORS[speakerIndex(name, mainCharacter)];
}

/** Solid fill for a speaker's initial circle. */
export function speakerSolid(name: string, mainCharacter?: string): string {
  return SPEAKER_SOLID[speakerIndex(name, mainCharacter)];
}

type Block =
  | { kind: "speech" | "action" | "narration"; segments: TextSegment[] }
  | { kind: "block"; segment: TextSegment };

const BLOCK_SEGMENTS = new Set<TextSegment["type"]>(["codeblock", "collapsible"]);
const SPEECH_SEGMENTS = new Set<TextSegment["type"]>(["dialogue", "thought"]);

/** Groups parsed segments into paragraphs, then labels each paragraph. */
export function scriptBlocks(text: string): Block[] {
  const paragraphs: TextSegment[][] = [[]];
  const blocks: Block[] = [];
  const flush = () => {
    for (const para of paragraphs.splice(0)) {
      const visible = para.filter((s) => s.content.trim() || s.type === "sfx");
      if (visible.length === 0) continue;
      const kind = visible.some((s) => SPEECH_SEGMENTS.has(s.type))
        ? "speech"
        : visible.every((s) => s.type === "action")
          ? "action"
          : "narration";
      blocks.push({ kind, segments: trimEnds(para) });
    }
    paragraphs.push([]);
  };
  for (const segment of parseRoleplayText(text)) {
    if (BLOCK_SEGMENTS.has(segment.type) || (segment.type === "html" && segment.block)) {
      flush();
      blocks.push({ kind: "block", segment });
      continue;
    }
    if (segment.type !== "narration" || !segment.content.includes("\n")) {
      paragraphs[paragraphs.length - 1].push(segment);
      continue;
    }
    // Narration may hold paragraph breaks: split there.
    const pieces = segment.content.split(/\n+/);
    pieces.forEach((piece, i) => {
      if (i > 0) paragraphs.push([]);
      if (piece) paragraphs[paragraphs.length - 1].push({ type: "narration", content: piece });
    });
  }
  flush();
  return blocks;
}

function trimEnds(segments: TextSegment[]): TextSegment[] {
  const out = segments.map((s) => ({ ...s }));
  if (out[0]?.type === "narration") out[0].content = out[0].content.replace(/^\s+/, "");
  const last = out[out.length - 1];
  if (last?.type === "narration") last.content = last.content.replace(/\s+$/, "");
  return out.filter((s) => s.content || s.type === "sfx");
}

/** Spoken words with **bold** and *stress* drawn, instead of showing the stars. */
function speechInline(text: string): ReactNode {
  if (!text.includes("*")) return richInline(text);
  return text.split(/(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*)/).map((piece, i) =>
    piece.length > 4 && piece.startsWith("**") && piece.endsWith("**") ? (
      <strong key={i} className="font-semibold">{richInline(piece.slice(2, -2))}</strong>
    ) : piece.length > 2 && piece.startsWith("*") && piece.endsWith("*") ? (
      <em key={i}>{richInline(piece.slice(1, -1))}</em>
    ) : (
      <Fragment key={i}>{richInline(piece)}</Fragment>
    )
  );
}

function renderInline(segment: TextSegment, key: number, inSpeech: boolean): ReactNode {
  switch (segment.type) {
    case "dialogue":
      return <span key={key} className="story-dialogue">&ldquo;{speechInline(segment.content)}&rdquo;</span>;
    case "action":
      return <em key={key} className="story-action">{richInline(segment.content)}</em>;
    case "thought":
      return <em key={key} className="text-aside">{richInline(segment.content)}</em>;
    case "bold":
      return <strong key={key} className="font-semibold text-fg">{richInline(segment.content)}</strong>;
    case "sfx":
      return (
        <span key={key} className="font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-pen border border-pen-line rounded-md px-1.5 py-0.5 align-[2px] not-italic">
          {segment.content}
        </span>
      );
    case "ooc":
      return (
        <span key={key} className="font-sans text-sm text-fg-soft bg-sunken rounded px-1.5 py-0.5 not-italic">
          (({segment.content}))
        </span>
      );
    case "code":
      return <code key={key} className="font-mono text-[0.85em] bg-sunken rounded px-1">{segment.content}</code>;
    case "html":
      return <SafeHtml key={key} html={segment.content} />;
    default:
      // Plain text inside a speech paragraph ("she says") is quieter than the speech.
      return <span key={key} className={inSpeech ? "text-fg-muted" : undefined}>{segment.content}</span>;
  }
}

/** Who speaks a part: its [[Name]] tag, nobody for the narrator, else the reply's speaker. */
function nameOf(part: SpeakerPart, speaker?: string): string | null {
  if (part.speaker === null) return speaker ?? null;
  return NARRATOR_NAMES.has(part.speaker.toLowerCase()) ? null : part.speaker;
}

/** A speech paragraph split into the text before the first line, the spoken words, and what follows. */
function splitSpeech(segments: TextSegment[]) {
  const first = segments.findIndex((s) => s.type === "dialogue");
  const lead = first > 0 ? segments.slice(0, first) : [];
  const rest = first < 0 ? segments : segments.slice(first);
  // "Midnight is generous," he says -> each spoken piece ends with a full stop.
  const said = rest
    .filter((s) => s.type === "dialogue")
    .map((s) => s.content.trim().replace(/,$/, "."))
    .join(" ");
  const after = rest.filter((s) => s.type !== "dialogue");
  return { lead: tidyLine(lead), said, after: tidyLine(after) };
}

/** Drops the joins left over from cutting the quotes out (", she says") and starts with a capital. */
function tidyLine(segments: TextSegment[]): TextSegment[] {
  const out = segments.map((s) => ({ ...s })).filter((s) => s.content.trim() || s.type === "sfx");
  if (out[0]) {
    const text = out[0].content.replace(/^[\s,.;:\u2014\u2013-]+/, "");
    out[0].content = text.charAt(0).toUpperCase() + text.slice(1);
  }
  const last = out[out.length - 1];
  if (last) last.content = last.content.replace(/\s+$/, "");
  return out.filter((s) => s.content || s.type === "sfx");
}

function Bubble({ name, color, text, pen }: { name: string | null; color: string; text: string; pen: ReactNode }) {
  return (
    <div
      className="bubble bubble-char story-dialogue self-start max-w-[88%] text-[18px] leading-[1.45] whitespace-pre-wrap break-words"
      style={{ "--spk": color } as CSSProperties}
    >
      {name && <div className="font-sans text-[12px] font-semibold mb-0.5" style={{ color }}>{name}</div>}
      {speechInline(text)}
      {pen}
    </div>
  );
}

/** The player's turn: one bubble on the right, actions in italics inside it. */
function YouBubble({ content, pen }: { content: string; pen: ReactNode }) {
  const blocks = scriptBlocks(content);
  return (
    <div className="bubble bubble-you self-end max-w-[88%] text-[17px] leading-[1.5] flex flex-col gap-2 break-words">
      {blocks.map((block, i) =>
        block.kind === "block" ? (
          block.segment.type === "html" ? (
            <SafeHtml key={i} html={block.segment.content} block />
          ) : (
            <pre key={i} className="font-mono text-sm whitespace-pre-wrap m-0">{block.segment.content}</pre>
          )
        ) : (
          <p key={i} className="m-0 whitespace-pre-wrap">
            {block.segments.map((s, k) =>
              s.type === "dialogue" ? <span key={k}>&ldquo;{speechInline(s.content)}&rdquo;</span>
              : s.type === "action" || s.type === "thought" ? <em key={k} className="opacity-85">{richInline(s.content)}</em>
              : s.type === "bold" ? <strong key={k}>{s.content}</strong>
              : s.type === "html" ? <SafeHtml key={k} html={s.content} />
              : <span key={k}>{s.content}</span>
            )}
            {i === blocks.length - 1 && pen}
          </p>
        )
      )}
    </div>
  );
}

interface ScriptTextProps {
  content: string;
  /** Who is speaking when the text has no [[Name]] tags. */
  speaker?: string;
  /** Name of the card's character, so it always gets the first colour. */
  mainCharacter?: string;
  /** True for the player's own turn: one bubble on the right. */
  isUser?: boolean;
  /** Show a blinking pen at the end while a reply streams in. */
  streaming?: boolean;
  /** Draws [Enter: …], [Look: …] and [Return: …] lines; a plain label when absent. */
  renderMoment?: (moment: StoryMoment) => ReactNode;
}

/*
 * Spoken words go in a bubble tinted with the speaker's colour; the name sits
 * in the first bubble and again only when someone else speaks. Actions are
 * grey italic lines and narration plain lines between the bubbles.
 */
export function ScriptText({ content, speaker, mainCharacter, isUser, streaming, renderMoment }: ScriptTextProps) {
  const parts = useMemo(() => splitSpeakerParts(content), [content]);
  const blocksByPart = useMemo(() => parts.map((p) => scriptBlocks(p.text)), [parts]);
  // Bubbles that carry the name: the first one, then each time the speaker changes.
  const named = useMemo(() => {
    const keys = new Set<string>();
    let last: string | null | undefined;
    parts.forEach((part, p) => {
      // A bubble right after a moment card names its speaker again.
      if (part.moment) {
        last = undefined;
        return;
      }
      const name = nameOf(part, speaker);
      blocksByPart[p].forEach((block, b) => {
        if (block.kind !== "speech" || !block.segments.some((s) => s.type === "dialogue")) return;
        if (name !== last) keys.add(`${p}:${b}`);
        last = name;
      });
    });
    return keys;
  }, [parts, blocksByPart, speaker]);
  const penMark = <span className="inline-block w-0.5 h-5 ml-0.5 align-[-3px] bg-current animate-pulse" />;

  if (isUser) {
    const blocks = scriptBlocks(content);
    const marked = blocks.some((b) => b.kind === "block" || b.segments.some((seg) => seg.type !== "narration"));
    // Plain text with no marks reads as something said: one bubble, as before.
    if (!marked) {
      return (
        <div className="story-text flex flex-col font-story">
          <YouBubble content={content} pen={streaming ? penMark : null} />
        </div>
      );
    }
    // Marked text is laid out like a reply, on the right: speech in bubbles,
    // actions and narration as lines between them.
    const youLine = (segments: TextSegment[], key: string, quiet: boolean) => (
      <p
        key={key}
        className={`m-0 self-end max-w-[88%] text-right whitespace-pre-wrap break-words ${quiet ? "italic text-[16px] leading-[1.55] story-action" : "text-[17px] leading-[1.6] text-ink"}`}
      >
        {segments.map((seg, k) => renderInline(seg, k, false))}
      </p>
    );
    return (
      <div className="story-text flex flex-col gap-2 font-story">
        {blocks.map((block, i) => {
          if (block.kind === "block") {
            return block.segment.type === "html" ? <SafeHtml key={i} html={block.segment.content} block /> : (
              <pre key={i} className="self-end font-mono text-sm bg-sunken rounded-xl p-3 overflow-x-auto whitespace-pre"><code>{block.segment.content}</code></pre>
            );
          }
          if (block.kind === "speech" && block.segments.some((seg) => seg.type === "dialogue")) {
            const { lead, said, after } = splitSpeech(block.segments);
            return (
              <Fragment key={i}>
                {lead.length > 0 && youLine(lead, `${i}l`, true)}
                <div className="bubble bubble-you self-end max-w-[88%] text-[17px] leading-[1.5] whitespace-pre-wrap break-words">{speechInline(said)}</div>
                {after.length > 0 && youLine(after, `${i}a`, true)}
              </Fragment>
            );
          }
          return youLine(block.segments, String(i), block.kind !== "narration");
        })}
      </div>
    );
  }

  const line = (segments: TextSegment[], key: string, quiet: boolean, pen: ReactNode) => (
    <p
      key={key}
      className={`m-0 whitespace-pre-wrap break-words ${quiet ? "italic text-[16px] leading-[1.55] story-action" : "text-[17px] leading-[1.6] text-ink"}`}
    >
      {segments.map((s, k) => renderInline(s, k, false))}
      {pen}
    </p>
  );

  return (
    <div className="story-text flex flex-col gap-3 font-story">
      {parts.map((part, partIndex) => {
        if (part.moment) {
          return (
            <Fragment key={partIndex}>
              {renderMoment ? renderMoment(part.moment) : (
                <p className="m-0 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-muted">
                  {part.moment.kind === "enter" ? "Enters" : part.moment.kind === "look" ? "New look" : "Back"} · {part.moment.name}
                  {part.moment.looks && <span className="block mt-1 font-story normal-case tracking-normal text-[15px] font-normal italic">{part.moment.looks}</span>}
                </p>
              )}
            </Fragment>
          );
        }
        const name = nameOf(part, speaker);
        const color = name ? speakerColor(name, mainCharacter) : "var(--color-fg-muted)";
        const blocks = blocksByPart[partIndex];
        return (
          <Fragment key={partIndex}>
            {blocks.map((block, i) => {
              const isLast = streaming && partIndex === parts.length - 1 && i === blocks.length - 1;
              const pen = isLast ? penMark : null;
              if (block.kind === "block") {
                if (block.segment.type === "html") return <SafeHtml key={i} html={block.segment.content} block />;
                return block.segment.type === "collapsible" ? (
                  <CollapsibleTagSection key={i} tagName={block.segment.tagName || "tag"} content={block.segment.content} />
                ) : (
                  <pre key={i} className="font-mono text-sm bg-sunken rounded-xl p-3 overflow-x-auto whitespace-pre">
                    <code>{block.segment.content}</code>
                  </pre>
                );
              }
              if (block.kind === "speech" && block.segments.some((s) => s.type === "dialogue")) {
                const { lead, said, after } = splitSpeech(block.segments);
                const showName = named.has(`${partIndex}:${i}`) ? name : null;
                return (
                  <Fragment key={i}>
                    {lead.length > 0 && line(lead, `${i}l`, true, null)}
                    <Bubble name={showName} color={color} text={said} pen={after.length ? null : pen} />
                    {after.length > 0 && line(after, `${i}a`, true, pen)}
                  </Fragment>
                );
              }
              // A paragraph that is only a thought, or only actions, is a quiet line.
              return line(block.segments, String(i), block.kind !== "narration", pen);
            })}
          </Fragment>
        );
      })}
    </div>
  );
}

export function hasSpeakerTags(content: string): boolean {
  return content.split("\n").some((line) => TAG_LINE.test(line));
}
