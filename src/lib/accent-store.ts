"use client";

import { useSyncExternalStore } from "react";
import { ACCENTS, ACCENT_STORAGE_KEY, DEFAULT_ACCENT, applyAccent, isHexColor } from "./theme";
import { applyActiveTheme } from "./theme-store";

// The saved accent (swatch id or "#rrggbb"), shared by every reader on the page.
const listeners = new Set<() => void>();
function readAccent(): string {
  try {
    return localStorage.getItem(ACCENT_STORAGE_KEY) || DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function saveAccent(value: string) {
  try {
    if (value === DEFAULT_ACCENT) localStorage.removeItem(ACCENT_STORAGE_KEY);
    else localStorage.setItem(ACCENT_STORAGE_KEY, value);
  } catch {}
  applyAccent(value);
  // A custom theme whose accent follows this setting needs its vars redone.
  applyActiveTheme();
  listeners.forEach((cb) => cb());
}

export function useAccent(): [string, (value: string) => void] {
  const accent = useSyncExternalStore(subscribe, readAccent, () => DEFAULT_ACCENT);
  return [accent, saveAccent];
}

export function accentName(accent: string): string {
  return isHexColor(accent) ? "Custom" : ACCENTS.find((a) => a.id === accent)?.name ?? "Red";
}
