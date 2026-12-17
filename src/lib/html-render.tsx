import { createElement, Fragment, type CSSProperties, type ReactNode } from "react";

/*
 * Safe rendering of the HTML some models put in replies (status boxes,
 * coloured text, tables, <details> panels).
 *
 * Nothing here goes through innerHTML: the text is tokenised into a small
 * tree and rebuilt with React elements. Only allowlisted tags, attributes and
 * CSS properties survive, so a reply cannot run script, load remote files or
 * cover the page (API keys live in localStorage on this origin).
 */

type HtmlNode =
  | { kind: "text"; text: string }
  | { kind: "el"; tag: string; attrs: Record<string, string>; children: HtmlNode[] };

/** Tags drawn as blocks: a reply paragraph ends before them. */
export const BLOCK_HTML_TAGS = new Set([
  "div", "p", "table", "thead", "tbody", "tfoot", "tr", "td", "th", "caption",
  "details", "summary", "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6",
  "blockquote", "center", "pre", "hr", "section", "article", "header", "footer", "aside", "figure", "figcaption",
]);

const INLINE_HTML_TAGS = new Set([
  "span", "b", "i", "u", "s", "strong", "em", "font", "small", "big", "mark", "sup", "sub",
  "br", "code", "kbd", "abbr", "del", "ins", "q", "cite",
]);

/** Every tag that is rendered as HTML. Other <tags> stay collapsible sections. */
export const HTML_TAGS = new Set([...BLOCK_HTML_TAGS, ...INLINE_HTML_TAGS]);

const VOID_TAGS = new Set(["br", "hr", "img", "input", "meta", "link", "source", "wbr", "col", "area", "embed"]);

/** Dropped together with everything inside them. */
export const DROP_WITH_CONTENT = new Set([
  "script", "style", "iframe", "object", "embed", "svg", "math", "noscript", "template",
  "textarea", "select", "button", "form", "audio", "video", "canvas", "head", "title",
]);

/** Tags whose own name is different in the output. */
const RENAMED: Record<string, string> = { font: "span", center: "div", big: "span" };

const SAFE_ATTRS = new Set(["style", "title", "colspan", "rowspan", "align", "color", "open", "start"]);

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: "\u00a0",
  mdash: "\u2014", ndash: "\u2013", hellip: "\u2026", copy: "\u00a9", hearts: "\u2665", middot: "\u00b7", bull: "\u2022",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

const TAG_TOKEN = /<!--[\s\S]*?(?:-->|$)|<\/\s*([a-zA-Z][a-zA-Z0-9-]*)\s*>|<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>=`]+))?)*)\s*(\/?)>/g;
const ATTR_TOKEN = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=`]+)))?/g;

function parseAttrs(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of source.matchAll(ATTR_TOKEN)) {
    const name = m[1].toLowerCase();
    if (!SAFE_ATTRS.has(name)) continue;
    attrs[name] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

/** Tolerant parse: unclosed tags close at the end, stray closing tags are ignored. */
export function parseHtml(source: string): HtmlNode[] {
  const root: HtmlNode = { kind: "el", tag: "#root", attrs: {}, children: [] };
  const stack: Extract<HtmlNode, { kind: "el" }>[] = [root as Extract<HtmlNode, { kind: "el" }>];
  let dropping: string | null = null;
  let dropDepth = 0;
  let last = 0;
  const top = () => stack[stack.length - 1];
  const addText = (text: string) => {
    if (!text || dropping) return;
    top().children.push({ kind: "text", text: decodeEntities(text) });
  };

  for (const m of source.matchAll(TAG_TOKEN)) {
    addText(source.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[0].startsWith("<!--")) continue;
    const closing = m[1]?.toLowerCase();
    const opening = m[2]?.toLowerCase();

    if (dropping) {
      if (opening === dropping && !m[4]) dropDepth++;
      if (closing === dropping && --dropDepth === 0) dropping = null;
      continue;
    }
    if (opening) {
      if (DROP_WITH_CONTENT.has(opening)) {
        if (!m[4] && !VOID_TAGS.has(opening)) {
          dropping = opening;
          dropDepth = 1;
        }
        continue;
      }
      const el: Extract<HtmlNode, { kind: "el" }> = { kind: "el", tag: opening, attrs: parseAttrs(m[3] || ""), children: [] };
      top().children.push(el);
      if (!m[4] && !VOID_TAGS.has(opening)) stack.push(el);
    } else if (closing) {
      const at = stack.map((n) => n.tag).lastIndexOf(closing);
      if (at > 0) stack.length = at;
    }
  }
  addText(source.slice(last));
  return root.children;
}

const SAFE_CSS = new Set([
  "color", "background-color", "background", "opacity",
  "font", "font-weight", "font-style", "font-size", "font-family", "font-variant",
  "text-align", "text-decoration", "text-transform", "text-indent", "text-shadow",
  "letter-spacing", "line-height", "white-space", "word-break", "vertical-align",
  "border", "border-top", "border-right", "border-bottom", "border-left", "border-color", "border-style", "border-width",
  "border-radius", "border-collapse", "border-spacing", "outline",
  "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "width", "max-width", "min-width", "height", "max-height", "min-height",
  "display", "flex", "flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis",
  "justify-content", "align-items", "align-self", "gap", "row-gap", "column-gap",
  "grid-template-columns", "grid-column", "list-style", "list-style-type",
  "box-shadow", "overflow", "overflow-x", "overflow-y", "box-sizing", "float", "clear",
]);

/** Values that could fetch something, run script, or escape the declaration. */
const UNSAFE_CSS_VALUE = /url\s*\(|expression|javascript:|@import|[\\<>{}]|var\s*\(|attr\s*\(/i;
// display values that could break the chat layout.
const UNSAFE_DISPLAY = /contents|fixed/i;

export function sanitizeStyle(style: string): CSSProperties {
  const out: Record<string, string> = {};
  for (const declaration of style.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const name = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).replace(/!important/gi, "").trim();
    if (!value || !SAFE_CSS.has(name) || UNSAFE_CSS_VALUE.test(value)) continue;
    if (name === "display" && UNSAFE_DISPLAY.test(value)) continue;
    out[name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = value;
  }
  return out as CSSProperties;
}

const COLOR_VALUE = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i;
const ALIGN_VALUE = /^(left|right|center|justify)$/i;

function propsFor(node: Extract<HtmlNode, { kind: "el" }>, key: number) {
  const { attrs, tag } = node;
  const style: CSSProperties = attrs.style ? sanitizeStyle(attrs.style) : {};
  if (attrs.color && COLOR_VALUE.test(attrs.color) && !style.color) style.color = attrs.color;
  if (attrs.align && ALIGN_VALUE.test(attrs.align) && !style.textAlign) style.textAlign = attrs.align.toLowerCase() as CSSProperties["textAlign"];
  if (tag === "center" && !style.textAlign) style.textAlign = "center";
  if (tag === "big" && !style.fontSize) style.fontSize = "1.15em";
  const props: Record<string, unknown> = { key };
  if (Object.keys(style).length) props.style = style;
  if (attrs.title) props.title = attrs.title;
  if (tag === "td" || tag === "th") {
    const colSpan = parseInt(attrs.colspan, 10);
    const rowSpan = parseInt(attrs.rowspan, 10);
    if (colSpan > 0 && colSpan <= 50) props.colSpan = colSpan;
    if (rowSpan > 0 && rowSpan <= 50) props.rowSpan = rowSpan;
  }
  if (tag === "details" && "open" in attrs) props.open = true;
  if (tag === "ol" && Number.isFinite(parseInt(attrs.start, 10))) props.start = parseInt(attrs.start, 10);
  return props;
}

/** Rows written straight inside <table> get the <tbody> the browser would add. */
function tableChildren(children: HtmlNode[]): HtmlNode[] {
  const out: HtmlNode[] = [];
  let body: Extract<HtmlNode, { kind: "el" }> | null = null;
  for (const child of children) {
    if (child.kind === "el" && child.tag === "tr") {
      if (!body) out.push((body = { kind: "el", tag: "tbody", attrs: {}, children: [] }));
      body.children.push(child);
    } else if (child.kind === "el" || child.text.trim()) {
      body = null;
      out.push(child);
    }
  }
  return out;
}

// Tables only take these children; stray text between cells breaks the DOM.
const TABLE_PARTS = new Set(["table", "thead", "tbody", "tfoot", "tr"]);

function renderNodes(nodes: HtmlNode[], parentTag: string): ReactNode[] {
  const list = parentTag === "table" ? tableChildren(nodes) : nodes;
  return list.map((node, i) => {
    if (node.kind === "text") {
      return TABLE_PARTS.has(parentTag) && !node.text.trim() ? null : node.text;
    }
    // Unknown tags (<status>, <stats>) keep their content but not the tag.
    if (!HTML_TAGS.has(node.tag)) return createElement(Fragment, { key: i }, ...renderNodes(node.children, parentTag));
    const children = renderNodes(node.children, node.tag);
    const tag = RENAMED[node.tag] ?? node.tag;
    return VOID_TAGS.has(node.tag)
      ? createElement(tag, propsFor(node, i))
      : createElement(tag, propsFor(node, i), ...children);
  });
}

/** One HTML snippet from a reply, rebuilt from allowlisted parts. */
export function SafeHtml({ html, block }: { html: string; block?: boolean }) {
  const nodes = renderNodes(parseHtml(html), "#root");
  return block ? <div className="rich-html">{nodes}</div> : <span className="rich-html">{nodes}</span>;
}

const ANY_TAG = /<\/?([a-zA-Z][a-zA-Z0-9]*)[\s/>]/g;

/**
 * Text that may hold inline HTML inside other formatting ("Read it, <b>carefully</b>"):
 * plain string when it has no HTML tag, rebuilt safe elements when it does.
 */
export function richInline(text: string): ReactNode {
  const tags = [...text.matchAll(ANY_TAG)].map((m) => m[1].toLowerCase());
  if (!tags.some((t) => HTML_TAGS.has(t) || DROP_WITH_CONTENT.has(t))) return text;
  return <span className="rich-html">{renderNodes(parseHtml(text), "#root")}</span>;
}

const OPEN_TAG = /^<([a-zA-Z][a-zA-Z0-9]*)(?:\s[^<>]*)?\/?>/;

/**
 * If text starts with an HTML tag, returns the whole element (up to its
 * matching close tag, or the end of the text while it is still streaming).
 */
export function matchHtmlAt(text: string): { html: string; tag: string; block: boolean } | null {
  const open = OPEN_TAG.exec(text);
  if (!open) return null;
  const tag = open[1].toLowerCase();
  if (!HTML_TAGS.has(tag)) return null;
  const block = BLOCK_HTML_TAGS.has(tag);
  if (VOID_TAGS.has(tag) || open[0].endsWith("/>")) return { html: open[0], tag, block };
  const tokens = new RegExp(`<(/?)${tag}(?=[\\s/>])[^<>]*>`, "gi");
  tokens.lastIndex = open[0].length;
  let depth = 1;
  for (const m of text.matchAll(tokens)) {
    if (m.index < open[0].length) continue;
    if (m[1]) depth--;
    else if (!m[0].endsWith("/>")) depth++;
    if (depth === 0) return { html: text.slice(0, m.index + m[0].length), tag, block };
  }
  return { html: text, tag, block };
}
