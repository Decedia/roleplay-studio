// Text formatting utility for roleplay chat messages
// Parses common roleplay text conventions and applies styling

import { matchHtmlAt } from "./html-render";

export type TextSegmentType = 
  | "sfx"           // [SFX: BANG!] - sound effect
  | "action"        // *action* or _action_ - italic
  | "dialogue"      // "speech" - quoted text
  | "thought"       // (thought) or ((thought)) - inner thoughts
  | "narration"     // plain text
  | "bold"          // **bold** or __bold__
  | "ooc"           // ((OOC)) - out of character
  | "code"          // `code` - inline code
  | "codeblock"     // ```code``` - multi-line code block
  | "collapsible"   // <tag>content</tag> - collapsible section
  | "html";         // <div style="...">...</div> - real HTML, rendered by SafeHtml

export interface TextSegment {
  type: TextSegmentType;
  content: string;
  tagName?: string; // For collapsible tags, stores the tag name
  /** For html: a block element (div, table, details) rather than inline (b, span). */
  block?: boolean;
}

/**
 * Parses roleplay text and returns an array of styled segments
 * 
 * Supported formats:
 * - **text** or __text__ → bold
 * - *text* or _text_ → action (italic)
 * - "text" or "text" → dialogue
 * - (text) or ((text)) → thought
 * - ((OOC: text)) → out of character
 * - `text` → inline code
 * - ```code``` → code block
 */
export function parseRoleplayText(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let remaining = text;
  
  // Combined regex pattern for all formats
  // Order matters: more specific patterns first
  const patterns: { regex: RegExp; type: TextSegmentType; wrap?: string }[] = [
    // Collapsible tag with <tag>content</tag> (must come before other patterns)
    { regex: /^<(\w+)>([\s\S]*?)<\/\1>/, type: "collapsible" as TextSegmentType },
    // Multi-line code block with ``` (must come before inline code)
    { regex: /^```(\w*)\n?([\s\S]*?)```/, type: "codeblock" as TextSegmentType },
    // Sound effect [SFX: BANG!]
    { regex: /^\[SFX:\s*([^\]\n]+?)\s*\]/i, type: "sfx" as TextSegmentType },
    // OOC (must come before thought)
    { regex: /^\(\(([^\)]+)\)\)/, type: "ooc" as TextSegmentType },
    // Bold speech **"text"**: still speech, shown bold inside the bubble
    { regex: /^\*\*["“]([^"“”\n*]+?)["”]\*\*/, type: "dialogue" as TextSegmentType, wrap: "**" },
    // Bold with ** or __
    { regex: /^(\*\*|__)([^\*_]+?)\1/, type: "bold" as TextSegmentType },
    // Action with *text* (must have content, not just asterisks)
    { regex: /^\*([^*\n]+?)\*/, type: "action" as TextSegmentType },
    // Action with _text_ (must have content)
    { regex: /^_([^_\n]+?)_/, type: "action" as TextSegmentType },
    // Dialogue with curly quotes “text” or straight quotes "text"
    { regex: /^["“”]([^"“”\n]+?)["“”]/, type: "dialogue" as TextSegmentType },
    // Thought with (text) - single parentheses
    { regex: /^\(([^)\n]+?)\)/, type: "thought" as TextSegmentType },
    // Inline code with backticks
    { regex: /^`([^`\n]+?)`/, type: "code" as TextSegmentType },
  ];
  
  while (remaining.length > 0) {
    let matched = false;

    // Real HTML tags (<div>, <b>, <table>...) come before <custom> collapsible tags.
    const html = remaining[0] === "<" ? matchHtmlAt(remaining) : null;
    if (html) {
      segments.push({ type: "html", content: html.html, tagName: html.tag, block: html.block });
      remaining = remaining.slice(html.html.length);
      continue;
    }
    
    // Try each pattern
    for (const { regex, type, wrap } of patterns) {
      const match = remaining.match(regex);
      if (match) {
        // For collapsible: match[1] is tag name, match[2] is content
        // For codeblock: match[1] is language, match[2] is content
        // For bold and action: match[2] is content
        // For others: match[1] is content
        if (type === "collapsible") {
          segments.push({ type, content: match[2], tagName: match[1] });
        } else {
          const content = type === "codeblock" ? match[2] : (match[2] || match[1]);
          segments.push({ type, content: wrap ? `${wrap}${content}${wrap}` : content });
        }
        remaining = remaining.slice(match[0].length);
        matched = true;
        break;
      }
    }
    
    // If no pattern matched, consume text until next special character or end
    if (!matched) {
      // Find the next special character (including < for tags)
      const nextSpecial = remaining.search(/[\*_"“”\(`<\[]/);
      
      if (nextSpecial === -1) {
        // No more special characters, rest is narration
        if (remaining.length > 0) {
          segments.push({ type: "narration", content: remaining });
        }
        break;
      } else if (nextSpecial === 0) {
        // Special character at start but didn't match any pattern
        // This could be an unclosed format - treat as narration
        segments.push({ type: "narration", content: remaining[0] });
        remaining = remaining.slice(1);
      } else {
        // Add text before special character as narration
        segments.push({ type: "narration", content: remaining.slice(0, nextSpecial) });
        remaining = remaining.slice(nextSpecial);
      }
    }
  }
  
  return mergeAdjacentSegments(segments);
}

/**
 * Merge adjacent segments of the same type
 */
function mergeAdjacentSegments(segments: TextSegment[]): TextSegment[] {
  if (segments.length === 0) return segments;
  
  const merged: TextSegment[] = [];
  let current = segments[0];
  
  for (let i = 1; i < segments.length; i++) {
    if (segments[i].type === current.type && current.type !== "html") {
      current = { ...current, content: current.content + segments[i].content };
    } else {
      merged.push(current);
      current = segments[i];
    }
  }
  
  merged.push(current);
  return merged;
}

/** CSS classes for a segment in plain (non-script) text, such as the Maker chat. */
export function getSegmentClasses(type: TextSegmentType): string {
  const baseClasses = "inline";
  
  switch (type) {
    case "sfx":
      return `${baseClasses} font-mono text-xs font-semibold tracking-[0.14em] uppercase text-pen`;
    case "action":
      return `${baseClasses} italic text-fg-muted`;
    case "dialogue":
      return `${baseClasses} text-fg`;
    case "thought":
      return `${baseClasses} italic text-[#6B4FB3]`;
    case "bold":
      return `${baseClasses} font-semibold text-fg`;
    case "ooc":
      return `${baseClasses} text-fg-soft text-sm bg-sunken px-1.5 py-0.5 rounded`;
    case "code":
      return `${baseClasses} font-mono text-sm bg-sunken px-1.5 py-0.5 rounded text-fg`;
    case "codeblock":
      // Multi-line code block - will be rendered as block element
      return "block font-mono text-sm bg-sunken p-3 rounded-lg text-fg overflow-x-auto whitespace-pre my-2";
    case "collapsible":
      // Collapsible tag - will be rendered as collapsible section
      return "block";
    case "html":
      return "";
    case "narration":
    default:
      return `${baseClasses} text-fg-soft`;
  }
}

/**
 * React component props for formatted text
 */
export interface FormattedTextProps {
  segments: TextSegment[];
}

/**
 * Convert segments to a simple object for rendering
 */
export function formatTextForDisplay(text: string): TextSegment[] {
  return parseRoleplayText(text);
}
