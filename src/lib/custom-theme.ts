// Named custom themes: a base theme plus per-part colors, a bubble style and fonts.
// Everything resolves to plain CSS vars and data attributes on <html>, so the same
// code runs in the <head> boot script (before paint) and in the app.

import { ACCENTS, DEFAULT_ACCENT, isHexColor, textOn, type ThemeId } from "./theme";

export type ColorSlot = "page" | "card" | "text" | "accent" | "you" | "bubble" | "dialogue" | "narration" | "action" | "thought";

/** "theme" = the base theme's own color, "same:<slot>" = follow another part, or "#rrggbb". */
export type ColorSource = string;

export type BubbleStyle = "soft" | "round" | "square" | "outline" | "script";

export interface CustomTheme {
  id: string;
  name: string;
  base: ThemeId;
  colors: Partial<Record<ColorSlot, ColorSource>>;
  bubble: BubbleStyle;
  /** Bubble fill strength, 4-40 (percent). */
  tint: number;
  storyFont: string;
  uiFont: string;
  /** Story text size, 85-130 (percent). */
  textSize: number;
}

export const COLOR_SLOTS: { id: ColorSlot; name: string; hint: string; group: "page" | "story" }[] = [
  { id: "page", name: "Background", hint: "Behind everything", group: "page" },
  { id: "card", name: "Cards", hint: "Panels, lists, sheets", group: "page" },
  { id: "text", name: "Text", hint: "Titles and menus", group: "page" },
  { id: "accent", name: "Accent", hint: "Buttons and highlights", group: "page" },
  { id: "you", name: "Your bubble", hint: "Your own turns", group: "story" },
  { id: "bubble", name: "Character bubbles", hint: "Behind what characters say", group: "story" },
  { id: "dialogue", name: "Spoken words", hint: "Text inside bubbles", group: "story" },
  { id: "narration", name: "Narration", hint: "Story lines between bubbles", group: "story" },
  { id: "action", name: "Actions", hint: "*Italic* actions", group: "story" },
  { id: "thought", name: "Thoughts", hint: "Inner thoughts", group: "story" },
];

export const BUBBLE_STYLES: { id: BubbleStyle; name: string; hint: string }[] = [
  { id: "soft", name: "Soft", hint: "Tinted, with a corner tail" },
  { id: "round", name: "Round", hint: "Fully round, no tail" },
  { id: "square", name: "Square", hint: "Small corners, like cards" },
  { id: "outline", name: "Outline", hint: "Colored border, no fill" },
  { id: "script", name: "Script", hint: "No bubble, a colored line" },
];

export interface FontInfo {
  id: string;
  name: string;
  /** CSS font-family value. */
  family: string;
  kind: "serif" | "sans" | "mono";
}

/** Bundled fonts (OFL), loaded only when picked. User fonts are added at runtime. */
export const FONTS: FontInfo[] = [
  { id: "newsreader", name: "Newsreader", family: 'var(--font-newsreader), Georgia, serif', kind: "serif" },
  { id: "literata", name: "Literata", family: '"Literata", Georgia, serif', kind: "serif" },
  { id: "lora", name: "Lora", family: '"Lora", Georgia, serif', kind: "serif" },
  { id: "inter", name: "Inter", family: 'var(--font-inter), ui-sans-serif, system-ui, sans-serif', kind: "sans" },
  { id: "nunito", name: "Nunito", family: '"Nunito", ui-sans-serif, system-ui, sans-serif', kind: "sans" },
  { id: "atkinson", name: "Atkinson Hyperlegible", family: '"Atkinson Hyperlegible", ui-sans-serif, system-ui, sans-serif', kind: "sans" },
  { id: "courier", name: "Courier Prime", family: '"Courier Prime", ui-monospace, monospace', kind: "mono" },
  { id: "system-serif", name: "Device serif", family: 'Georgia, "Times New Roman", serif', kind: "serif" },
  { id: "system-sans", name: "Device sans", family: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', kind: "sans" },
];

export const USER_FONT_PREFIX = "user:";

/** Family name a user font is registered under with the FontFace API. */
export function userFontFamily(id: string): string {
  return `RS User ${id}`;
}

export function fontFamily(id: string, fallback: string): string {
  if (id.startsWith(USER_FONT_PREFIX)) return `"${userFontFamily(id.slice(USER_FONT_PREFIX.length))}", ${fallback}`;
  return FONTS.find((f) => f.id === id)?.family ?? fallback;
}

/** Each base theme's own colors, so links and contrast can be worked out in JS. */
export const BASE_COLORS: Record<ThemeId, Record<Exclude<ColorSlot, "accent" | "bubble">, string> & { dark: boolean }> = {
  light: { page: "#FBFAF7", card: "#FFFFFF", text: "#18181B", you: "#2F5BD3", dialogue: "#18181B", narration: "#2A2A30", action: "#6B6B73", thought: "#6B4FB3", dark: false },
  parchment: { page: "#F3EBDC", card: "#FBF6EC", text: "#2B2118", you: "#2C55C4", dialogue: "#2B2118", narration: "#3A2E24", action: "#76665A", thought: "#6B4FB3", dark: false },
  dark: { page: "#141210", card: "#1D1A17", text: "#EEE7DB", you: "#7C9CF2", dialogue: "#EEE7DB", narration: "#E2DACD", action: "#9D9488", thought: "#B7A3EE", dark: true },
  midnight: { page: "#0E1320", card: "#151C2C", text: "#E6EAF3", you: "#7C9CF2", dialogue: "#E6EAF3", narration: "#D8DEEA", action: "#8B95AB", thought: "#B7A3EE", dark: true },
};

export const CUSTOM_THEMES_KEY = "rs-custom-themes";
export const ACTIVE_CUSTOM_KEY = "rs-active-theme";

export function newCustomTheme(base: ThemeId, name: string): CustomTheme {
  return {
    id: Math.random().toString(36).slice(2, 10),
    name,
    base,
    colors: {},
    bubble: "soft",
    tint: 12,
    storyFont: "newsreader",
    uiFont: "inter",
    textSize: 100,
  };
}

/** The color a part ends up with: follows links, stops at a loop. */
export function resolveColor(theme: CustomTheme, slot: ColorSlot, accent: string | null, seen: ColorSlot[] = []): string | null {
  const src = theme.colors[slot] ?? "theme";
  if (isHexColor(src)) return src;
  if (src.startsWith("same:")) {
    const to = src.slice(5) as ColorSlot;
    if (seen.includes(to) || to === slot) return null;
    return resolveColor(theme, to, accent, [...seen, slot]);
  }
  const base = BASE_COLORS[theme.base] ?? BASE_COLORS.light;
  if (slot === "accent") {
    const custom = accent && isHexColor(accent) ? accent : null;
    const swatch = ACCENTS.find((a) => a.id === accent) ?? ACCENTS.find((a) => a.id === DEFAULT_ACCENT)!;
    return custom ?? (base.dark ? swatch.dark : swatch.light);
  }
  if (slot === "bubble") return null; // each character's own color
  return base[slot];
}

/** True when linking `slot` to `to` would make a loop. */
export function makesLoop(theme: CustomTheme, slot: ColorSlot, to: ColorSlot): boolean {
  let cur: ColorSlot | null = to;
  const seen = new Set<ColorSlot>();
  while (cur && !seen.has(cur)) {
    if (cur === slot) return true;
    seen.add(cur);
    const src: string = theme.colors[cur] ?? "theme";
    cur = src.startsWith("same:") ? (src.slice(5) as ColorSlot) : null;
  }
  return false;
}

const mix = (a: string, pct: number, b: string) => `color-mix(in oklab, ${a} ${pct}%, ${b})`;

/** CSS vars for a custom theme. Only parts that differ from the base are written. */
export function customThemeVars(theme: CustomTheme, accent: string | null): Record<string, string> {
  const v: Record<string, string> = {};
  const set = (slot: ColorSlot) => (theme.colors[slot] ?? "theme") !== "theme" ? resolveColor(theme, slot, accent) : null;
  const page = set("page");
  const card = set("card");
  const text = set("text");
  if (page) v["--color-page"] = page;
  if (card) v["--color-raised"] = card;
  if (text) {
    v["--color-fg"] = text;
    v["--color-fg-soft"] = mix(text, 80, "var(--color-page)");
    v["--color-fg-muted"] = mix(text, 62, "var(--color-page)");
  }
  if (page || card || text) {
    v["--color-sunken"] = mix("var(--color-page)", 90, "var(--color-fg)");
    v["--color-line"] = mix("var(--color-raised)", 86, "var(--color-fg)");
    v["--color-line-strong"] = mix("var(--color-raised)", 78, "var(--color-fg)");
    v["--color-note"] = mix("var(--color-raised)", 96, "var(--color-fg)");
  }
  const accentHex = set("accent");
  if (accentHex) {
    v["--color-pen"] = accentHex;
    v["--color-on-pen"] = textOn(accentHex);
  }
  const you = set("you");
  if (you) {
    v["--color-you"] = you;
    v["--color-on-you"] = textOn(you);
    v["--color-you-tint"] = mix(you, 14, "var(--color-raised)");
    v["--color-you-line"] = mix(you, 32, "var(--color-raised)");
  }
  const bubble = set("bubble");
  if (bubble) v["--bubble-color"] = bubble;
  const dialogue = set("dialogue");
  if (dialogue) v["--story-dialogue"] = dialogue;
  const narration = set("narration");
  if (narration) v["--color-ink"] = narration;
  const action = set("action");
  if (action) v["--story-action"] = action;
  const thought = set("thought");
  if (thought) v["--color-aside"] = thought;
  v["--bubble-tint"] = `${Math.min(40, Math.max(4, theme.tint))}%`;
  v["--font-story"] = fontFamily(theme.storyFont, "Georgia, serif");
  v["--font-sans"] = fontFamily(theme.uiFont, "ui-sans-serif, system-ui, sans-serif");
  v["--story-zoom"] = String(Math.min(130, Math.max(85, theme.textSize)) / 100);
  return v;
}

/** Every var any custom theme can write, so switching back clears them. */
export const CUSTOM_VAR_NAMES = [
  "--color-page", "--color-raised", "--color-fg", "--color-fg-soft", "--color-fg-muted", "--color-sunken", "--color-line",
  "--color-line-strong", "--color-note", "--color-pen", "--color-on-pen", "--color-you", "--color-on-you", "--color-you-tint",
  "--color-you-line", "--bubble-color", "--story-dialogue", "--color-ink", "--story-action", "--color-aside", "--bubble-tint",
  "--font-story", "--font-sans", "--story-zoom",
];
