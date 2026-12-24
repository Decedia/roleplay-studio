"use client";

import { useState, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { SettingsPage, Card, SectionLabel, SwitchRow } from "./ui";
import { ACCENTS, DEFAULT_ACCENT, THEMES, isHexColor, type ThemeId } from "@/lib/theme";
import { useAccent, accentName } from "@/lib/accent-store";
import { newCustomTheme, resolveColor, type CustomTheme } from "@/lib/custom-theme";
import { getActiveId, setActiveCustom, upsertCustomTheme, subscribeThemes } from "@/lib/theme-store";
import { ThemeEditor, useCustomThemes } from "./ThemeEditor";

function useActiveCustomId(): string | null {
  return useSyncExternalStore(subscribeThemes, getActiveId, () => null);
}

/** "Night · Red" or a custom theme's name, for the Settings row. */
export function useAppearanceLabel(): string | undefined {
  const { theme, resolvedTheme } = useTheme();
  const [accent] = useAccent();
  const themes = useCustomThemes();
  const activeId = useActiveCustomId();
  if (!resolvedTheme) return undefined;
  const custom = themes.find((t) => t.id === activeId);
  if (custom) return custom.name || "Custom theme";
  const name = THEMES.find((t) => t.id === resolvedTheme)?.name ?? "Paper";
  return `${theme === "system" ? "Device" : name} · ${accentName(accent)}`;
}

function Check() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="m5 12 5 5 9-10" />
    </svg>
  );
}

function MiniPreview({ page, raised, line, fg, accent }: { page: string; raised: string; line: string; fg: string; accent: string }) {
  return (
    <span className="block rounded-xl h-[92px] p-2.5 overflow-hidden" style={{ background: page, boxShadow: `inset 0 0 0 1px ${line}` }} aria-hidden="true">
      <span className="block rounded-lg p-2 h-full" style={{ background: raised, boxShadow: `inset 0 0 0 1px ${line}` }}>
        <span className="block h-1.5 w-[70%] rounded-full" style={{ background: fg }} />
        <span className="block h-1.5 w-[90%] rounded-full mt-1.5 opacity-40" style={{ background: fg }} />
        <span className="block h-1.5 w-[55%] rounded-full mt-1.5 opacity-40" style={{ background: fg }} />
        <span className="block h-3.5 w-10 rounded-full mt-2.5" style={{ background: accent }} />
      </span>
    </span>
  );
}

function customPreview(t: CustomTheme, accent: string) {
  const base = THEMES.find((b) => b.id === t.base) ?? THEMES[0];
  return {
    page: resolveColor(t, "page", accent) ?? base.page,
    raised: resolveColor(t, "card", accent) ?? base.raised,
    line: base.line,
    fg: resolveColor(t, "text", accent) ?? base.fg,
    accent: resolveColor(t, "accent", accent) ?? "#C8372D",
  };
}

export function AppearancePage({ onBack }: { onBack: () => void }) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [accent, setAccent] = useAccent();
  const themes = useCustomThemes();
  const activeId = useActiveCustomId();
  const [editing, setEditing] = useState<string | null>(null);
  const activeCustom = themes.find((t) => t.id === activeId) ?? null;
  const followDevice = theme === "system" && !activeCustom;
  const current = THEMES.find((t) => t.id === resolvedTheme) ?? THEMES[0];
  const custom = isHexColor(accent) ? accent : null;
  const shade = (a: (typeof ACCENTS)[number], dark: boolean) => (dark ? a.dark : a.light);
  const accentFor = (dark: boolean) => custom ?? shade(ACCENTS.find((a) => a.id === accent) ?? ACCENTS[0], dark);

  if (editing) return <ThemeEditor id={editing} onBack={() => setEditing(null)} />;

  const pickBuiltIn = (id: ThemeId) => {
    setActiveCustom(null);
    setTheme(id);
  };
  const pickCustom = (t: CustomTheme) => {
    setActiveCustom(t.id);
    setTheme(t.base);
  };
  const createTheme = () => {
    const t = newCustomTheme(current.id, `My theme ${themes.length + 1}`);
    upsertCustomTheme(t);
    setActiveCustom(t.id);
    setEditing(t.id);
  };
  const cardClass = (on: boolean) => `relative w-full rounded-2xl p-2 text-left bg-raised transition-colors ${on ? "border-2 border-fg" : "border border-line-strong hover:bg-sunken/60"}`;
  const checkMark = (
    <span className="absolute top-3.5 right-3.5 w-6 h-6 rounded-full bg-fg text-page flex items-center justify-center pointer-events-none">
      <Check />
    </span>
  );

  return (
    <SettingsPage title="Appearance" onBack={onBack}>
      <SectionLabel>Theme</SectionLabel>
      <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => {
          const on = !followDevice && !activeCustom && current.id === t.id;
          const live = followDevice && current.id === t.id;
          return (
            <button key={t.id} role="radio" aria-checked={on} onClick={() => pickBuiltIn(t.id as ThemeId)} className={cardClass(on)}>
              <MiniPreview page={t.page} raised={t.raised} line={t.line} fg={t.fg} accent={accentFor(t.dark)} />
              <span className="block px-1.5 pt-2 pb-1">
                <span className="flex items-center gap-1.5 text-[15px] font-medium text-fg">
                  {t.name}
                  {live && <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-muted">Now</span>}
                </span>
                <span className="block text-[12.5px] text-fg-muted">{t.hint}</span>
              </span>
              {on && checkMark}
            </button>
          );
        })}
        {themes.map((t) => {
          const on = activeCustom?.id === t.id;
          return (
            <div key={t.id} className="relative">
              <button role="radio" aria-checked={on} onClick={() => pickCustom(t)} className={cardClass(on)}>
                <MiniPreview {...customPreview(t, accent)} />
                <span className="block px-1.5 pt-2 pb-1 pr-10">
                  <span className="block text-[15px] font-medium text-fg truncate">{t.name || "Untitled theme"}</span>
                  <span className="block text-[12.5px] text-fg-muted">Your theme</span>
                </span>
                {on && checkMark}
              </button>
              <button
                onClick={() => setEditing(t.id)}
                aria-label={`Edit ${t.name || "theme"}`}
                className="absolute bottom-3 right-3 w-9 h-9 rounded-lg flex items-center justify-center text-fg-soft hover:bg-sunken"
              >
                <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" /></svg>
              </button>
            </div>
          );
        })}
        <button onClick={createTheme} className="rounded-2xl border border-dashed border-line-strong p-2 min-h-[160px] flex flex-col items-center justify-center gap-2 text-fg-soft hover:bg-sunken/60">
          <span className="w-10 h-10 rounded-full bg-sunken flex items-center justify-center" aria-hidden="true">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
          </span>
          <span className="text-[15px] font-medium text-fg">New theme</span>
          <span className="text-[12px] text-fg-muted px-2 text-center">Colors, bubbles and fonts</span>
        </button>
      </div>
      <Card>
        <SwitchRow
          title="Match my device"
          hint="Paper when your device is light, Night when it is dark"
          checked={followDevice}
          onChange={(v) => { setActiveCustom(null); setTheme(v ? "system" : current.id); }}
        />
      </Card>

      <SectionLabel
        action={accent !== DEFAULT_ACCENT ? (
          <button onClick={() => setAccent(DEFAULT_ACCENT)} className="h-8 px-2.5 rounded-lg text-[13px] font-medium text-fg-soft hover:bg-sunken">Reset</button>
        ) : undefined}
      >
        Accent color
      </SectionLabel>
      <Card className="p-4 flex flex-col gap-4">
        <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Accent color">
          {ACCENTS.map((a) => {
            const on = accent === a.id;
            return (
              <button
                key={a.id}
                role="radio"
                aria-checked={on}
                aria-label={a.name}
                title={a.name}
                onClick={() => setAccent(a.id)}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-shadow ${on ? "shadow-[0_0_0_2px_var(--color-raised),0_0_0_4px_var(--color-fg)]" : ""}`}
                style={{ background: shade(a, current.dark), color: current.dark ? "#141210" : "#FFFFFF" }}
              >
                {on && <Check />}
              </button>
            );
          })}
          <label
            title="Pick any color"
            className={`relative w-10 h-10 rounded-full flex items-center justify-center cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-you ${custom ? "shadow-[0_0_0_2px_var(--color-raised),0_0_0_4px_var(--color-fg)]" : "border border-line-strong"}`}
            style={{ background: custom ?? "conic-gradient(#C8372D, #C2541A, #9A6B00, #2E7D46, #137574, #2F5BD3, #6B47C2, #B8326E, #C8372D)" }}
          >
            <input
              type="color"
              aria-label="Custom accent color"
              value={custom ?? accentFor(current.dark)}
              onChange={(e) => setAccent(e.target.value.toUpperCase())}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
            <span className="w-5 h-5 rounded-full bg-raised text-fg flex items-center justify-center" aria-hidden="true">
              {custom ? <Check /> : (
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
              )}
            </span>
          </label>
        </div>
        <p className="m-0 text-[13px] text-fg-muted">
          {custom ? <>Custom <span className="font-mono">{custom}</span>. Used as-is on every theme.</> : <>{accentName(accent)}. A lighter shade is used on dark themes.</>}
        </p>
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4" aria-hidden="true">
          <span className="btn-pen h-10 px-4 text-sm">Send</span>
          <span className="h-8 px-3 rounded-full border border-pen-line bg-pen-tint text-pen text-[13px] font-medium flex items-center">Narrate</span>
          <span className="text-pen text-[14px] font-medium underline underline-offset-2">Try again</span>
          <span className="relative w-11 h-6 rounded-full bg-pen" aria-hidden="true"><span className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-white" /></span>
        </div>
      </Card>
    </SettingsPage>
  );
}
