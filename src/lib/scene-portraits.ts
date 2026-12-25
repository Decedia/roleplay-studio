"use client";

// Portraits drawn from a story's [Enter: …] and [Look: …] cards. They belong to
// one story, not to a character card, and live in IndexedDB on this device so
// pictures don't fill localStorage.

import { useEffect, useSyncExternalStore } from "react";

export interface ScenePortrait {
  /** conversationId|name|looks, names and looks lower case. */
  key: string;
  conversationId: string;
  name: string;
  looks: string;
  image: string;
  at: number;
}

const DB_NAME = "rs-scene-portraits";
const STORE = "portraits";
const EMPTY: ScenePortrait[] = [];

const cache = new Map<string, ScenePortrait[]>();
const loading = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((cb) => cb());

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: "key" });
      store.createIndex("conversationId", "conversationId");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const norm = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");
export const portraitKey = (conversationId: string, name: string, looks: string) =>
  `${conversationId}|${norm(name)}|${norm(looks)}`;

function load(conversationId: string) {
  if (cache.has(conversationId) || loading.has(conversationId) || typeof indexedDB === "undefined") return;
  loading.add(conversationId);
  run<ScenePortrait[]>("readonly", (store) => store.index("conversationId").getAll(conversationId))
    .then((rows) => cache.set(conversationId, rows.sort((a, b) => a.at - b.at)))
    .catch(() => cache.set(conversationId, []))
    .finally(() => {
      loading.delete(conversationId);
      emit();
    });
}

/** The story's drawn portraits, oldest first; empty until loaded. */
export function useScenePortraits(conversationId: string | undefined): ScenePortrait[] {
  useEffect(() => {
    if (conversationId) load(conversationId);
  }, [conversationId]);
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => (conversationId ? cache.get(conversationId) ?? EMPTY : EMPTY),
    () => EMPTY
  );
}

export async function saveScenePortrait(conversationId: string, name: string, looks: string, image: string) {
  const row: ScenePortrait = { key: portraitKey(conversationId, name, looks), conversationId, name, looks, image, at: Date.now() };
  await run("readwrite", (store) => store.put(row));
  const rows = (cache.get(conversationId) ?? []).filter((r) => r.key !== row.key);
  cache.set(conversationId, [...rows, row]);
  emit();
}

/** The picture drawn for exactly this look, if any. */
export function exactPortrait(rows: ScenePortrait[], conversationId: string, name: string, looks: string): string | undefined {
  const key = portraitKey(conversationId, name, looks);
  return rows.find((r) => r.key === key)?.image;
}

/** The latest picture drawn of this person in the story. */
export function latestPortrait(rows: ScenePortrait[], name: string): string | undefined {
  const n = norm(name);
  for (let i = rows.length - 1; i >= 0; i--) if (norm(rows[i].name) === n) return rows[i].image;
  return undefined;
}
