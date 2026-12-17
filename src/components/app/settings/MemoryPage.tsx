"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { AVAILABLE_PROVIDERS, type FetchedModel } from "@/lib/providers";
import type { GlobalSettings, LLMProviderType, SummarizationSettings } from "@/lib/types";
import { Sheet } from "@/components/app/Sheet";
import { Card, Field, Segmented, SettingsPage, Slider, SwitchRow, areaClass, inputClass } from "./ui";

export const summaryLabel = (s: SummarizationSettings) => (s.enabled ? "Summaries on" : "Off");

interface MemoryPageProps {
  onBack: () => void;
  globalSettings: GlobalSettings;
  setGlobalSettings: Dispatch<SetStateAction<GlobalSettings>>;
  activeProvider: LLMProviderType;
  providerModels: Record<LLMProviderType, FetchedModel[]>;
  /** The open or last opened story, if any. */
  story?: { title: string; lines: number; summary?: string };
  isSummarizing: boolean;
  onSummarize: () => void;
  onEditSummary: (text: string) => void;
}

/** Memory: when long stories get summarized, and the current story's summary. */
export function MemoryPage({ onBack, globalSettings, setGlobalSettings, activeProvider, providerModels, story, isSummarizing, onSummarize, onEditSummary }: MemoryPageProps) {
  const s = globalSettings.summarization;
  const [editing, setEditing] = useState<string | null>(null);
  const [showModel, setShowModel] = useState(Boolean(s.provider || s.modelId));
  const set = (patch: Partial<SummarizationSettings>) => setGlobalSettings((prev) => ({ ...prev, summarization: { ...prev.summarization, ...patch } }));
  const summaryProvider = (s.provider || activeProvider) as LLMProviderType;
  const models = providerModels[summaryProvider] ?? [];

  return (
    <SettingsPage title="Memory" onBack={onBack}>
      <Card className="overflow-hidden">
        <SwitchRow title="Summarize old lines" hint="Keeps long stories within the model's memory" checked={s.enabled} onChange={(enabled) => set({ enabled })} />
      </Card>

      {s.enabled && (
        <>
          <Card className="p-4 flex flex-col gap-3">
            <h2 className="m-0 text-[15px] font-medium text-fg">When to summarize</h2>
            <Segmented
              label="When to summarize"
              value={s.trigger}
              onChange={(trigger) => set({ trigger })}
              options={[
                { id: "periodic", label: `Every ${s.periodicInterval} lines` },
                { id: "auto-length", label: "When long" },
                { id: "manual", label: "When I ask" },
              ]}
            />
            {s.trigger === "periodic" && (
              <Slider label="Lines between summaries" min={2} max={40} step={1} value={s.periodicInterval} onChange={(periodicInterval) => set({ periodicInterval })} left="2 lines" right="40 lines" />
            )}
            {s.trigger === "auto-length" && (
              <>
                <p className="m-0 text-[12.5px] text-fg-muted">After {s.messageThreshold} new lines or about {s.tokenThreshold.toLocaleString()} tokens, whichever comes first.</p>
                <Slider label="Lines before a summary" min={10} max={100} step={5} value={s.messageThreshold} onChange={(messageThreshold) => set({ messageThreshold })} left="10 lines" right="100 lines" />
                <Slider label="Tokens before a summary" min={2000} max={40000} step={1000} value={s.tokenThreshold} onChange={(tokenThreshold) => set({ tokenThreshold })} left="2k tokens" right="40k tokens" />
              </>
            )}
          </Card>

          <Card className="p-4 flex flex-col gap-2">
            <h2 className="m-0 text-[15px] font-medium text-fg">Keep word for word</h2>
            <p className="m-0 text-[12.5px] text-fg-muted">The newest {s.recentMessagesCount} lines are never summarized.</p>
            <Slider label="Lines kept word for word" min={2} max={40} step={1} value={s.recentMessagesCount} onChange={(recentMessagesCount) => set({ recentMessagesCount })} left="2 lines" right="40 lines" />
          </Card>

          <Card className="p-4 flex flex-col gap-3">
            <h2 className="m-0 text-[15px] font-medium text-fg">Summary detail</h2>
            <Segmented
              label="Summary detail"
              value={s.quality}
              onChange={(quality) => set({ quality })}
              options={[{ id: "fast", label: "Short" }, { id: "balanced", label: "Balanced" }, { id: "detailed", label: "Detailed" }]}
            />
            <p className="m-0 text-[12.5px] text-fg-muted">Up to {(s.summaryLength ?? 1000).toLocaleString()} tokens.</p>
            <Slider label="Summary length" min={200} max={4000} step={100} value={s.summaryLength ?? 1000} onChange={(summaryLength) => set({ summaryLength })} left="200" right="4,000" />
          </Card>
        </>
      )}

      {story && (
        <Card className="p-4 flex flex-col gap-3 bg-[#FFFDF8]">
          <div className="flex items-center justify-between gap-3">
            <span className="label-mono truncate">Story so far · {story.title}</span>
            <span className="label-mono flex-shrink-0">{story.lines} lines</span>
          </div>
          <p className="m-0 font-story text-[16px] leading-relaxed text-fg-soft whitespace-pre-wrap">
            {story.summary?.trim() || "No summary yet."}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setEditing(story.summary ?? "")} className="btn-quiet">Edit</button>
            <button onClick={onSummarize} disabled={!s.enabled || isSummarizing} className="btn-quiet">{isSummarizing ? "Summarizing…" : "Redo now"}</button>
          </div>
          {!s.enabled && <p className="m-0 text-[12px] text-fg-muted">Turn on summaries to make one.</p>}
        </Card>
      )}

      {s.enabled && (showModel ? (
        <Card className="p-4 flex flex-col gap-4">
          <h2 className="m-0 text-[15px] font-medium text-fg">Model for summaries</h2>
          <Field label="Service">
            <select value={s.provider || ""} onChange={(e) => set({ provider: e.target.value, modelId: "" })} className={inputClass}>
              <option value="">Same as the story</option>
              {AVAILABLE_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Model" hint={models.length ? undefined : "Connect this service once to see its models, or type an ID."}>
            <input list="summary-models" value={s.modelId || ""} onChange={(e) => set({ modelId: e.target.value })} placeholder="Same as the story" className={inputClass} />
            <datalist id="summary-models">
              {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </datalist>
          </Field>
          <Field label="Extra instructions">
            <textarea rows={3} value={s.instructions || ""} onChange={(e) => set({ instructions: e.target.value })} placeholder="For example: keep every promise and secret" className={areaClass} />
          </Field>
        </Card>
      ) : (
        <button onClick={() => setShowModel(true)} className="self-start px-1 text-[13.5px] font-semibold text-pen hover:text-pen-soft">Use a different model for summaries</button>
      ))}

      {editing !== null && (
        <Sheet label="Edit summary" onClose={() => setEditing(null)}>
          <div className="flex flex-col gap-3">
            <h2 className="m-0 font-story text-[22px] font-medium text-fg">Story so far</h2>
            <textarea autoFocus rows={12} value={editing} onChange={(e) => setEditing(e.target.value)} className={`${areaClass} font-story text-[15px]`} />
            <button onClick={() => { onEditSummary(editing); setEditing(null); }} className="btn-pen h-12">Save</button>
          </div>
        </Sheet>
      )}
    </SettingsPage>
  );
}
