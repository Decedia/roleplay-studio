"use client";

// Saved custom themes and which one is on, kept in localStorage. Applying a theme
// writes its vars on <html> and caches them, so the <head> boot script can put
// them back before the first paint.

import { ACCENT_STORAGE_KEY, DEFAULT_ACCENT } from "./theme";
import {
  ACTIVE_CUSTOM_KEY,
  CUSTOM_THEMES_KEY,
  CUSTOM_VAR_NAMES,
  customThemeVars,
  type CustomTheme,
} from "./custom-theme";

export const THEME_VARS_CACHE_KEY = "rs-theme-vars";

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedList: CustomTheme[] = [];

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}

export function subscribeThemes(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function notify() {
  listeners.forEach((cb) => cb());
}

export function getCustomThemes(): CustomTheme[] {
  const raw = read(CUSTOM_THEMES_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      const parsed = raw ? JSON.parse(raw) : [];
      cachedList = Array.isArray(parsed) ? parsed : [];
    } catch {
      cachedList = [];
    }
  }
  return cachedList;
}
const EMPTY: CustomTheme[] = [];
export const getServerThemes = () => EMPTY;

export function getActiveId(): string | null {
  return read(ACTIVE_CUSTOM_KEY);
}

export function getActiveTheme(): CustomTheme | null {
  const id = getActiveId();
  return id ? getCustomThemes().find((t) => t.id === id) ?? null : null;
}

function readAccent(): string {
  return read(ACCENT_STORAGE_KEY) || DEFAULT_ACCENT;
}

/** Put the active custom theme's vars on <html>, or clear them. */
export function applyActiveTheme() {
  const root = document.documentElement;
  for (const name of CUSTOM_VAR_NAMES) root.style.removeProperty(name);
  const theme = getActiveTheme();
  if (!theme) {
    delete root.dataset.bubble;
    write(THEME_VARS_CACHE_KEY, null);
    return;
  }
  const vars = customThemeVars(theme, readAccent());
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.bubble = theme.bubble;
  write(THEME_VARS_CACHE_KEY, JSON.stringify({ vars, bubble: theme.bubble }));
}

export function saveCustomThemes(list: CustomTheme[]) {
  write(CUSTOM_THEMES_KEY, JSON.stringify(list));
  applyActiveTheme();
  notify();
}

export function upsertCustomTheme(theme: CustomTheme) {
  const list = getCustomThemes();
  const i = list.findIndex((t) => t.id === theme.id);
  saveCustomThemes(i < 0 ? [...list, theme] : list.map((t) => (t.id === theme.id ? theme : t)));
}

export function deleteCustomTheme(id: string) {
  if (getActiveId() === id) write(ACTIVE_CUSTOM_KEY, null);
  saveCustomThemes(getCustomThemes().filter((t) => t.id !== id));
}

export function setActiveCustom(id: string | null) {
  write(ACTIVE_CUSTOM_KEY, id);
  applyActiveTheme();
  notify();
}

/** Runs in <head>: restores the cached custom theme vars before paint. */
export const themeVarsBootScript = `(function(){try{var c=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_VARS_CACHE_KEY)})||"null");if(!c)return;var r=document.documentElement;for(var k in c.vars)r.style.setProperty(k,c.vars[k]);r.dataset.bubble=c.bubble;}catch(e){}})();`;
