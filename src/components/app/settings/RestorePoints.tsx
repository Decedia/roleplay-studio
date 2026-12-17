"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Conversation } from "@/lib/types";
import { Sheet } from "@/components/app/Sheet";
import {
  listSettingsPoints,
  listStoryVersions,
  restoreSettingsPoint,
  type SettingsPoint,
  type StoryVersion,
} from "@/lib/restore-points";
import { Card, Chevron, Row, SectionLabel } from "./ui";

export function pointTime(at: number): string {
  const d = new Date(at);
  const clock = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return `Today, ${clock}`;
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${clock}`;
  return `${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${clock}`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function settingsHint(p: SettingsPoint) {
  const s = p.summary;
  return `${p.reason} · ${plural(s.characters, "character")} · ${plural(s.personas, "persona")} · ${plural(s.styles, "style")} · ${plural(s.keys, "key")}`;
}

interface StoryVersionsSheetProps {
  versions: StoryVersion[];
  title: string;
  /** Null when the story's character no longer exists, so it can't open. */
  missingCharacter?: boolean;
  onRestore: (conversation: Conversation) => void;
  onClose: () => void;
}

/** Earlier versions of one story; picking one asks before putting it back. */
export function StoryVersionsSheet({ versions, title, missingCharacter, onRestore, onClose }: StoryVersionsSheetProps) {
  const [picked, setPicked] = useState<StoryVersion | null>(null);
  return (
    <Sheet label={`Earlier versions of ${title}`} onClose={onClose}>
      {picked ? (
        <div className="flex flex-col gap-4">
          <h2 className="m-0 font-story text-[22px] font-medium text-fg">Go back to {pointTime(picked.at)}?</h2>
          <p className="m-0 text-[14px] leading-relaxed text-fg-soft">
            &ldquo;{picked.title}&rdquo; returns to {plural(picked.lines, "line")}. The story as it is now is kept as a version first, so you can switch back.
          </p>
          {missingCharacter && (
            <p className="m-0 text-[13.5px] leading-relaxed text-pen">This story&apos;s character was deleted. Restore the settings too, or the story won&apos;t show in your list.</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setPicked(null)} className="btn-quiet h-12">Back</button>
            <button onClick={() => { onRestore(picked.conversation); onClose(); }} className="btn-pen h-12">Restore</button>
          </div>
        </div>
      ) : (
        <>
          <h2 className="m-0 mb-1 font-story text-[22px] font-medium text-fg">Earlier versions</h2>
          <p className="m-0 mb-3 text-[13.5px] text-fg-muted">{title}</p>
          {versions.length === 0 ? (
            <p className="m-0 text-[14px] text-fg-soft">No earlier versions yet. One is saved every 10 minutes while you play.</p>
          ) : (
            <div className="rounded-2xl border border-line bg-raised overflow-hidden">
              {versions.map((v) => (
                <Row key={v.id} title={pointTime(v.at)} hint={`${v.reason} · ${plural(v.lines, "line")}`} onClick={() => setPicked(v)}>
                  <Chevron />
                </Row>
              ))}
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}

interface RestorePointsProps {
  /** Ids of stories that exist now; others are listed as deleted. */
  storyIds: Set<string>;
  characterIds: Set<string>;
  onRestoreStory: (conversation: Conversation) => void;
}

/** Backups page section: settings restore points and saved story versions. */
export function RestorePoints({ storyIds, characterIds, onRestoreStory }: RestorePointsProps) {
  const [points, setPoints] = useState<SettingsPoint[] | null>(null);
  const [versions, setVersions] = useState<StoryVersion[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [picked, setPicked] = useState<SettingsPoint | null>(null);
  const [openStory, setOpenStory] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    Promise.all([listSettingsPoints(), listStoryVersions()])
      .then(([p, v]) => { setPoints(p); setVersions(v); })
      .catch(() => { setPoints([]); setError("Restore points can't be read in this browser."); });
  }, []);
  useEffect(load, [load]);

  // One row per story, newest version first.
  const stories = useMemo(() => {
    const byStory = new Map<string, StoryVersion[]>();
    for (const v of versions) byStory.set(v.conversationId, [...(byStory.get(v.conversationId) ?? []), v]);
    return [...byStory.entries()].map(([id, list]) => ({ id, list, deleted: !storyIds.has(id) }));
  }, [versions, storyIds]);

  const restore = async (point: SettingsPoint) => {
    try {
      await restoreSettingsPoint(point.id);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't restore that point.");
      setPicked(null);
    }
  };

  const shown = showAll ? points ?? [] : (points ?? []).slice(0, 3);
  const story = stories.find((s) => s.id === openStory);

  return (
    <>
      <SectionLabel>Restore points on this device</SectionLabel>
      <p className="m-0 -mt-2 px-1 text-[12.5px] leading-snug text-fg-muted">
        Saved automatically, about once an hour and before imports. They stay in this browser only; clearing site data removes them.
      </p>
      {error && <p className="m-0 px-1 text-[13.5px] text-pen">{error}</p>}

      <Card className="overflow-hidden">
        <div className="px-4 pt-3 pb-1 label-mono">Settings, characters and keys</div>
        {points === null ? (
          <Row title="Loading…" />
        ) : points.length === 0 ? (
          <Row title="None yet" hint="The first one is saved the next time this site opens." />
        ) : (
          shown.map((p) => (
            <Row key={p.id} title={pointTime(p.at)} hint={settingsHint(p)} onClick={() => setPicked(p)}>
              <Chevron />
            </Row>
          ))
        )}
        {(points?.length ?? 0) > 3 && (
          <button onClick={() => setShowAll((v) => !v)} className="w-full h-11 text-[13.5px] font-semibold text-fg-soft hover:bg-sunken/60">
            {showAll ? "Show fewer" : `Show all ${points?.length}`}
          </button>
        )}
      </Card>

      {stories.length > 0 && (
        <Card className="overflow-hidden">
          <div className="px-4 pt-3 pb-1 label-mono">Stories</div>
          {stories.map((s) => (
            <Row
              key={s.id}
              title={<>{s.list[0].title}{s.deleted && <span className="ml-2 text-[12px] font-semibold text-pen">Deleted</span>}</>}
              hint={`${plural(s.list.length, "version")} · newest ${pointTime(s.list[0].at)}`}
              onClick={() => setOpenStory(s.id)}
            >
              <Chevron />
            </Row>
          ))}
        </Card>
      )}

      {picked && (
        <Sheet label="Restore settings" onClose={() => setPicked(null)}>
          <div className="flex flex-col gap-4">
            <h2 className="m-0 font-story text-[22px] font-medium text-fg">Go back to {pointTime(picked.at)}?</h2>
            <p className="m-0 text-[14px] leading-relaxed text-fg-soft">
              Connections, keys, styles, characters, personas and settings return to this point: {settingsHint(picked).split(" · ").slice(1).join(", ")}. Stories are not changed.
            </p>
            <p className="m-0 text-[14px] leading-relaxed text-fg-soft">Your current settings are saved as a restore point first, so this can be undone. The page reloads.</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setPicked(null)} className="btn-quiet h-12">Cancel</button>
              <button onClick={() => void restore(picked)} className="btn-pen h-12">Restore</button>
            </div>
          </div>
        </Sheet>
      )}

      {story && (
        <StoryVersionsSheet
          versions={story.list}
          title={story.list[0].title}
          missingCharacter={!characterIds.has(story.list[0].conversation.characterId)}
          onRestore={(c) => { onRestoreStory(c); setTimeout(load, 300); }}
          onClose={() => setOpenStory(null)}
        />
      )}
    </>
  );
}
