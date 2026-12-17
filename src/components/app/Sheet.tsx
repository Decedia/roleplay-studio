"use client";

import { useEffect, type ReactNode } from "react";

interface SheetProps {
  label: string;
  onClose: () => void;
  children: ReactNode;
}

/** Bottom sheet on phones, centred card on wider screens. Escape or the backdrop closes it. */
export function Sheet({ label, onClose, children }: SheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center">
      <button className="absolute inset-0 bg-[#18181B]/45" aria-label="Close" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="relative w-full sm:max-w-md bg-page rounded-t-3xl sm:rounded-3xl px-5 pt-3 pb-6 max-h-[85vh] overflow-y-auto"
      >
        <div className="w-10 h-1 rounded-full bg-line-strong mx-auto mb-3 sm:hidden" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}

interface SheetRowProps {
  icon: ReactNode;
  title: string;
  hint?: string;
  danger?: boolean;
  onClick: () => void;
}

/** One tappable action row inside a sheet. */
export function SheetRow({ icon, title, hint, danger, onClick }: SheetRowProps) {
  return (
    <button
      onClick={onClick}
      className={`w-full min-h-[52px] flex items-center gap-3.5 text-left border-b border-line last:border-b-0 hover:bg-sunken/60 transition-colors ${danger ? "text-pen" : "text-fg"}`}
    >
      <span className={`w-5 h-5 flex-shrink-0 ${danger ? "" : "text-fg-soft"}`} aria-hidden="true">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-medium">{title}</span>
        {hint && <span className="block text-[12.5px] text-fg-muted">{hint}</span>}
      </span>
    </button>
  );
}
