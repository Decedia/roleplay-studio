"use client";

import { Fragment, useMemo, type ReactNode } from "react";
import { parseRoleplayText, type TextSegment } from "@/lib/text-formatter";
import { CollapsibleTagSection } from "./CollapsibleTagSection";

/*
 * Renders roleplay text like a script:
 *   - a paragraph with speech goes under the speaker's name, indented
 *   - a paragraph that is only *action* is a full-width italic stage direction
 *   - anything else is narration (plain prose)
 * Multi-character replies use [[Name]] tag lines; each tagged part gets its
 * own speaker.
 */

export interface SpeakerPart {
  /** Character name, or null for text before the first tag. */
  speaker: string | null;
  text: string;
}

// A line starting with [[Name]], optionally followed by ":" and text.
const TAG_LINE = /^[ \t]*\[\[([^\[\]\n]{1,40})\]\]:?[ \t]*/;

/** Splits a reply into one part per [[Name]] tag line; one untagged part when there are none. */
export function splitSpeakerParts(content: string): SpeakerPart[] {
  const parts: SpeakerPart[] = [];
  let current: SpeakerPart = { speaker: null, text: "" };
  for (const line of content.split("\n")) {
    const match = TAG_LINE.exec(line);
    if (match) {
      if (current.speaker !== null || current.text.trim()) parts.push(current);
      current = { speaker: match[1].trim(), text: line.slice(match[0].length) };
    } else {
      current.text += (current.text ? "\n" : "") + line;
    }
  }
  if (current.speaker !== null || current.text.trim()) parts.push(current);
  return parts.map((p) => ({ ...p, text: p.text.trim() })).filter((p) => p.speaker !== null || p.text);
}

const NARRATOR_NAMES = new Set(["narrator", "narration", "scene"]);

// Dark enough to read as 12px labels on the paper page (4.5:1 or better).
export const SPEAKER_COLORS = ["#B24A1C", "#1F6F6B", "#8A6A12", "#3E7C3A", "#A3376A", "#7A5230"];
export const YOU_COLOR = "#2F5BD3";

/** The main character always gets the first colour; others a stable one from their name. */
/** "Mira" in a [[Mira]] tag is the same person as the card "Mira Vance". */
function isSameCharacter(name: string, mainCharacter: string): boolean {
  const a = name.trim().toLowerCase();
  const b = mainCharacter.trim().toLowerCase();
  return a === b || b.split(/\s+/)[0] === a;
}

export function speakerColor(name: string, mainCharacter?: string): string {
  if (mainCharacter && isSameCharacter(name, mainCharacter)) return SPEAKER_COLORS[0];
  let hash = 0;
  for (const ch of name.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return SPEAKER_COLORS[1 + (hash % (SPEAKER_COLORS.length - 1))];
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
    if (BLOCK_SEGMENTS.has(segment.type)) {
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

function renderInline(segment: TextSegment, key: number, inSpeech: boolean): ReactNode {
  switch (segment.type) {
    case "dialogue":
      return <span key={key} className="text-fg">&ldquo;{segment.content}&rdquo;</span>;
    case "action":
      return <em key={key} className="text-fg-muted">{segment.content}</em>;
    case "thought":
      return <em key={key} className="text-[#6B4FB3]">{segment.content}</em>;
    case "bold":
      return <strong key={key} className="font-semibold text-fg">{segment.content}</strong>;
    case "sfx":
      return (
        <span key={key} className="font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-pen border border-[#EBC3BE] rounded-md px-1.5 py-0.5 align-[2px] not-italic">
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
    default:
      // Plain text inside a speech paragraph ("she says") is quieter than the speech.
      return <span key={key} className={inSpeech ? "text-fg-muted" : undefined}>{segment.content}</span>;
  }
}

function SpeakerName({ name, color, you }: { name: string; color: string; you?: boolean }) {
  return (
    <div className="font-mono text-xs font-semibold uppercase tracking-[0.12em]" style={{ color }}>
      {name}
      {you && <span className="opacity-80"> · you</span>}
    </div>
  );
}

interface ScriptTextProps {
  content: string;
  /** Who is speaking when the text has no [[Name]] tags. */
  speaker?: string;
  /** Name of the card's character, so it always gets the first colour. */
  mainCharacter?: string;
  /** True for the player's own turn: the name goes once on top, not above each speech. */
  isUser?: boolean;
  /** Show a blinking pen at the end while a reply streams in. */
  streaming?: boolean;
}

export function ScriptText({ content, speaker, mainCharacter, isUser, streaming }: ScriptTextProps) {
  const parts = useMemo(() => splitSpeakerParts(content), [content]);
  const blocksByPart = useMemo(() => parts.map((p) => scriptBlocks(p.text)), [parts]);

  return (
    <div className="flex flex-col gap-3.5 font-story">
      {isUser && speaker && <SpeakerName name={speaker} color={YOU_COLOR} you />}
      {parts.map((part, partIndex) => {
        const tagged = part.speaker !== null;
        const narrator = tagged && NARRATOR_NAMES.has(part.speaker!.toLowerCase());
        const name = tagged ? (narrator ? null : part.speaker) : speaker ?? null;
        const color = isUser ? YOU_COLOR : name ? speakerColor(name, mainCharacter) : "#4A4A52";
        let lastWasSpeech = false;
        return (
          <Fragment key={partIndex}>
            {blocksByPart[partIndex].map((block, i) => {
              const isLast = streaming && partIndex === parts.length - 1 && i === blocksByPart[partIndex].length - 1;
              const pen = isLast ? <span className="inline-block w-0.5 h-5 ml-0.5 align-[-3px] bg-pen animate-pulse" /> : null;
              if (block.kind === "block") {
                lastWasSpeech = false;
                return block.segment.type === "collapsible" ? (
                  <CollapsibleTagSection key={i} tagName={block.segment.tagName || "tag"} content={block.segment.content} />
                ) : (
                  <pre key={i} className="font-mono text-sm bg-sunken rounded-xl p-3 overflow-x-auto whitespace-pre">
                    <code>{block.segment.content}</code>
                  </pre>
                );
              }
              if (block.kind === "speech") {
                const showName = !!name && !isUser && !lastWasSpeech;
                lastWasSpeech = true;
                return (
                  <div key={i} className="flex flex-col gap-0.5">
                    {showName && <SpeakerName name={name!} color={color} you={isUser} />}
                    <p className="m-0 pl-5 sm:pl-6 text-[18px] leading-[1.55] whitespace-pre-wrap break-words">
                      {block.segments.map((s, k) => renderInline(s, k, true))}
                      {pen}
                    </p>
                  </div>
                );
              }
              lastWasSpeech = false;
              return (
                <p
                  key={i}
                  className={`m-0 whitespace-pre-wrap break-words ${
                    block.kind === "action"
                      ? "italic text-[16px] leading-[1.55] text-fg-muted"
                      : "text-[17px] leading-[1.6] text-[#2A2A30]"
                  }`}
                >
                  {block.segments.map((s, k) => renderInline(s, k, false))}
                  {pen}
                </p>
              );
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
