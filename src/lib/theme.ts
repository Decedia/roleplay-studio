// App themes and the accent ("pen") color. Themes are classes on <html> (next-themes);
// the accent is four CSS vars on <html>, read by globals.css.

export type ThemeId = "light" | "dark" | "parchment" | "midnight";

export interface ThemeInfo {
  id: ThemeId;
  name: string;
  hint: string;
  /** Swatch for the picker card: page, card, line, text. */
  page: string;
  raised: string;
  line: string;
  fg: string;
  dark: boolean;
}

export const THEMES: ThemeInfo[] = [
  { id: "light", name: "Paper", hint: "Clean white page", page: "#FBFAF7", raised: "#FFFFFF", line: "#E6E3DC", fg: "#18181B", dark: false },
  { id: "parchment", name: "Sepia", hint: "Warm old book", page: "#F3EBDC", raised: "#FBF6EC", line: "#DFD2BA", fg: "#2B2118", dark: false },
  { id: "dark", name: "Night", hint: "Warm and dark", page: "#141210", raised: "#1D1A17", line: "#302B26", fg: "#EEE7DB", dark: true },
  { id: "midnight", name: "Midnight", hint: "Cool blue dark", page: "#0E1320", raised: "#151C2C", line: "#253046", fg: "#E6EAF3", dark: true },
];

export const THEME_IDS = THEMES.map((t) => t.id);
export const THEME_STORAGE_KEY = "theme-preference";

export interface AccentInfo {
  id: string;
  name: string;
  /** Shade used on light pages, then on dark pages. */
  light: string;
  dark: string;
}

export const ACCENTS: AccentInfo[] = [
  { id: "red", name: "Red", light: "#C8372D", dark: "#EE6F63" },
  { id: "orange", name: "Orange", light: "#C2541A", dark: "#F08A4B" },
  { id: "gold", name: "Gold", light: "#9A6B00", dark: "#E2B23F" },
  { id: "green", name: "Green", light: "#2E7D46", dark: "#5FC27E" },
  { id: "teal", name: "Teal", light: "#137574", dark: "#4CC2BC" },
  { id: "blue", name: "Blue", light: "#2F5BD3", dark: "#7C9CF2" },
  { id: "violet", name: "Violet", light: "#6B47C2", dark: "#AE93F2" },
  { id: "rose", name: "Rose", light: "#B8326E", dark: "#EC7DAE" },
];

export const DEFAULT_ACCENT = "red";
export const ACCENT_STORAGE_KEY = "accent-color";

/** Black or white text, whichever reads better on this color. */
export function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Contrast with white vs with near-black; pick the larger.
  return (1.05 / (lum + 0.05)) >= ((lum + 0.05) / 0.06) ? "#FFFFFF" : "#141210";
}

export function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

/** The four vars for a saved accent: a swatch id or a custom "#rrggbb". */
export function accentVars(saved: string | null): Record<string, string> {
  const custom = saved && isHexColor(saved) ? saved : null;
  const swatch = ACCENTS.find((a) => a.id === saved) ?? ACCENTS.find((a) => a.id === DEFAULT_ACCENT)!;
  const light = custom ?? swatch.light;
  const dark = custom ?? swatch.dark;
  return {
    "--accent-l": light,
    "--accent-d": dark,
    "--accent-on-l": textOn(light),
    "--accent-on-d": textOn(dark),
  };
}

export function applyAccent(saved: string | null) {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(accentVars(saved))) root.style.setProperty(k, v);
}

/** Runs in <head> before paint so the saved accent shows with no flash. */
export function accentBootScript(): string {
  return `(function(){try{var s=localStorage.getItem(${JSON.stringify(ACCENT_STORAGE_KEY)});var A=${JSON.stringify(ACCENTS)};var on=${textOn.toString()};var h=s&&/^#[0-9a-fA-F]{6}$/.test(s)?s:null;var a=A.find(function(x){return x.id===s})||A.find(function(x){return x.id===${JSON.stringify(DEFAULT_ACCENT)}});var l=h||a.light,d=h||a.dark,r=document.documentElement.style;r.setProperty("--accent-l",l);r.setProperty("--accent-d",d);r.setProperty("--accent-on-l",on(l));r.setProperty("--accent-on-d",on(d));}catch(e){}})();`;
}
