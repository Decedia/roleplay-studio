"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useTheme } from "next-themes";
import { SettingsPage, Card, SectionLabel, Row, Slider, Chevron, inputClass } from "./ui";
import { Sheet } from "@/components/app/Sheet";
import { ScriptText } from "@/components/chat/components";
import { THEMES, isHexColor, type ThemeId } from "@/lib/theme";
import {
  BUBBLE_STYLES,
  COLOR_SLOTS,
  FONTS,
  USER_FONT_PREFIX,
  fontFamily,
  makesLoop,
  newCustomTheme,
  resolveColor,
  type BubbleStyle,
  type ColorSlot,
  type CustomTheme,
} from "@/lib/custom-theme";
import {
  deleteCustomTheme,
  getActiveId,
  getCustomThemes,
  getServerThemes,
  setActiveCustom,
  subscribeThemes,
  upsertCustomTheme,
} from "@/lib/theme-store";
import { addUserFont, getServerUserFonts, getUserFonts, removeUserFont, subscribeUserFonts } from "@/lib/user-fonts";
import { useAccent } from "@/lib/accent-store";

const SAMPLE =
  'Rain taps the inn windows.\n[[Mira]] "Rough night out there?" *She slides a mug across.*\n[[Tom]] "Leave the traveler be, Mira." (Another stray, he thinks.)';
const SAMPLE_YOU = '"Rough enough." *I shake the rain off my cloak.*';

export function useCustomThemes() {
  return useSyncExternalStore(subscribeThemes, getCustomThemes, getServerThemes);
}
export function useUserFonts() {
  return useSyncExternalStore(subscribeUserFonts, getUserFonts, getServerUserFonts);
}

function Swatch({ color, size = 28 }: { color: string | null; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="rounded-full flex-shrink-0 border border-line-strong"
      style={{
        width: size,
        height: size,
        background: color ?? "conic-gradient(#B24A1C, #1F6F6B, #8A6A12, #3E7C3A, #A3376A, #7A5230, #B24A1C)",
      }}
    />
  );
}

function sourceLabel(theme: CustomTheme, slot: ColorSlot): string {
  const src = theme.colors[slot] ?? "theme";
  if (isHexColor(src)) return src.toUpperCase();
  if (src.startsWith("same:")) return `Same as ${COLOR_SLOTS.find((s) => s.id === src.slice(5))?.name ?? "?"}`;
  if (slot === "bubble") return "Each character's color";
  if (slot === "accent") return "Accent setting";
  return "Theme default";
}

function OptionRow({ on, onClick, disabled, children, hint }: { on: boolean; onClick: () => void; disabled?: boolean; children: ReactNode; hint?: string }) {
  return (
    <button
      role="radio"
      aria-checked={on}
      disabled={disabled}
      onClick={onClick}
      className={`w-full min-h-[52px] flex items-center gap-3 px-1 text-left border-b border-line last:border-b-0 transition-colors disabled:opacity-40 ${on ? "" : "hover:bg-sunken/60"}`}
    >
      {children}
      <span className="flex-1" />
      {hint && <span className="text-[12px] text-fg-muted">{hint}</span>}
      <span className={`w-5 h-5 rounded-full border-2 flex-shrink-0 ${on ? "border-pen bg-pen shadow-[inset_0_0_0_3px_var(--color-page)]" : "border-line-strong"}`} aria-hidden="true" />
    </button>
  );
}

function ColorSheet({ theme, slot, accent, onPick, onClose }: { theme: CustomTheme; slot: ColorSlot; accent: string; onPick: (src: string) => void; onClose: () => void }) {
  const info = COLOR_SLOTS.find((s) => s.id === slot)!;
  const src = theme.colors[slot] ?? "theme";
  const current = resolveColor(theme, slot, accent);
  const [hex, setHex] = useState(isHexColor(src) ? src.toUpperCase() : (current ?? "#888888").toUpperCase());
  const asDefault = { ...theme, colors: { ...theme.colors, [slot]: "theme" } };
  return (
    <Sheet label={info.name} onClose={onClose}>
      <h2 className="m-0 font-story text-[22px] font-medium text-fg">{info.name}</h2>
      <p className="m-0 mt-0.5 mb-3 text-[13px] text-fg-muted">{info.hint}</p>
      <div role="radiogroup" aria-label={info.name}>
        <OptionRow on={src === "theme"} onClick={() => onPick("theme")}>
          <Swatch color={resolveColor(asDefault, slot, accent)} />
          <span className="text-[15px] text-fg">{sourceLabel(asDefault, slot)}</span>
        </OptionRow>
        <p className="m-0 pt-4 pb-1 label-mono">Same as</p>
        {COLOR_SLOTS.filter((s) => s.id !== slot).map((s) => {
          const loop = makesLoop(theme, slot, s.id);
          return (
            <OptionRow key={s.id} on={src === `same:${s.id}`} disabled={loop} onClick={() => onPick(`same:${s.id}`)} hint={loop ? "Follows this one" : undefined}>
              <Swatch color={resolveColor(theme, s.id, accent)} />
              <span className="text-[15px] text-fg">{s.name}</span>
            </OptionRow>
          );
        })}
        <p className="m-0 pt-4 pb-2 label-mono">Your own color</p>
        <div className="flex items-center gap-3">
          <label className={`relative w-12 h-12 rounded-full cursor-pointer flex-shrink-0 ${isHexColor(src) ? "shadow-[0_0_0_2px_var(--color-page),0_0_0_4px_var(--color-fg)]" : "border border-line-strong"}`} style={{ background: hex }}>
            <input
              type="color"
              aria-label={`Pick a color for ${info.name}`}
              value={isHexColor(hex) ? hex : "#888888"}
              onChange={(e) => {
                const v = e.target.value.toUpperCase();
                setHex(v);
                onPick(v);
              }}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
          </label>
          <input
            aria-label="Hex color"
            value={hex}
            maxLength={7}
            onChange={(e) => {
              const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
              setHex(v.toUpperCase());
              if (isHexColor(v)) onPick(v.toUpperCase());
            }}
            className={`${inputClass} font-mono uppercase`}
          />
        </div>
      </div>
    </Sheet>
  );
}

function FontSheet({ title, value, onPick, onClose }: { title: string; value: string; onPick: (id: string) => void; onClose: () => void }) {
  const userFonts = useUserFonts();
  return (
    <Sheet label={title} onClose={onClose}>
      <h2 className="m-0 mb-2 font-story text-[22px] font-medium text-fg">{title}</h2>
      <div role="radiogroup" aria-label={title}>
        {FONTS.map((f) => (
          <OptionRow key={f.id} on={value === f.id} onClick={() => onPick(f.id)} hint={f.kind}>
            <span className="text-[18px] text-fg" style={{ fontFamily: f.family }}>{f.name}</span>
          </OptionRow>
        ))}
        {userFonts.length > 0 && <p className="m-0 pt-4 pb-1 label-mono">Your fonts</p>}
        {userFonts.map((f) => (
          <OptionRow key={f.id} on={value === USER_FONT_PREFIX + f.id} onClick={() => onPick(USER_FONT_PREFIX + f.id)}>
            <span className="text-[18px] text-fg" style={{ fontFamily: fontFamily(USER_FONT_PREFIX + f.id, "inherit") }}>{f.name}</span>
          </OptionRow>
        ))}
      </div>
      <p className="m-0 mt-3 text-[12.5px] text-fg-muted">Add your own font files at the bottom of the theme page.</p>
    </Sheet>
  );
}

/** Small drawing of each bubble style for the picker. */
function BubbleSample({ style }: { style: BubbleStyle }) {
  const radius = style === "soft" ? "3px 10px 10px 10px" : style === "round" ? "12px" : style === "square" ? "3px" : "0";
  const youRadius = style === "soft" ? "10px 3px 10px 10px" : radius;
  const char: CSSProperties =
    style === "outline" ? { boxShadow: "inset 0 0 0 1.5px var(--color-fg-muted)" }
    : style === "script" ? { boxShadow: "inset 2px 0 0 var(--color-pen)" }
    : { background: "color-mix(in oklab, var(--color-pen) 18%, transparent)" };
  const you: CSSProperties =
    style === "outline" ? { boxShadow: "inset 0 0 0 1.5px var(--color-you)" }
    : style === "script" ? { boxShadow: "inset -2px 0 0 var(--color-you)" }
    : { background: "var(--color-you)" };
  return (
    <span className="flex flex-col gap-1.5 w-full" aria-hidden="true">
      <span className="h-4 w-[70%]" style={{ borderRadius: radius, ...char }} />
      <span className="h-4 w-[55%] self-end" style={{ borderRadius: youRadius, ...you }} />
    </span>
  );
}

export function ThemeEditor({ id, onBack }: { id: string; onBack: () => void }) {
  const themes = useCustomThemes();
  const userFonts = useUserFonts();
  const [accent] = useAccent();
  const { setTheme } = useTheme();
  const theme = themes.find((t) => t.id === id);
  const [colorSlot, setColorSlot] = useState<ColorSlot | null>(null);
  const [fontSheet, setFontSheet] = useState<"story" | "ui" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [fontError, setFontError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Editing a theme shows it live: make it the active one.
  useEffect(() => {
    if (theme && getActiveId() !== theme.id) {
      setActiveCustom(theme.id);
      setTheme(theme.base);
    }
  }, [theme, setTheme]);

  if (!theme) {
    return (
      <SettingsPage title="Theme" onBack={onBack}>
        <p className="m-0 text-fg-muted">This theme was deleted.</p>
      </SettingsPage>
    );
  }

  const update = (patch: Partial<CustomTheme>) => upsertCustomTheme({ ...theme, ...patch });
  const setColor = (slot: ColorSlot, src: string) => {
    const colors = { ...theme.colors };
    if (src === "theme") delete colors[slot];
    else colors[slot] = src;
    update({ colors });
  };
  const fontName = (fid: string) =>
    fid.startsWith(USER_FONT_PREFIX) ? userFonts.find((f) => USER_FONT_PREFIX + f.id === fid)?.name ?? "Missing font" : FONTS.find((f) => f.id === fid)?.name ?? fid;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFontError(null);
    setAdding(true);
    try {
      const font = await addUserFont(file);
      update({ storyFont: USER_FONT_PREFIX + font.id });
    } catch (e) {
      setFontError(e instanceof Error ? e.message : "Could not add that font.");
    } finally {
      setAdding(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <SettingsPage title={theme.name || "Untitled theme"} onBack={onBack}>
      <div className="sticky top-[60px] z-30 -mx-4 sm:-mx-5 px-4 sm:px-5 pt-1 pb-3 bg-page/95 backdrop-blur">
        <div className="rounded-2xl border border-line bg-raised px-4 py-3 flex flex-col gap-2.5 max-h-[250px] overflow-y-auto" aria-label="Preview">
          <ScriptText content={SAMPLE} mainCharacter="Mira" />
          <ScriptText content={SAMPLE_YOU} isUser />
          <div className="flex items-center gap-2 pt-1">
            <span className="btn-pen h-8 px-3 text-[13px]">Send</span>
            <span className="text-[13px] text-fg-muted font-sans">Menus use {fontName(theme.uiFont)}</span>
          </div>
        </div>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="label-mono px-1">Name</span>
        <input value={theme.name} maxLength={40} onChange={(e) => update({ name: e.target.value })} className={inputClass} placeholder="My theme" />
      </label>

      <SectionLabel>Starts from</SectionLabel>
      <div role="radiogroup" aria-label="Starts from" className="grid grid-cols-4 gap-2">
        {THEMES.map((t) => (
          <button
            key={t.id}
            role="radio"
            aria-checked={theme.base === t.id}
            onClick={() => {
              update({ base: t.id as ThemeId });
              setTheme(t.id);
            }}
            className={`rounded-xl p-1.5 flex flex-col items-center gap-1 bg-raised ${theme.base === t.id ? "border-2 border-fg" : "border border-line-strong"}`}
          >
            <span className="w-full h-8 rounded-lg" style={{ background: t.page, boxShadow: `inset 0 0 0 1px ${t.line}` }} aria-hidden="true">
              <span className="block mt-2.5 mx-2 h-1.5 rounded-full" style={{ background: t.fg }} />
            </span>
            <span className="text-[12px] text-fg">{t.name}</span>
          </button>
        ))}
      </div>

      {(["page", "story"] as const).map((group) => (
        <div key={group} className="flex flex-col gap-2">
          <SectionLabel>{group === "page" ? "App colors" : "Story colors"}</SectionLabel>
          <Card>
            {COLOR_SLOTS.filter((s) => s.group === group).map((s) => (
              <Row key={s.id} title={s.name} hint={sourceLabel(theme, s.id)} onClick={() => setColorSlot(s.id)}>
                <Swatch color={resolveColor(theme, s.id, accent)} />
                <Chevron />
              </Row>
            ))}
          </Card>
        </div>
      ))}

      <SectionLabel>Bubbles</SectionLabel>
      <div role="radiogroup" aria-label="Bubble style" className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {BUBBLE_STYLES.map((b) => (
          <button
            key={b.id}
            role="radio"
            aria-checked={theme.bubble === b.id}
            onClick={() => update({ bubble: b.id })}
            className={`rounded-xl p-2.5 flex flex-col gap-2 text-left bg-raised ${theme.bubble === b.id ? "border-2 border-fg" : "border border-line-strong"}`}
          >
            <BubbleSample style={b.id} />
            <span>
              <span className="block text-[13.5px] font-medium text-fg">{b.name}</span>
              <span className="block text-[11.5px] leading-snug text-fg-muted">{b.hint}</span>
            </span>
          </button>
        ))}
      </div>
      {(theme.bubble === "soft" || theme.bubble === "round" || theme.bubble === "square") && (
        <Card className="px-4 py-3">
          <p className="m-0 mb-1 text-[15px] font-medium text-fg">Bubble color strength</p>
          <Slider label="Bubble color strength" value={theme.tint} min={4} max={40} step={2} onChange={(v) => update({ tint: v })} left="Faint" right="Strong" />
        </Card>
      )}

      <SectionLabel>Fonts</SectionLabel>
      <Card>
        <Row title="Story font" hint={fontName(theme.storyFont)} onClick={() => setFontSheet("story")}>
          <span className="text-[20px] text-fg" style={{ fontFamily: fontFamily(theme.storyFont, "serif") }} aria-hidden="true">Aa</span>
          <Chevron />
        </Row>
        <Row title="Menu font" hint={fontName(theme.uiFont)} onClick={() => setFontSheet("ui")}>
          <span className="text-[20px] text-fg" style={{ fontFamily: fontFamily(theme.uiFont, "sans-serif") }} aria-hidden="true">Aa</span>
          <Chevron />
        </Row>
        <div className="px-4 py-3">
          <p className="m-0 mb-1 text-[15px] font-medium text-fg">Story text size <span className="text-fg-muted font-normal">{theme.textSize}%</span></p>
          <Slider label="Story text size" value={theme.textSize} min={85} max={130} step={5} onChange={(v) => update({ textSize: v })} left="Smaller" right="Bigger" />
        </div>
      </Card>

      <SectionLabel>Your fonts</SectionLabel>
      <Card className="p-4 flex flex-col gap-3">
        <p className="m-0 text-[13px] text-fg-muted">Add a .ttf, .otf, .woff or .woff2 file. It stays on this device and is not uploaded.</p>
        {userFonts.map((f) => (
          <div key={f.id} className="flex items-center gap-3">
            <span className="flex-1 min-w-0 truncate text-[17px] text-fg" style={{ fontFamily: fontFamily(USER_FONT_PREFIX + f.id, "inherit") }}>{f.name}</span>
            <button onClick={() => void removeUserFont(f.id)} className="h-9 px-3 rounded-lg text-[13px] text-pen hover:bg-pen-tint">Remove</button>
          </div>
        ))}
        {fontError && <p role="alert" className="m-0 rounded-xl border border-pen-line bg-pen-tint px-3 py-2 text-[13px] text-pen">{fontError}</p>}
        <input ref={fileRef} type="file" accept=".ttf,.otf,.woff,.woff2,font/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        <button onClick={() => fileRef.current?.click()} disabled={adding} className="btn-quiet self-start">
          {adding ? "Adding..." : "Add a font file"}
        </button>
      </Card>

      <div className="flex flex-wrap gap-2 pt-2">
        <button
          className="btn-quiet"
          onClick={() => {
            const copy = { ...newCustomTheme(theme.base, `${theme.name || "Theme"} copy`), colors: { ...theme.colors }, bubble: theme.bubble, tint: theme.tint, storyFont: theme.storyFont, uiFont: theme.uiFont, textSize: theme.textSize };
            upsertCustomTheme(copy);
            setActiveCustom(copy.id);
            onBack();
          }}
        >
          Duplicate
        </button>
        <button className="btn-quiet" onClick={() => update({ colors: {}, bubble: "soft", tint: 12, storyFont: "newsreader", uiFont: "inter", textSize: 100 })}>
          Reset all parts
        </button>
        <button
          className={`btn-quiet ${confirmDelete ? "!border-pen !text-pen" : ""}`}
          onClick={() => {
            if (!confirmDelete) return setConfirmDelete(true);
            deleteCustomTheme(theme.id);
            setTheme(theme.base);
            onBack();
          }}
        >
          {confirmDelete ? "Tap again to delete" : "Delete theme"}
        </button>
      </div>

      {colorSlot && (
        <ColorSheet theme={theme} slot={colorSlot} accent={accent} onPick={(src) => setColor(colorSlot, src)} onClose={() => setColorSlot(null)} />
      )}
      {fontSheet && (
        <FontSheet
          title={fontSheet === "story" ? "Story font" : "Menu font"}
          value={fontSheet === "story" ? theme.storyFont : theme.uiFont}
          onPick={(fid) => update(fontSheet === "story" ? { storyFont: fid } : { uiFont: fid })}
          onClose={() => setFontSheet(null)}
        />
      )}
    </SettingsPage>
  );
}
