import type { Conversation } from "./types";

/*
 * Restore points kept in this browser, so a bad import, a wrong delete or a
 * damaged save can be rolled back.
 *
 *  - Settings points: a copy of every chat_* value in localStorage
 *    (connections and keys, styles, characters, personas, settings).
 *  - Story versions: a copy of one story, kept even after the story is
 *    deleted, so it can be brought back.
 *
 * They live in their own IndexedDB database, apart from the stories, so a
 * problem with one doesn't take the other with it.
 */

const DB_NAME = "roleplay-studio-restore";
const SETTINGS = "settings";
const STORIES = "stories";

export const MAX_SETTINGS_POINTS = 10;
export const MAX_STORY_VERSIONS = 5;
/** Automatic points: at most one per hour for settings, every 10 minutes per story. */
export const SETTINGS_EVERY_MS = 60 * 60 * 1000;
export const STORY_EVERY_MS = 10 * 60 * 1000;

/** Values that are caches or would undo the restore itself; not worth keeping. */
const SKIPPED_KEYS = new Set(["chat_conversations", "chat_vertex_models_cache", "chat_connection_status", "chat_debug_logs"]);

export interface SettingsPoint {
  id: string;
  at: number;
  reason: string;
  data: Record<string, string>;
  /** Counts shown in the list. */
  summary: { characters: number; personas: number; styles: number; keys: number };
}

export interface StoryVersion {
  id: string;
  conversationId: string;
  at: number;
  reason: string;
  title: string;
  lines: number;
  conversation: Conversation;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const d = request.result;
        if (!d.objectStoreNames.contains(SETTINGS)) d.createObjectStore(SETTINGS, { keyPath: "id" }).createIndex("at", "at");
        if (!d.objectStoreNames.contains(STORIES)) {
          const s = d.createObjectStore(STORIES, { keyPath: "id" });
          s.createIndex("conversationId", "conversationId");
          s.createIndex("at", "at");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error);
      };
    });
  }
  return dbPromise;
}

function run<T>(store: string, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then(
    (d) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = d.transaction(store, mode);
        const request = work(tx.objectStore(store));
        tx.oncomplete = () => resolve(request ? request.result : undefined);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      })
  );
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function countArray(json: string | undefined): number {
  if (!json) return 0;
  try {
    const value = JSON.parse(json);
    return Array.isArray(value) ? value.length : 0;
  } catch {
    return 0;
  }
}

function countKeys(json: string | undefined): number {
  if (!json) return 0;
  try {
    const configs = JSON.parse(json) as Record<string, { apiKey?: string; profiles?: { apiKey?: string }[] }>;
    let keys = 0;
    for (const config of Object.values(configs ?? {})) {
      const profileKeys = (config?.profiles ?? []).filter((p) => p?.apiKey).length;
      keys += profileKeys || (config?.apiKey ? 1 : 0);
    }
    return keys;
  } catch {
    return 0;
  }
}

/** Every chat_* value this app keeps in localStorage. */
export function readSettings(): Record<string, string> {
  const data: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith("chat_") || SKIPPED_KEYS.has(key)) continue;
    const value = localStorage.getItem(key);
    if (value !== null) data[key] = value;
  }
  return data;
}

const sameData = (a: Record<string, string>, b: Record<string, string>) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

export async function listSettingsPoints(): Promise<SettingsPoint[]> {
  const all = (await run<SettingsPoint[]>(SETTINGS, "readonly", (s) => s.getAll())) ?? [];
  return all.sort((a, b) => b.at - a.at);
}

/**
 * Saves the current settings as a restore point. Skipped when nothing changed
 * since the newest point, or (for automatic points) when that point is recent.
 * `unreadable` keys are left out, so a damaged value never replaces a good copy.
 */
export async function saveSettingsPoint(reason: string, opts: { automatic?: boolean; unreadable?: string[] } = {}): Promise<boolean> {
  const data = readSettings();
  for (const key of opts.unreadable ?? []) delete data[key];
  if (Object.keys(data).length === 0) return false;
  const points = await listSettingsPoints();
  const newest = points[0];
  if (newest && sameData(newest.data, data)) return false;
  if (opts.automatic && newest && Date.now() - newest.at < SETTINGS_EVERY_MS) return false;
  const point: SettingsPoint = {
    id: newId(),
    at: Date.now(),
    reason,
    data,
    summary: {
      characters: countArray(data.chat_characters),
      personas: countArray(data.chat_personas),
      styles: countArray(data.chat_instruction_presets),
      keys: countKeys(data.chat_provider_configs),
    },
  };
  await run(SETTINGS, "readwrite", (s) => {
    s.put(point);
    // Keep the newest few; the one just added counts.
    for (const old of points.slice(MAX_SETTINGS_POINTS - 1)) s.delete(old.id);
  });
  return true;
}

/** Puts a settings point back. The caller reloads the page so every screen reads it. */
export async function restoreSettingsPoint(id: string): Promise<void> {
  const point = (await listSettingsPoints()).find((p) => p.id === id);
  if (!point) throw new Error("That restore point is gone.");
  await saveSettingsPoint("Before restoring");
  for (const key of Object.keys(readSettings())) localStorage.removeItem(key);
  for (const [key, value] of Object.entries(point.data)) localStorage.setItem(key, value);
}

export async function listStoryVersions(conversationId?: string): Promise<StoryVersion[]> {
  const all = (await run<StoryVersion[]>(STORIES, "readonly", (s) =>
    conversationId ? s.index("conversationId").getAll(conversationId) : s.getAll()
  )) ?? [];
  return all.sort((a, b) => b.at - a.at);
}

const sameStory = (a: Conversation, b: Conversation) =>
  a.messages.length === b.messages.length && a.updatedAt === b.updatedAt && a.title === b.title;

/**
 * Saves a version of a story. Automatic versions are spaced out (one every
 * 10 minutes per story); `force` saves now, as before an import or delete.
 */
export async function saveStoryVersion(conversation: Conversation, reason: string, opts: { force?: boolean } = {}): Promise<boolean> {
  if (conversation.messages.length === 0) return false;
  const versions = await listStoryVersions(conversation.id);
  const newest = versions[0];
  if (newest && sameStory(newest.conversation, conversation)) return false;
  if (!opts.force && newest && Date.now() - newest.at < STORY_EVERY_MS) return false;
  const version: StoryVersion = {
    id: newId(),
    conversationId: conversation.id,
    at: Date.now(),
    reason,
    title: conversation.title || "Untitled story",
    lines: conversation.messages.length,
    conversation,
  };
  await run(STORIES, "readwrite", (s) => {
    s.put(version);
    for (const old of versions.slice(MAX_STORY_VERSIONS - 1)) s.delete(old.id);
  });
  return true;
}

export async function getStoryVersion(id: string): Promise<StoryVersion | undefined> {
  return run<StoryVersion>(STORIES, "readonly", (s) => s.get(id));
}

/** Reads a JSON value from localStorage; reports it instead of throwing when it is damaged. */
export function readStoredJson<T>(key: string, damaged: string[]): T | undefined {
  const raw = localStorage.getItem(key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    damaged.push(key);
    return undefined;
  }
}

/** Removes every restore point, as part of deleting all data on this device. */
export async function clearRestorePoints(): Promise<void> {
  await run(SETTINGS, "readwrite", (s) => { s.clear(); });
  await run(STORIES, "readwrite", (s) => { s.clear(); });
}
