"use client";

import type { ReactNode } from "react";
import { ToggleSwitch } from "@/components/ui/toggle-switch";

/** Full settings page: sticky back header and a centred column. */
export function SettingsPage({ title, onBack, action, children }: { title: string; onBack: () => void; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-full flex flex-col">
      <header className="sticky top-0 z-40 bg-page/95 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-[640px] px-3 sm:px-5 h-[60px] flex items-center gap-1">
          <button onClick={onBack} className="w-11 h-11 rounded-xl flex items-center justify-center text-fg-soft hover:bg-sunken" aria-label="Back">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6" /></svg>
          </button>
          <h1 className="flex-1 min-w-0 m-0 font-story text-[24px] font-medium text-fg truncate">{title}</h1>
          {action}
        </div>
      </header>
      <div className="flex-1 mx-auto w-full max-w-[640px] px-4 sm:px-5 pt-5 pb-28 lg:pb-12 flex flex-col gap-4">{children}</div>
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-raised ${className}`}>{children}</div>;
}

export function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-1 pt-2">
      <h2 className="m-0 label-mono">{children}</h2>
      {action}
    </div>
  );
}

/** Title + hint on the left, a control on the right. */
export function Row({ title, hint, children, onClick }: { title: ReactNode; hint?: ReactNode; children?: ReactNode; onClick?: () => void }) {
  const body = (
    <>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-medium text-fg">{title}</span>
        {hint && <span className="block text-[12.5px] leading-snug text-fg-muted mt-0.5">{hint}</span>}
      </span>
      {children}
    </>
  );
  const cls = "w-full min-h-[60px] flex items-center gap-3 px-4 py-3 text-left border-b border-line last:border-b-0";
  return onClick ? (
    <button onClick={onClick} className={`${cls} hover:bg-sunken/60 transition-colors`}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function SwitchRow({ title, hint, checked, onChange }: { title: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row title={title} hint={hint}>
      <ToggleSwitch checked={checked} onCheckedChange={onChange} />
    </Row>
  );
}

export const Chevron = () => (
  <svg className="w-4 h-4 text-fg-muted flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m9 6 6 6-6 6" /></svg>
);

/** Pill switcher with one choice selected. */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-xl bg-sunken p-1">
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`flex-1 min-w-0 h-10 rounded-lg px-2 text-[13.5px] transition-colors ${value === o.id ? "bg-raised text-fg font-semibold shadow-sm" : "text-fg-muted hover:text-fg"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Labelled range input with words at both ends. */
export function Slider({ value, min, max, step, onChange, left, right, label }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; left: string; right: string; label: string }) {
  return (
    <div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={Math.min(Math.max(value, min), max)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-pen h-8"
      />
      <div className="flex justify-between text-[12px] text-fg-muted">
        <span>{left}</span>
        <span>{right}</span>
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold text-fg">{label}</span>
      {children}
      {hint && <span className="text-[12px] leading-snug text-fg-muted">{hint}</span>}
    </label>
  );
}

export const inputClass = "w-full h-11 rounded-xl border border-line-strong bg-page px-3 text-[15px] text-fg placeholder:text-fg-muted focus:outline-none focus:border-pen";
export const areaClass = "w-full rounded-xl border border-line-strong bg-page px-3 py-2.5 text-[14px] leading-relaxed text-fg placeholder:text-fg-muted focus:outline-none focus:border-pen";
