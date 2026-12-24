"use client";

// Font files the player adds. The bytes live in IndexedDB on this device only;
// the list of names lives in localStorage so pickers can show it right away.

import { userFontFamily } from "./custom-theme";

export interface UserFont {
  id: string;
  name: string;
}

const LIST_KEY = "rs-user-fonts";
const DB_NAME = "rs-fonts";
const STORE = "fonts";
export const MAX_FONT_BYTES = 5 * 1024 * 1024;

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedList: UserFont[] = [];
const EMPTY: UserFont[] = [];

export function subscribeUserFonts(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export const getServerUserFonts = () => EMPTY;

export function getUserFonts(): UserFont[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LIST_KEY);
  } catch {}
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

function saveList(list: UserFont[]) {
  try {
    localStorage.setItem(LIST_KEY, JSON.stringify(list));
  } catch {}
  listeners.forEach((cb) => cb());
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const loaded = new Set<string>();

async function register(id: string, data: ArrayBuffer) {
  if (loaded.has(id)) return;
  const face = new FontFace(userFontFamily(id), data);
  await face.load();
  document.fonts.add(face);
  loaded.add(id);
}

/** Register every saved font with the page. Call once on start. */
export async function loadUserFonts() {
  for (const font of getUserFonts()) {
    try {
      const data = await tx<ArrayBuffer | undefined>("readonly", (s) => s.get(font.id));
      if (data) await register(font.id, data);
    } catch {
      // A broken file just falls back to the next font in the stack.
    }
  }
}

/** Add a .ttf/.otf/.woff/.woff2 file. Throws a readable message on failure. */
export async function addUserFont(file: File): Promise<UserFont> {
  if (file.size > MAX_FONT_BYTES) throw new Error("That file is over 5 MB.");
  const data = await file.arrayBuffer();
  const id = Math.random().toString(36).slice(2, 10);
  try {
    await register(id, data);
  } catch {
    throw new Error("That file is not a font this browser can read. Try a .ttf, .otf, .woff or .woff2 file.");
  }
  await tx("readwrite", (s) => s.put(data, id));
  const font = { id, name: file.name.replace(/\.(ttf|otf|woff2?)$/i, "").replace(/[-_]+/g, " ").trim() || "My font" };
  saveList([...getUserFonts(), font]);
  return font;
}

export async function removeUserFont(id: string) {
  try {
    await tx("readwrite", (s) => s.delete(id));
  } catch {}
  saveList(getUserFonts().filter((f) => f.id !== id));
}
