"use client";

import { useSyncExternalStore } from "react";

/**
 * Work that runs while you use other pages: chat replies, portraits, the
 * character maker and summaries. Lives outside React components so leaving a
 * page doesn't stop it; the bell and the Activity list read it.
 *
 * Only finished and failed items are kept across reloads (chat_activity).
 * Work still running when the tab closes is lost, except AI Horde portraits,
 * which src/lib/portrait-jobs.ts picks up again.
 */

export type ActivityKind = "reply" | "portrait" | "maker" | "summary";

/** Where tapping the item takes you. */
export type ActivityTarget =
  | { view: "chat"; conversationId: string }
  | { view: "portrait"; characterId: string }
  | { view: "maker"; sessionId: string };

export interface Activity {
  id: string;
  kind: ActivityKind;
  title: string;
  /** Progress while running ("3rd in line"), the result or error after. */
  detail: string;
  state: "running" | "done" | "failed";
  target: ActivityTarget;
  startedAt: number;
  endedAt?: number;
  /** Opened, or looked at in the list. */
  seen: boolean;
  /** Small picture for the row (portraits). Not saved across reloads. */
  thumb?: string;
}

const STORAGE_KEY = "chat_activity";
const KEEP = 30;

let items: Activity[] = [];
let loaded = false;
const listeners = new Set<() => void>();
const stoppers = new Map<string, () => void>();
const finishListeners = new Set<(item: Activity) => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (Array.isArray(saved)) items = saved.filter((a) => a && typeof a.id === "string" && a.state !== "running");
  } catch {
    items = [];
  }
}

function save() {
  try {
    const keep = items.filter((a) => a.state !== "running").slice(0, KEEP).map(({ thumb: _thumb, ...rest }) => rest);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keep));
  } catch {
    // Storage full: the list still works for this visit.
  }
}

function emit() {
  items = [...items];
  save();
  listeners.forEach((l) => l());
}

export function subscribeActivity(listener: () => void) {
  load();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const EMPTY: Activity[] = [];
export function getActivity(): Activity[] {
  load();
  return items;
}

/** All items, newest first. */
export function useActivity(): Activity[] {
  return useSyncExternalStore(subscribeActivity, getActivity, () => EMPTY);
}

/** Called once per item when it finishes or fails (for the toast). */
export function onActivityFinished(listener: (item: Activity) => void) {
  finishListeners.add(listener);
  return () => {
    finishListeners.delete(listener);
  };
}

export function startActivity(item: Omit<Activity, "id" | "state" | "startedAt" | "seen"> & { id?: string }, stop?: () => void): string {
  load();
  const id = item.id ?? crypto.randomUUID();
  items = [{ ...item, id, state: "running", startedAt: Date.now(), seen: false }, ...items.filter((a) => a.id !== id)];
  if (stop) stoppers.set(id, stop);
  emit();
  return id;
}

export function updateActivity(id: string, patch: Partial<Pick<Activity, "detail" | "title" | "thumb">>) {
  const found = items.find((a) => a.id === id);
  if (!found || found.state !== "running") return;
  if (Object.entries(patch).every(([k, v]) => found[k as keyof Activity] === v)) return;
  items = items.map((a) => (a.id === id ? { ...a, ...patch } : a));
  listeners.forEach((l) => l());
}

function end(id: string, state: "done" | "failed", patch: Partial<Pick<Activity, "detail" | "thumb" | "seen">>) {
  const found = items.find((a) => a.id === id);
  stoppers.delete(id);
  if (!found || found.state !== "running") return;
  const ended: Activity = { ...found, ...patch, state, endedAt: Date.now() };
  items = items.map((a) => (a.id === id ? ended : a));
  emit();
  finishListeners.forEach((l) => l(ended));
}

/** seen: true when the user is already looking at the result. */
export const finishActivity = (id: string, detail: string, extra: { thumb?: string; seen?: boolean } = {}) => end(id, "done", { detail, ...extra });
export const failActivity = (id: string, error: string, extra: { seen?: boolean } = {}) => end(id, "failed", { detail: error, ...extra });

/** Stopped by the user: the item just goes away. */
export function dropActivity(id: string) {
  stoppers.delete(id);
  if (!items.some((a) => a.id === id)) return;
  items = items.filter((a) => a.id !== id);
  emit();
}

export function stopActivity(id: string) {
  const stop = stoppers.get(id);
  if (stop) stop();
  else dropActivity(id);
}

export const canStopActivity = (id: string) => stoppers.has(id);

export function markActivitySeen(match: (a: Activity) => boolean) {
  if (!items.some((a) => !a.seen && a.state !== "running" && match(a))) return;
  items = items.map((a) => (!a.seen && a.state !== "running" && match(a) ? { ...a, seen: true } : a));
  emit();
}

export function clearFinishedActivity() {
  items = items.filter((a) => a.state === "running");
  emit();
}

export const sameTarget = (a: ActivityTarget, b: ActivityTarget) =>
  a.view === b.view &&
  (a.view === "chat" ? a.conversationId === (b as typeof a).conversationId
    : a.view === "portrait" ? a.characterId === (b as typeof a).characterId
    : a.sessionId === (b as typeof a).sessionId);
