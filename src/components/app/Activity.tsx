"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Sheet } from "./Sheet";
import {
  canStopActivity,
  clearFinishedActivity,
  markActivitySeen,
  onActivityFinished,
  stopActivity,
  useActivity,
  type Activity,
  type ActivityTarget,
} from "@/lib/activity";

/** Opens an item's page; provided by Chat.tsx. */
export const ActivityNav = createContext<(target: ActivityTarget) => void>(() => {});

const BELL = (
  <svg className="w-[22px] h-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" />
  </svg>
);

const KIND_ICONS: Record<Activity["kind"], React.ReactNode> = {
  reply: <path strokeLinecap="round" strokeLinejoin="round" d="M5 6h14v9H9l-4 4z" />,
  portrait: <><rect x="4" y="5" width="16" height="14" rx="2" /><circle cx="12" cy="11" r="3" /><path strokeLinecap="round" d="M7 19a5 5 0 0 1 10 0" /></>,
  maker: <path strokeLinecap="round" d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" />,
  summary: <path strokeLinecap="round" d="M6 7h12M6 12h12M6 17h7" />,
};

function ago(t: number | undefined) {
  if (!t) return "";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

/** Unseen finished items: the bell's number. */
const unseenCount = (items: Activity[]) => items.filter((a) => a.state !== "running" && !a.seen).length;

/** The bell with its number; opens the Activity list. */
export function ActivityBell({ className = "" }: { className?: string }) {
  const items = useActivity();
  const [open, setOpen] = useState(false);
  const running = items.filter((a) => a.state === "running").length;
  const unseen = unseenCount(items);
  const label = `Activity${running ? `, ${running} running` : ""}${unseen ? `, ${unseen} new` : ""}`;
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label={label} title={label} className={`relative w-11 h-11 rounded-xl flex items-center justify-center text-fg-soft hover:bg-sunken flex-shrink-0 ${className}`}>
        {BELL}
        {unseen > 0 ? (
          <span aria-hidden="true" className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-pen text-on-pen text-[11px] font-semibold flex items-center justify-center">{unseen}</span>
        ) : running > 0 ? (
          <span aria-hidden="true" className="absolute top-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-pen animate-pulse motion-reduce:animate-none" />
        ) : null}
      </button>
      {open && <ActivitySheet onClose={() => setOpen(false)} />}
    </>
  );
}

function ActivityRow({ item, onOpen }: { item: Activity; onOpen: () => void }) {
  const dot = item.state === "running" ? "bg-pen animate-pulse motion-reduce:animate-none" : item.state === "failed" ? "bg-pen" : item.seen ? "bg-line-strong" : "bg-ok";
  const when = item.state === "running" ? "" : ` · ${ago(item.endedAt)}`;
  return (
    <li className="flex items-center gap-3 border-b border-line">
      <button onClick={onOpen} className="flex-1 min-w-0 flex items-center gap-3 py-3 text-left">
        <span className="relative w-11 h-11 rounded-[10px] bg-sunken flex-shrink-0 flex items-center justify-center text-fg-muted overflow-hidden">
          {item.thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.thumb} alt="" className="w-full h-full object-cover" />
          ) : (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">{KIND_ICONS[item.kind]}</svg>
          )}
          <span aria-hidden="true" className={`absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-page ${dot}`} />
        </span>
        <span className="flex-1 min-w-0">
          <span className={`block text-[14px] text-fg truncate ${item.seen && item.state !== "running" ? "font-medium" : "font-semibold"}`}>{item.title}</span>
          <span className={`block text-[12.5px] leading-snug line-clamp-2 ${item.state === "failed" ? "text-pen" : "text-fg-muted"}`}>
            {item.state === "failed" ? `Failed: ${item.detail}` : item.detail}{when}
          </span>
        </span>
      </button>
      {item.state === "running" && canStopActivity(item.id) && (
        <button onClick={() => stopActivity(item.id)} className="btn-quiet h-9 px-3 text-[12.5px] flex-shrink-0">Stop</button>
      )}
    </li>
  );
}

function ActivitySheet({ onClose }: { onClose: () => void }) {
  const items = useActivity();
  const open = useContext(ActivityNav);
  const running = items.filter((a) => a.state === "running");
  const finished = items.filter((a) => a.state !== "running");
  const go = (item: Activity) => {
    markActivitySeen((a) => a.id === item.id);
    onClose();
    open(item.target);
  };
  return (
    <Sheet label="Activity" onClose={onClose}>
      <div className="flex flex-col">
        <div className="flex items-baseline gap-2">
          <h2 className="flex-1 m-0 font-story text-[22px] font-medium text-fg">Activity</h2>
          {finished.length > 0 && <button onClick={clearFinishedActivity} className="text-pen font-semibold text-[13px] py-2">Clear finished</button>}
        </div>
        {items.length === 0 && <p className="m-0 py-8 text-center text-[13.5px] text-fg-muted">Nothing yet. Replies, portraits and Maker cards show here while they work and when they&apos;re done.</p>}
        {running.length > 0 && (
          <>
            <h3 className="m-0 mt-3 label-mono">Running</h3>
            <ul className="m-0 p-0 list-none">{running.map((a) => <ActivityRow key={a.id} item={a} onOpen={() => go(a)} />)}</ul>
          </>
        )}
        {finished.length > 0 && (
          <>
            <h3 className="m-0 mt-4 label-mono">Finished</h3>
            <ul className="m-0 p-0 list-none">{finished.map((a) => <ActivityRow key={a.id} item={a} onOpen={() => go(a)} />)}</ul>
          </>
        )}
        <p className="m-0 mt-4 text-[11.5px] leading-snug text-fg-muted text-center">Work keeps going while you use other pages. Closing the tab stops it, except AI Horde pictures, which pick up when you come back.</p>
      </div>
    </Sheet>
  );
}

/**
 * Toast for work that finishes while you're elsewhere. `isLookingAt` says
 * whether the user is already on the item's page (then no toast).
 */
export function ActivityToast({ isLookingAt, raised = false }: { isLookingAt: (target: ActivityTarget) => boolean; raised?: boolean }) {
  const open = useContext(ActivityNav);
  const [shown, setShown] = useState<Activity | null>(null);
  const lookingAt = useRef(isLookingAt);
  useEffect(() => {
    lookingAt.current = isLookingAt;
  });

  useEffect(() => {
    const off = onActivityFinished((item) => {
      if (item.seen || lookingAt.current(item.target)) return;
      setShown(item);
    });
    return () => {
      off();
    };
  }, []);

  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(null), 7000);
    return () => window.clearTimeout(timer);
  }, [shown]);

  if (!shown) return null;
  const failed = shown.state === "failed";
  return (
    <div role="status" className={`fixed z-[75] left-3 right-3 ${raised ? "bottom-[128px]" : "bottom-[84px]"} lg:left-auto lg:right-6 lg:bottom-6 lg:w-[380px] rounded-2xl bg-fg text-page shadow-[0_8px_24px_rgba(0,0,0,0.18)] pl-3.5 pr-2.5 py-2.5 flex items-center gap-2.5`}>
      {shown.thumb && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shown.thumb} alt="" className="w-9 h-9 rounded-lg object-cover flex-shrink-0" />
      )}
      <span className="flex-1 min-w-0">
        <span className="block text-[13.5px] font-semibold truncate">{failed ? `Failed: ${shown.title}` : `Ready: ${shown.title}`}</span>
        <span className="block text-[12px] opacity-75 truncate">{shown.detail}</span>
      </span>
      <button
        onClick={() => {
          markActivitySeen((a) => a.id === shown.id);
          setShown(null);
          open(shown.target);
        }}
        className="h-9 px-3.5 rounded-full bg-page text-fg text-[13px] font-semibold flex-shrink-0"
      >
        Open
      </button>
      <button onClick={() => setShown(null)} aria-label="Dismiss" className="w-9 h-9 rounded-full flex items-center justify-center opacity-75 hover:opacity-100 flex-shrink-0">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </div>
  );
}
