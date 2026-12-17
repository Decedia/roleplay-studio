"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import type { FetchedModel } from "@/lib/providers";
import type { GlobalSettings, LLMProviderType } from "@/lib/types";
import { autoMaxTokens, limitsForModel, type ReplyLength } from "@/lib/token-limits";
import { Card, Field, Row, Segmented, Slider, SwitchRow, SettingsPage, inputClass } from "./ui";

type LengthChoice = ReplyLength | "custom";

const LENGTHS: { id: LengthChoice; label: string }[] = [
  { id: "short", label: "Short" },
  { id: "medium", label: "Medium" },
  { id: "long", label: "Long" },
  { id: "custom", label: "Custom" },
];

export const replyLengthLabel = (s: GlobalSettings) =>
  s.useCustomSize ? "Custom" : LENGTHS.find((l) => l.id === (s.replyLength ?? "medium"))!.label;

const k = (n: number) => (n >= 1000 ? `${Math.round(n / 1000).toLocaleString()}k` : n.toLocaleString());

interface WritingPageProps {
  onBack: () => void;
  globalSettings: GlobalSettings;
  setGlobalSettings: Dispatch<SetStateAction<GlobalSettings>>;
  activeProvider: LLMProviderType;
  model?: FetchedModel;
}

/** Writing and length: reply cap, creativity, memory window and reply behaviour. */
export function WritingPage({ onBack, globalSettings: s, setGlobalSettings, activeProvider, model }: WritingPageProps) {
  const [showExpert, setShowExpert] = useState(false);
  const choice: LengthChoice = s.useCustomSize ? "custom" : s.replyLength ?? "medium";
  const modelMax = model?.max_tokens;
  const modelContext = model?.context ?? Math.max(s.maxContextTokens, 128000);
  const isGoogle = activeProvider === "google-ai-studio" || activeProvider === "google-vertex";

  const setLength = (next: LengthChoice) =>
    setGlobalSettings((prev) => {
      if (next === "custom") return { ...prev, useCustomSize: true };
      const updated = { ...prev, useCustomSize: false, replyLength: next };
      return { ...updated, ...limitsForModel(updated, model) };
    });

  const setMemory = (tokens: number) =>
    setGlobalSettings((prev) => {
      const full = tokens >= modelContext;
      return prev.useCustomSize
        ? { ...prev, maxContextTokens: tokens }
        : { ...prev, memoryWindow: full ? undefined : tokens, maxContextTokens: Math.min(tokens, modelContext) };
    });

  return (
    <SettingsPage title="Writing and length" onBack={onBack}>
      <Card className="p-4 flex flex-col gap-3">
        <div>
          <h2 className="m-0 text-[15px] font-medium text-fg">Reply length</h2>
          <p className="m-0 text-[12.5px] text-fg-muted">The longest a reply can be. The story style decides the usual length.</p>
        </div>
        <Segmented label="Reply length" value={choice} options={LENGTHS} onChange={setLength} />
        {choice === "custom" ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Reply limit (tokens)">
              <input type="number" min={100} value={s.maxTokens} onChange={(e) => { const v = parseInt(e.target.value); if (v >= 100) setGlobalSettings((p) => ({ ...p, maxTokens: v })); }} className={inputClass} />
            </Field>
            <Field label="Memory (tokens)">
              <input type="number" min={1000} value={s.maxContextTokens} onChange={(e) => { const v = parseInt(e.target.value); if (v >= 1000) setGlobalSettings((p) => ({ ...p, maxContextTokens: v })); }} className={inputClass} />
            </Field>
          </div>
        ) : (
          <p className="m-0 label-mono">
            Up to {autoMaxTokens(model, choice).toLocaleString()} tokens{modelMax ? ` · model allows ${modelMax.toLocaleString()}` : ""}
          </p>
        )}
        <p className="m-0 text-[12px] leading-snug text-fg-muted">Replies that stop mid-sentence mean the limit is too low. Thinking models use part of it to think.</p>
      </Card>

      <Card className="p-4 flex flex-col gap-2">
        <h2 className="m-0 text-[15px] font-medium text-fg">Creativity</h2>
        <p className="m-0 text-[12.5px] text-fg-muted">Lower stays on track, higher surprises you. Now {s.temperature.toFixed(1)}.</p>
        <Slider label="Creativity" min={0} max={2} step={0.1} value={s.temperature} onChange={(v) => setGlobalSettings((p) => ({ ...p, temperature: v }))} left="Steady" right="Wild" />
      </Card>

      <Card className="p-4 flex flex-col gap-2">
        <h2 className="m-0 text-[15px] font-medium text-fg">Memory window</h2>
        <p className="m-0 text-[12.5px] text-fg-muted">How much of the story the model reads each time. Now {k(s.maxContextTokens)} tokens.</p>
        <Slider
          label="Memory window"
          min={4000}
          max={Math.max(modelContext, s.maxContextTokens)}
          step={1000}
          value={s.maxContextTokens}
          onChange={setMemory}
          left="Short · cheaper"
          right={`Long · ${k(Math.max(modelContext, s.maxContextTokens))}`}
        />
      </Card>

      <Card className="overflow-hidden">
        <SwitchRow title="Show thinking" hint="For models that think first" checked={s.enableThinking} onChange={(v) => setGlobalSettings((p) => ({ ...p, enableThinking: v }))} />
        {isGoogle && s.enableThinking && (
          <Row title="How hard to think" hint={s.modelId?.startsWith("gemini-2.5") ? "Gemini 2.5 thinking budget" : "Gemini 3 and newer"}>
            {s.modelId?.startsWith("gemini-2.5") ? (
              <select value={s.thinkingBudget} onChange={(e) => setGlobalSettings((p) => ({ ...p, thinkingBudget: e.target.value as GlobalSettings["thinkingBudget"] }))} className="h-10 rounded-xl border border-line-strong bg-page px-2 text-[14px]">
                <option value="NONE">Off</option>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </select>
            ) : (
              <select value={s.thinkingLevel} onChange={(e) => setGlobalSettings((p) => ({ ...p, thinkingLevel: e.target.value as GlobalSettings["thinkingLevel"] }))} className="h-10 rounded-xl border border-line-strong bg-page px-2 text-[14px]">
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </select>
            )}
          </Row>
        )}
        <SwitchRow title="Write live" hint="Words appear as they come" checked={s.enableStreaming} onChange={(v) => setGlobalSettings((p) => ({ ...p, enableStreaming: v }))} />
        <SwitchRow title="Chime when done" hint="Only when you're in another tab" checked={s.dingWhenUnfocused} onChange={(v) => setGlobalSettings((p) => ({ ...p, dingWhenUnfocused: v }))} />
      </Card>

      {showExpert ? (
        <Card className="p-4 flex flex-col gap-4">
          <h2 className="m-0 text-[15px] font-medium text-fg">Expert settings</h2>
          <div>
            <p className="m-0 mb-1 text-[13px] text-fg">Top P: {s.topP.toFixed(2)}</p>
            <Slider label="Top P" min={0} max={1} step={0.05} value={s.topP} onChange={(v) => setGlobalSettings((p) => ({ ...p, topP: v }))} left="Narrow" right="Wide" />
          </div>
          <div>
            <p className="m-0 mb-1 text-[13px] text-fg">Top K: {s.topK}</p>
            <Slider label="Top K" min={1} max={100} step={1} value={s.topK} onChange={(v) => setGlobalSettings((p) => ({ ...p, topK: v }))} left="1" right="100" />
          </div>
          <p className="m-0 text-[12px] text-fg-muted">Some models ignore these.</p>
        </Card>
      ) : (
        <button onClick={() => setShowExpert(true)} className="self-start px-1 text-[13.5px] font-semibold text-pen hover:text-pen-soft">Expert settings (top P, top K)</button>
      )}
    </SettingsPage>
  );
}
