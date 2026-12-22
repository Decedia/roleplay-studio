"use client";

import { DEFAULT_IMAGE_SETTINGS, SERVICE_NAMES, type ImageService, type ImageSettings } from "@/lib/image-gen";
import { Card, SectionLabel, Segmented, SettingsPage, SwitchRow, inputClass } from "./ui";

const SERVICES: { id: ImageService; free: boolean; hint: string }[] = [
  {
    id: "horde",
    free: true,
    hint: "No key needed. Your AI Horde key from Connection, if you have one, moves you up the queue. 30 s to a few minutes.",
  },
  {
    id: "cloudflare",
    free: true,
    hint: "A few seconds. Uses the account ID and token from Connection. About 60 neurons a picture, from the same 10,000 a day as chat.",
  },
  {
    id: "google",
    free: false,
    hint: "Paid: Google gives free keys no image quota. Uses your AI Studio key from Connection.",
  },
];

/** Settings › Images: who draws portraits, and how. */
export function ImagesPage({ settings, onChange, onBack, missing }: {
  settings: ImageSettings;
  onChange: (patch: Partial<ImageSettings>) => void;
  onBack: () => void;
  /** Per service, what Connection still needs, e.g. "Add your Cloudflare token". */
  missing: Partial<Record<ImageService, string>>;
}) {
  return (
    <SettingsPage title="Images" onBack={onBack}>
      <SectionLabel>Who draws portraits</SectionLabel>
      <Card className="overflow-hidden">
        <div role="radiogroup" aria-label="Who draws portraits">
          {SERVICES.map((s) => {
            const on = settings.service === s.id;
            return (
              <button
                key={s.id}
                role="radio"
                aria-checked={on}
                onClick={() => onChange({ service: s.id })}
                className={`w-full flex items-start gap-3 px-4 py-3 text-left border-b border-line last:border-b-0 ${on ? "bg-pen-tint" : "hover:bg-sunken/60"}`}
              >
                <span aria-hidden="true" className={`mt-0.5 w-[18px] h-[18px] rounded-full border-2 flex-shrink-0 ${on ? "border-pen bg-pen shadow-[inset_0_0_0_3px_var(--color-page)]" : "border-line-strong"}`} />
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-2 text-[15px] font-medium text-fg">
                    {SERVICE_NAMES[s.id]}
                    {s.free && <span className="font-mono text-[10px] font-semibold text-ok bg-[#E9F5EE] px-1.5 py-0.5 rounded">FREE</span>}
                  </span>
                  <span className="block text-[12.5px] leading-snug text-fg-muted mt-0.5">{s.hint}</span>
                  {on && missing[s.id] && <span className="block text-[12.5px] leading-snug text-pen mt-1">{missing[s.id]}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      {settings.service === "google" && (
        <label className="flex flex-col gap-1.5 px-1">
          <span className="text-[13px] font-semibold text-fg">Gemini image model</span>
          <input
            value={settings.googleModel}
            onChange={(e) => onChange({ googleModel: e.target.value.trim() || DEFAULT_IMAGE_SETTINGS.googleModel })}
            className={`${inputClass} font-mono text-[13px]`}
          />
        </label>
      )}

      <SectionLabel>Drawing</SectionLabel>
      <Card className="overflow-hidden">
        <SwitchRow
          title="Write looks with my chat model"
          hint="Turns a description into appearance only. Off: the description is used as it is, and you edit it."
          checked={settings.writeLooks}
          onChange={(v) => onChange({ writeLooks: v })}
        />
        <div className="min-h-[60px] flex items-center gap-3 px-4 py-3">
          <span className="flex-1 text-[15px] font-medium text-fg">Pictures each time</span>
          <div className="w-[150px]">
            <Segmented
              label="Pictures each time"
              value={String(settings.count) as "1" | "2" | "4"}
              options={[{ id: "1", label: "1" }, { id: "2", label: "2" }, { id: "4", label: "4" }]}
              onChange={(v) => onChange({ count: Number(v) as 1 | 2 | 4 })}
            />
          </div>
        </div>
      </Card>
      <p className="m-0 px-1 text-[12px] leading-snug text-fg-muted">Each style picks a fitting model for the service, so you don&apos;t need to know model names.</p>
    </SettingsPage>
  );
}
