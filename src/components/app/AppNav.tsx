"use client";

import type { ReactNode } from "react";
import { ActivityBell } from "./Activity";

export type MainTab = "stories" | "cast" | "maker" | "settings";

const TABS: { id: MainTab; label: string; icon: ReactNode }[] = [
  { id: "stories", label: "Stories", icon: <path strokeLinecap="round" strokeLinejoin="round" d="M6 4h12v16l-6-4-6 4z" /> },
  { id: "cast", label: "Cast", icon: <><circle cx="9" cy="8" r="3.5" /><path strokeLinecap="round" d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" /></> },
  { id: "maker", label: "Maker", icon: <path strokeLinecap="round" d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" /> },
  { id: "settings", label: "Settings", icon: <><path strokeLinecap="round" d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></> },
];

const PLUS = <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>;

interface NavProps {
  active: MainTab | null;
  onTab: (tab: MainTab) => void;
  onNewScene: () => void;
}

interface TopBarProps extends NavProps {
  /** Provider and model, e.g. "OpenRouter · GLM 5.4". */
  modelLabel: string;
  connected: boolean;
  onModel: () => void;
}

/** Desktop navigation, fixed at the top (lg and up). */
export function TopBar({ active, onTab, onNewScene, modelLabel, connected, onModel }: TopBarProps) {
  return (
    <header className="hidden lg:flex fixed top-0 left-0 right-0 z-[55] h-16 items-center gap-8 px-7 bg-raised border-b border-line">
      <button onClick={() => onTab("stories")} className="font-story text-[21px] font-medium tracking-[-0.01em] text-fg" aria-label="Roleplay Studio, go to Stories">
        Roleplay <span className="text-pen">Studio</span>
      </button>
      <nav className="flex h-full items-stretch gap-1" aria-label="Main">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => onTab(tab.id)}
            aria-current={active === tab.id ? "page" : undefined}
            className={`px-3 text-[15px] border-b-2 transition-colors ${
              active === tab.id ? "border-pen text-fg font-medium" : "border-transparent text-fg-muted hover:text-fg"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      <div className="flex-1" />
      <ModelChip label={modelLabel} connected={connected} onClick={onModel} />
      <ActivityBell />
      <button onClick={onNewScene} className="btn-pen h-10 px-5 text-[15px] gap-2">
        {PLUS}
        New scene
      </button>
    </header>
  );
}

/** Phone navigation, fixed at the bottom (below lg). */
export function BottomBar({ active, onTab, onNewScene }: NavProps) {
  const tab = (t: (typeof TABS)[number]) => (
    <button
      key={t.id}
      onClick={() => onTab(t.id)}
      aria-current={active === t.id ? "page" : undefined}
      className={`flex flex-col items-center justify-center gap-1 text-[11.5px] ${active === t.id ? "text-pen font-semibold" : "text-fg-muted"}`}
    >
      <svg className="w-[22px] h-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">{t.icon}</svg>
      {t.label}
    </button>
  );
  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-50 h-[76px] pb-[env(safe-area-inset-bottom)] bg-raised border-t border-line grid grid-cols-5"
      aria-label="Main"
    >
      {tab(TABS[0])}
      {tab(TABS[1])}
      <div className="flex items-start justify-center">
        <button
          onClick={onNewScene}
          className="-mt-1 w-14 h-14 rounded-2xl bg-fg text-page flex items-center justify-center shadow-[0_6px_16px_rgba(24,24,27,0.25)]"
          aria-label="New scene"
        >
          {PLUS}
        </button>
      </div>
      {tab(TABS[2])}
      {tab(TABS[3])}
    </nav>
  );
}

/** Small pill showing which model answers; opens the connection settings. */
export function ModelChip({ label, connected, onClick }: { label: string; connected: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="h-8 max-w-[150px] lg:max-w-[280px] px-3 rounded-full border border-line-strong bg-raised flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-soft hover:bg-sunken transition-colors"
      title="Connection and model"
    >
      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${connected ? "bg-ok" : "bg-line-strong"}`} aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}
