"use client";

import type { ReactNode } from "react";
import { ActivityBell } from "./Activity";

export interface SettingsRow {
  label: string;
  value?: string;
  icon: ReactNode;
  onClick: () => void;
}

export interface SettingsSection {
  title: string;
  rows: SettingsRow[];
}

/** The Settings tab: grouped rows, each opening one area. */
export function SettingsHome({ sections }: { sections: SettingsSection[] }) {
  return (
    <div className="mx-auto w-full max-w-[640px] px-5 pt-3 lg:pt-9 pb-28 lg:pb-12 flex flex-col gap-6">
      <header className="sticky top-0 z-30 -mx-5 px-5 py-2 bg-page/95 backdrop-blur flex items-center gap-1">
        <h1 className="flex-1 m-0 font-story text-[30px] lg:text-[40px] font-medium tracking-[-0.01em] text-fg">Settings</h1>
        <ActivityBell className="lg:hidden" />
      </header>
      {sections.map((section) => (
        <section key={section.title} className="flex flex-col gap-2">
          <h2 className="m-0 label-mono">{section.title}</h2>
          <div className="rounded-2xl border border-line bg-raised overflow-hidden">
            {section.rows.map((row) => (
              <button
                key={row.label}
                onClick={row.onClick}
                className="w-full min-h-[56px] flex items-center gap-3.5 px-3.5 text-left border-b border-line last:border-b-0 hover:bg-sunken/60 transition-colors"
              >
                <span className="w-9 h-9 rounded-xl bg-sunken text-fg-soft flex items-center justify-center flex-shrink-0" aria-hidden="true">
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">{row.icon}</svg>
                </span>
                <span className="flex-1 min-w-0 text-[16px] font-medium text-fg whitespace-nowrap">{row.label}</span>
                {row.value && <span className="text-[14px] text-fg-muted truncate max-w-[45%]">{row.value}</span>}
                <svg className="w-4 h-4 text-fg-muted flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m9 6 6 6-6 6" /></svg>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
