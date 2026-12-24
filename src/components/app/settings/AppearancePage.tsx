"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { SettingsPage, Card, SectionLabel, SwitchRow } from "./ui";
import { ACCENTS, ACCENT_STORAGE_KEY, DEFAULT_ACCENT, THEMES, applyAccent, isHexColor, type ThemeId } from "@/lib/theme";

// The saved accent (swatch id or "#rrggbb"), shared by every reader on the page.
const accentListeners = new Set<() => void>();
function readAccent(): string {
  try {
    return localStorage.getItem(ACCENT_STORAGE_KEY) || DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
}
function subscribeAccent(cb: () => void) {
  accentListeners.add(cb);
  return () => accentListeners.delete(cb);
}
function saveAccent(value: string) {
  try {
    if (value === DEFAULT_ACCENT) localStorage.removeItem(ACCENT_STORAGE_KEY);
    else localStorage.setItem(ACCENT_STORAGE_KEY, value);
  } catch {}
  applyAccent(value);
  accentListeners.forEach((cb) => cb());
}

export function useAccent(): [string, (value: string) => void] {
  const accent = useSyncExternalStore(subscribeAccent, readAccent, () => DEFAULT_ACCENT);
  return [accent, saveAccent];
}

export function accentName(accent: string): string {
  return isHexColor(accent) ? "Custom" : ACCENTS.find((a) => a.id === accent)?.name ?? "Red";
}

/** "Night · Red" for the Settings row. */
export function useAppearanceLabel(): string | undefined {
  const { theme, resolvedTheme } = useTheme();
  const [accent] = useAccent();
  if (!resolvedTheme) return undefined;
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

export function AppearancePage({ onBack }: { onBack: () => void }) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [accent, setAccent] = useAccent();
  const followDevice = theme === "system";
  const current = THEMES.find((t) => t.id === resolvedTheme) ?? THEMES[0];
  const custom = isHexColor(accent) ? accent : null;
  const shade = (a: (typeof ACCENTS)[number], dark: boolean) => (dark ? a.dark : a.light);
  const accentFor = (dark: boolean) => custom ?? shade(ACCENTS.find((a) => a.id === accent) ?? ACCENTS[0], dark);

  return (
    <SettingsPage title="Appearance" onBack={onBack}>
      <SectionLabel>Theme</SectionLabel>
      <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => {
          const on = !followDevice && current.id === t.id;
          const live = followDevice && current.id === t.id;
          return (
            <button
              key={t.id}
              role="radio"
              aria-checked={on}
              onClick={() => setTheme(t.id as ThemeId)}
              className={`relative rounded-2xl p-2 text-left bg-raised transition-colors ${on ? "border-2 border-fg" : "border border-line-strong hover:bg-sunken/60"}`}
            >
              <span className="block rounded-xl h-[92px] p-2.5 overflow-hidden" style={{ background: t.page, boxShadow: `inset 0 0 0 1px ${t.line}` }} aria-hidden="true">
                <span className="block rounded-lg p-2 h-full" style={{ background: t.raised, boxShadow: `inset 0 0 0 1px ${t.line}` }}>
                  <span className="block h-1.5 w-[70%] rounded-full" style={{ background: t.fg }} />
                  <span className="block h-1.5 w-[90%] rounded-full mt-1.5 opacity-40" style={{ background: t.fg }} />
                  <span className="block h-1.5 w-[55%] rounded-full mt-1.5 opacity-40" style={{ background: t.fg }} />
                  <span className="block h-3.5 w-10 rounded-full mt-2.5" style={{ background: accentFor(t.dark) }} />
                </span>
              </span>
              <span className="block px-1.5 pt-2 pb-1">
                <span className="flex items-center gap-1.5 text-[15px] font-medium text-fg">
                  {t.name}
                  {live && <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-muted">Now</span>}
                </span>
                <span className="block text-[12.5px] text-fg-muted">{t.hint}</span>
              </span>
              {on && (
                <span className="absolute top-3.5 right-3.5 w-6 h-6 rounded-full bg-fg text-page flex items-center justify-center">
                  <Check />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <Card>
        <SwitchRow
          title="Match my device"
          hint="Paper when your device is light, Night when it is dark"
          checked={followDevice}
          onChange={(v) => setTheme(v ? "system" : current.id)}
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
