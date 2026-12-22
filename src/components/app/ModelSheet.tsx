"use client";

import type { Dispatch, SetStateAction } from "react";
import type { GlobalSettings, LLMProviderType, ThinkingLevel } from "@/lib/types";
import { Sheet } from "@/components/app/Sheet";
import { ToggleSwitch } from "@/components/ui/toggle-switch";

/** What the Thinking controls can do for a model. */
type ThinkingSupport =
  | { kind: "budget" }       // Gemini 2.5: off, or a budget
  | { kind: "level"; alwaysOn: boolean; levels: ThinkingLevel[] } // Gemini 3+
  | { kind: "effort" }       // OpenRouter: asks for an effort when on
  | { kind: "switch" }       // Z.AI: on or off, no levels
  | { kind: "auto" };        // the service decides; thinking shows if sent

export function thinkingSupport(provider: LLMProviderType, modelId: string): ThinkingSupport {
  if (provider === "open-router") return { kind: "effort" };
  if (provider === "zai") return { kind: "switch" };
  if (provider !== "google-ai-studio" && provider !== "google-vertex") return { kind: "auto" };
  const id = modelId.toLowerCase();
  const version = id.match(/gemini-(\d+)(?:\.(\d+))?/);
  if (!version) return { kind: "auto" };
  const major = Number(version[1]);
  const minor = Number(version[2] || 0);
  const isPro = id.includes("-pro");
  if (major === 2 && minor === 5) return isPro ? { kind: "level", alwaysOn: true, levels: ["LOW", "MEDIUM", "HIGH"] } : { kind: "budget" };
  if (major >= 3) return { kind: "level", alwaysOn: major >= 4 || isPro, levels: isPro ? ["LOW", "HIGH"] : ["LOW", "MEDIUM", "HIGH"] };
  return { kind: "auto" };
}

const LEVEL_NAMES: Record<ThinkingLevel, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High" };

interface ModelSheetProps {
  providerName: string;
  modelId: string;
  modelName?: string;
  provider: LLMProviderType;
  settings: GlobalSettings;
  setSettings: Dispatch<SetStateAction<GlobalSettings>>;
  onChangeModel: () => void;
  onMoreSettings: () => void;
  onClose: () => void;
}

/** The model in use and its Thinking controls, opened from the model chip or the scene panel. */
export function ModelSheet({ providerName, modelId, modelName, provider, settings, setSettings, onChangeModel, onMoreSettings, onClose }: ModelSheetProps) {
  const support = thinkingSupport(provider, modelId);
  const isGemini25Pro = support.kind === "level" && /gemini-2\.5/i.test(modelId);
  const on = support.kind === "level" && support.alwaysOn ? true : settings.enableThinking;
  const levels: ThinkingLevel[] = support.kind === "level" ? support.levels : ["LOW", "MEDIUM", "HIGH"];
  // Gemini 2.5 reads the budget; everything else reads the level.
  const usesBudget = support.kind === "budget" || isGemini25Pro;
  // An always-on model left on its default has no level picked yet.
  const picked: ThinkingLevel | null = !settings.enableThinking ? null : usesBudget
    ? (settings.thinkingBudget === "NONE" ? "LOW" : settings.thinkingBudget)
    : levels.includes(settings.thinkingLevel) ? settings.thinkingLevel : levels[levels.length - 1];
  const pick = (level: ThinkingLevel) =>
    setSettings((p) => ({ ...p, enableThinking: true, ...(usesBudget ? { thinkingBudget: level } : { thinkingLevel: level }) }));

  const showLevels = support.kind !== "auto" && support.kind !== "switch" && on;

  const hint =
    support.kind === "auto" ? "This service decides. Thinking shows above replies when the model sends it."
    : support.kind === "level" && support.alwaysOn ? "Always on for this model. You choose how hard it thinks."
    : support.kind === "effort" ? "Plans before it writes. Off uses the model's own default."
    : support.kind === "switch" ? "Plans before it writes. Slower, often better. This service has no levels."
    : "Plans before it writes. Slower, often better.";

  return (
    <Sheet label="Model" onClose={onClose}>
      <div className="flex flex-col gap-3.5">
        <h2 className="m-0 font-story text-[22px] font-medium text-fg">Model</h2>

        <button onClick={onChangeModel} className="min-h-[60px] rounded-[14px] border border-line-strong bg-raised px-3 py-2 flex items-center gap-2.5 text-left hover:bg-sunken/60">
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] font-medium text-fg truncate">{modelName || modelId.split("/").pop() || "No model chosen"}</span>
            <span className="block font-mono text-[11px] text-fg-muted truncate">{providerName}{modelId && modelName ? ` · ${modelId}` : ""}</span>
          </span>
          <span className="text-[13px] font-semibold text-pen flex-shrink-0">Change</span>
        </button>

        <div className="rounded-[14px] border border-line bg-raised overflow-hidden">
          <div className={`min-h-[60px] px-3.5 py-2.5 flex items-center gap-3 ${showLevels ? "border-b border-line" : ""}`}>
            <span className="flex-1 min-w-0">
              <span className="block text-[15px] font-medium text-fg">Thinking</span>
              <span className="block text-[12.5px] leading-snug text-fg-muted">{hint}</span>
            </span>
            {support.kind !== "auto" && !(support.kind === "level" && support.alwaysOn) && (
              <ToggleSwitch checked={settings.enableThinking} onCheckedChange={(v) => setSettings((p) => ({ ...p, enableThinking: v }))} />
            )}
          </div>
          {showLevels && (
            <div className="px-3.5 py-3 flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-fg">How hard to think</span>
              <div role="radiogroup" aria-label="How hard to think" className="flex gap-1 rounded-xl bg-sunken p-1">
                {levels.map((level) => (
                  <button
                    key={level}
                    role="radio"
                    aria-checked={picked === level}
                    onClick={() => pick(level)}
                    className={`flex-1 h-10 rounded-lg text-[13.5px] transition-colors ${picked === level ? "bg-raised text-fg font-semibold shadow-sm" : "text-fg-muted hover:text-fg"}`}
                  >
                    {LEVEL_NAMES[level]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <button onClick={onMoreSettings} className="btn-quiet h-11">More writing settings</button>
      </div>
    </Sheet>
  );
}
