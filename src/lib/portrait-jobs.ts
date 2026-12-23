"use client";

import { useSyncExternalStore } from "react";
import { dropActivity, failActivity, finishActivity, startActivity, updateActivity } from "./activity";
import { waitForHordeJob } from "./image-gen";

/**
 * One portrait drawing per character, kept outside the Portrait studio so it
 * goes on when the studio closes. AI Horde jobs are saved by id
 * (chat_portrait_jobs) and picked up again after a reload; pictures from
 * other services live in memory only.
 */

export interface PortraitJob {
  characterId: string;
  name: string;
  state: "running" | "done" | "failed";
  status: string;
  images: string[];
  error?: string;
  activityId: string;
  hordeJobId?: string;
  count: number;
}

interface SavedJob {
  characterId: string;
  name: string;
  hordeJobId: string;
  count: number;
  activityId: string;
}

const STORAGE_KEY = "chat_portrait_jobs";

let jobs: Record<string, PortraitJob> = {};
const controllers = new Map<string, AbortController>();
const listeners = new Set<() => void>();

function persist() {
  try {
    const saved: SavedJob[] = Object.values(jobs)
      .filter((j) => j.hordeJobId && j.state !== "failed")
      .map((j) => ({ characterId: j.characterId, name: j.name, hordeJobId: j.hordeJobId!, count: j.count, activityId: j.activityId }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Storage full: the job still runs, it just won't survive a reload.
  }
}

function set(characterId: string, patch: Partial<PortraitJob> | null) {
  const next = { ...jobs };
  if (patch === null) delete next[characterId];
  else next[characterId] = { ...next[characterId], ...patch } as PortraitJob;
  jobs = next;
  persist();
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getPortraitJob = (characterId: string): PortraitJob | undefined => jobs[characterId];

export function usePortraitJob(characterId: string): PortraitJob | undefined {
  return useSyncExternalStore(subscribe, () => jobs[characterId], () => undefined);
}

const picturesText = (n: number, name: string) => `${n} ${n === 1 ? "portrait" : "portraits"} of ${name} ready · tap to pick one`;

type Draw = (signal: AbortSignal, onStatus: (status: string) => void, onJobId: (id: string) => void) => Promise<string[]>;

async function run(characterId: string, name: string, activityId: string, draw: Draw) {
  const controller = new AbortController();
  controllers.get(characterId)?.abort();
  controllers.set(characterId, controller);
  const onStatus = (status: string) => {
    if (controller.signal.aborted || !status) return;
    set(characterId, { status });
    updateActivity(activityId, { detail: status });
  };
  try {
    const images = await draw(controller.signal, onStatus, (hordeJobId) => set(characterId, { hordeJobId }));
    if (controller.signal.aborted) return;
    set(characterId, { state: "done", images, status: "" });
    finishActivity(activityId, picturesText(images.length, name), { thumb: images[0] });
  } catch (error) {
    if (controller.signal.aborted) return;
    const message = error instanceof Error ? error.message : String(error);
    set(characterId, { state: "failed", error: message, status: "" });
    failActivity(activityId, message);
  } finally {
    if (controllers.get(characterId) === controller) controllers.delete(characterId);
  }
}

/** Starts drawing for a character, replacing any earlier job of theirs. */
export function startPortraitJob(characterId: string, name: string, count: number, detail: string, draw: Draw) {
  stopPortraitJob(characterId);
  const label = name.trim() || "Unnamed";
  const activityId = startActivity(
    { kind: "portrait", title: `Portraits of ${label}`, detail, target: { view: "portrait", characterId } },
    () => stopPortraitJob(characterId)
  );
  set(characterId, { characterId, name: label, state: "running", status: detail, images: [], error: undefined, activityId, hordeJobId: undefined, count });
  void run(characterId, label, activityId, draw);
}

/** Stops a running job; it leaves the Activity list. */
export function stopPortraitJob(characterId: string) {
  const job = jobs[characterId];
  controllers.get(characterId)?.abort();
  controllers.delete(characterId);
  if (!job) return;
  if (job.state === "running") dropActivity(job.activityId);
  set(characterId, null);
}

/** The pictures were used or put aside. */
export function clearPortraitJob(characterId: string) {
  const job = jobs[characterId];
  if (job?.state === "running") return;
  set(characterId, null);
}

let resumed = false;

/** Picks up AI Horde jobs saved before a reload. Call once on start. */
export function resumePortraitJobs() {
  if (resumed || typeof window === "undefined") return;
  resumed = true;
  let saved: SavedJob[] = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (Array.isArray(parsed)) saved = parsed.filter((j) => j && typeof j.characterId === "string" && typeof j.hordeJobId === "string");
  } catch {
    saved = [];
  }
  for (const job of saved) {
    const activityId = startActivity(
      { id: job.activityId, kind: "portrait", title: `Portraits of ${job.name}`, detail: "Picking up where it left off…", target: { view: "portrait", characterId: job.characterId } },
      () => stopPortraitJob(job.characterId)
    );
    set(job.characterId, { characterId: job.characterId, name: job.name, state: "running", status: "Picking up where it left off…", images: [], activityId, hordeJobId: job.hordeJobId, count: job.count });
    void run(job.characterId, job.name, activityId, (signal, onStatus) => waitForHordeJob(job.hordeJobId, { count: job.count, signal, onStatus }));
  }
}
