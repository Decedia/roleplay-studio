"use client";

import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { AutoExportSettings, Conversation } from "@/lib/types";
import { RestorePoints } from "./RestorePoints";
import { Sheet } from "@/components/app/Sheet";
import { Card, Field, Row, SectionLabel, SettingsPage, SwitchRow, inputClass } from "./ui";

const EVERY: { minutes: number; label: string }[] = [
  { minutes: 30, label: "Every 30 minutes" },
  { minutes: 60, label: "Every hour" },
  { minutes: 360, label: "Every 6 hours" },
  { minutes: 1440, label: "Every day" },
];

export const backupLabel = (a: AutoExportSettings) =>
  a.enabled ? (a.intervalMinutes >= 1440 ? "Daily" : a.intervalMinutes >= 60 ? `Every ${Math.round(a.intervalMinutes / 60)} h` : `Every ${a.intervalMinutes} min`) : "Off";

const size = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function when(time?: number) {
  if (!time) return "Not backed up yet";
  const d = new Date(time);
  const today = new Date().toDateString() === d.toDateString();
  const clock = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return today ? `Backed up today, ${clock}` : `Backed up ${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${clock}`;
}

interface BackupsPageProps {
  onBack: () => void;
  autoExport: AutoExportSettings;
  setAutoExport: Dispatch<SetStateAction<AutoExportSettings>>;
  counts: { stories: number; characters: number; personas: number };
  storage: { stories: number; characters: number; settings: number };
  onExport: () => void;
  onImport: (file: File) => void;
  onDeleteAll: () => void;
  storyIds: Set<string>;
  characterIds: Set<string>;
  onRestoreStory: (conversation: Conversation) => void;
}

/** Backups: save and restore a file, automatic backups, and what this device stores. */
export function BackupsPage({ onBack, autoExport, setAutoExport, counts, storage, onExport, onImport, onDeleteAll, storyIds, characterIds, onRestoreStory }: BackupsPageProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [typed, setTyped] = useState("");
  const total = storage.stories + storage.characters + storage.settings || 1;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  return (
    <SettingsPage title="Backups" onBack={onBack}>
      <Card className="p-4 flex items-center gap-3">
        <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${autoExport.lastExportedAt ? "bg-[#E9F5EE] text-ok" : "bg-sunken text-fg-muted"}`} aria-hidden="true">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d={autoExport.lastExportedAt ? "m5 12 5 5 9-10" : "M12 4v11m-5-5 5 5 5-5M5 20h14"} /></svg>
        </span>
        <span className="min-w-0">
          <span className="block text-[16px] font-medium text-fg">{when(autoExport.lastExportedAt)}</span>
          <span className="block text-[12.5px] text-fg-muted">{counts.stories} {counts.stories === 1 ? "story" : "stories"} · {plural(counts.characters, "character")} · {plural(counts.personas, "persona")}</span>
        </span>
      </Card>

      <div className="grid grid-cols-2 gap-2">
        <button onClick={onExport} className="btn-pen h-12">Save backup</button>
        <button onClick={() => fileRef.current?.click()} className="btn-quiet h-12">Restore</button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImport(file);
            e.target.value = "";
          }}
        />
      </div>

      <Card className="overflow-hidden">
        <SwitchRow title="Automatic backups" hint="Saves a file to your downloads while this site is open" checked={autoExport.enabled} onChange={(enabled) => setAutoExport((p) => ({ ...p, enabled }))} />
        {autoExport.enabled && (
          <Row title="How often">
            <select
              value={EVERY.some((e) => e.minutes === autoExport.intervalMinutes) ? autoExport.intervalMinutes : ""}
              onChange={(e) => setAutoExport((p) => ({ ...p, intervalMinutes: Number(e.target.value) }))}
              className="h-10 rounded-xl border border-line-strong bg-page px-2 text-[14px]"
            >
              {!EVERY.some((e) => e.minutes === autoExport.intervalMinutes) && <option value="">Every {autoExport.intervalMinutes} min</option>}
              {EVERY.map((e) => <option key={e.minutes} value={e.minutes}>{e.label}</option>)}
            </select>
          </Row>
        )}
        <SwitchRow
          title="Include API keys"
          hint="Off: anyone with the file can't use your keys. Turn on only to move to a new device."
          checked={Boolean(autoExport.includeKeys)}
          onChange={(includeKeys) => setAutoExport((p) => ({ ...p, includeKeys }))}
        />
      </Card>

      <RestorePoints storyIds={storyIds} characterIds={characterIds} onRestoreStory={onRestoreStory} />

      <SectionLabel>Storage on this device</SectionLabel>
      <Card className="p-4 flex flex-col gap-3">
        <div className="h-2.5 rounded-full bg-sunken overflow-hidden flex" aria-hidden="true">
          <span className="bg-fg" style={{ width: `${(storage.stories / total) * 100}%` }} />
          <span className="bg-pen" style={{ width: `${(storage.characters / total) * 100}%` }} />
          <span className="bg-you" style={{ width: `${(storage.settings / total) * 100}%` }} />
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-fg-soft">
          <span><i className="inline-block w-2 h-2 bg-fg mr-1.5" />Stories {size(storage.stories)}</span>
          <span><i className="inline-block w-2 h-2 bg-pen mr-1.5" />Characters {size(storage.characters)}</span>
          <span><i className="inline-block w-2 h-2 bg-you mr-1.5" />Settings {size(storage.settings)}</span>
        </div>
      </Card>

      <button onClick={() => setConfirmDelete(true)} className="self-start px-1 text-[13.5px] font-semibold text-pen hover:text-pen-soft">Delete all data on this device</button>

      {confirmDelete && (
        <Sheet label="Delete all data" onClose={() => setConfirmDelete(false)}>
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (typed.trim().toLowerCase() === "delete") onDeleteAll(); }}>
            <h2 className="m-0 font-story text-[22px] font-medium text-fg">Delete everything?</h2>
            <p className="m-0 text-[14px] leading-relaxed text-fg-soft">
              This removes every story, character, persona, style, key, setting and restore point from this browser. It can&apos;t be undone. Save a backup first if you might want them back.
            </p>
            <Field label='Type "delete" to confirm'>
              <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} className={inputClass} />
            </Field>
            <button type="submit" disabled={typed.trim().toLowerCase() !== "delete"} className="btn-pen h-12">Delete all data</button>
          </form>
        </Sheet>
      )}
    </SettingsPage>
  );
}
