"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { AVAILABLE_PROVIDERS, DEFAULT_KOBOLD_HORDE_MODEL, type FetchedModel } from "@/lib/providers";
import { ollamaBaseUrl } from "@/lib/providers/openai-compatible";
import type { ConnectionStatus, GlobalSettings, LLMProviderType, ProviderConfig, ProviderProfile, VertexLocation, VertexMode, ZaiRegion } from "@/lib/types";
import { LimitsBlock } from "./LimitsBlock";
import { limitsForModel } from "@/lib/token-limits";
import { Sheet } from "@/components/app/Sheet";
import { Card, Chevron, Field, SectionLabel, SettingsPage, areaClass, inputClass } from "./ui";

/** One line under each service name. */
const BLURBS: Record<LLMProviderType, string> = {
  "open-router": "Many models, some free",
  "google-ai-studio": "Gemini, free tier",
  groq: "Very fast",
  "nvidia-nim": "Free trial models",
  "kobold-horde": "Free, run by volunteers",
  "google-vertex": "Gemini on Google Cloud",
  cohere: "Command models",
  ollama: "Your own computer or server",
  stepfun: "Step models",
  zai: "GLM models, some free",
  cloudflare: "Open models, free every day",
  "custom-openai": "Any OpenAI-compatible address",
};

/** Where to get a key (or the program, for Ollama). Custom addresses have none. */
const KEY_LINKS: Partial<Record<LLMProviderType, { href: string; button: string }>> = {
  "open-router": { href: "https://openrouter.ai/settings/keys", button: "Get API key" },
  "google-ai-studio": { href: "https://aistudio.google.com/apikey", button: "Get API key" },
  groq: { href: "https://console.groq.com/keys", button: "Get API key" },
  "nvidia-nim": { href: "https://build.nvidia.com/settings/api-keys", button: "Get API key" },
  "kobold-horde": { href: "https://aihorde.net/register", button: "Get API key" },
  cohere: { href: "https://dashboard.cohere.com/api-keys", button: "Get API key" },
  stepfun: { href: "https://platform.stepfun.ai/interface-key", button: "Get API key" },
  zai: { href: "https://z.ai/manage-apikey/apikey-list", button: "Get API key" },
  cloudflare: { href: "https://dash.cloudflare.com/profile/api-tokens", button: "Get API token" },
  "google-vertex": { href: "https://docs.cloud.google.com/vertex-ai/generative-ai/docs/start/api-keys", button: "How to get a key" },
  ollama: { href: "https://ollama.com/download", button: "Download Ollama" },
};

const ExternalIcon = () => (
  <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
);

const OLLAMA_PRESETS = [
  { label: "Ollama on this computer", value: "http://localhost:11434/v1" },
  { label: "LM Studio", value: "http://localhost:1234/v1" },
  { label: "Jan", value: "http://localhost:1337/v1" },
  { label: "KoboldCpp", value: "http://localhost:5001/v1" },
  { label: "Text Generation WebUI", value: "http://localhost:5000/v1" },
];

const VERTEX_LOCATIONS: { id: VertexLocation; label: string }[] = [
  { id: "global", label: "Global (automatic)" },
  { id: "us-central1", label: "US Central (Iowa)" },
  { id: "us-east1", label: "US East (South Carolina)" },
  { id: "us-west1", label: "US West (Oregon)" },
  { id: "europe-west1", label: "Europe West (Belgium)" },
  { id: "europe-west4", label: "Europe West (Netherlands)" },
  { id: "asia-east1", label: "Asia East (Taiwan)" },
  { id: "asia-northeast1", label: "Asia Northeast (Tokyo)" },
  { id: "asia-southeast1", label: "Asia Southeast (Singapore)" },
];

const providerName = (id: LLMProviderType) => AVAILABLE_PROVIDERS.find((p) => p.id === id)?.name ?? id;
const isFree = (id: string, model?: FetchedModel) => Boolean(model?.free) || id.toLowerCase().includes("free");

interface ConnectionPageProps {
  onBack: () => void;
  providerConfigs: Record<LLMProviderType, ProviderConfig>;
  setProviderConfigs: Dispatch<SetStateAction<Record<LLMProviderType, ProviderConfig>>>;
  activeProvider: LLMProviderType;
  connectionStatus: Record<LLMProviderType, ConnectionStatus>;
  onConnect: (provider: LLMProviderType) => void;
  providerModels: Record<LLMProviderType, FetchedModel[]>;
  modelsFetching: Record<LLMProviderType, boolean>;
  globalSettings: GlobalSettings;
  setGlobalSettings: Dispatch<SetStateAction<GlobalSettings>>;
  selectProfile: (provider: LLMProviderType, profileId: string) => void;
  deleteProfile: (provider: LLMProviderType, profileId: string) => void;
}

/** Connection: the service in use, its key and model, and every other service. */
export function ConnectionPage(props: ConnectionPageProps) {
  const { providerConfigs, setProviderConfigs, activeProvider, connectionStatus, onConnect, globalSettings } = props;
  const [editing, setEditing] = useState<LLMProviderType>(activeProvider);
  const [showProfiles, setShowProfiles] = useState(false);
  const [showModels, setShowModels] = useState(false);

  const config = providerConfigs[editing];
  const profile = config?.profiles.find((p) => p.id === config.activeProfileId);
  const status = connectionStatus[editing];
  const isActive = editing === activeProvider;

  /** Change the shown service's profile, making a "Main" profile first if there is none. */
  const updateProfile = (patch: Partial<ProviderProfile>) => {
    setProviderConfigs((prev) => {
      const current = prev[editing];
      const existing = current.profiles.find((p) => p.id === current.activeProfileId);
      if (existing) {
        return { ...prev, [editing]: { ...current, profiles: current.profiles.map((p) => (p.id === existing.id ? { ...p, ...patch } : p)) } };
      }
      const created: ProviderProfile = {
        id: `${editing}-${Date.now()}`,
        name: "Main",
        createdAt: Date.now(),
        ...(editing === "kobold-horde" ? { selectedModel: DEFAULT_KOBOLD_HORDE_MODEL } : {}),
        ...patch,
      };
      return { ...prev, [editing]: { ...current, profiles: [...current.profiles, created], activeProfileId: created.id } };
    });
  };

  const addProfile = (name: string) => {
    const created: ProviderProfile = { id: `${editing}-${Date.now()}`, name, createdAt: Date.now() };
    setProviderConfigs((prev) => ({ ...prev, [editing]: { ...prev[editing], profiles: [...prev[editing].profiles, created], activeProfileId: created.id } }));
  };

  const keyField = (placeholder: string, label?: string, hint?: string) => (
    <Field
      label={label ?? (editing === "kobold-horde" ? "API key (optional)" : "API key")}
      hint={hint}
    >
      <input type="password" autoComplete="off" value={profile?.apiKey ?? ""} onChange={(e) => updateProfile({ apiKey: e.target.value })} placeholder={placeholder} className={`${inputClass} ${profile?.apiKey ? "font-mono" : ""}`} />
    </Field>
  );

  const fields = () => {
    switch (editing) {
      case "google-vertex":
        return (
          <>
            <Field label="Sign-in" hint="Express uses an API key. Full needs a service account file from Google Cloud.">
              <select value={profile?.vertexMode ?? "express"} onChange={(e) => updateProfile({ vertexMode: e.target.value as VertexMode })} className={inputClass}>
                <option value="express">Express (API key)</option>
                <option value="full">Full (service account)</option>
              </select>
            </Field>
            {profile?.vertexMode === "full" && (
              <Field label="Service account JSON">
                <textarea rows={4} value={profile?.serviceAccountJson ?? ""} onChange={(e) => updateProfile({ serviceAccountJson: e.target.value })} placeholder='{"type": "service_account", ...}' className={`${areaClass} font-mono text-[12px]`} />
              </Field>
            )}
            <Field label="Project ID">
              <input value={profile?.projectId ?? ""} onChange={(e) => updateProfile({ projectId: e.target.value })} placeholder="your-project-id" className={inputClass} />
            </Field>
            <Field label="Server location">
              <select value={profile?.vertexLocation ?? "global"} onChange={(e) => updateProfile({ vertexLocation: e.target.value as VertexLocation })} className={inputClass}>
                {VERTEX_LOCATIONS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </Field>
            {keyField("Google API key")}
          </>
        );
      case "custom-openai":
        return (
          <>
            <Field label="Address" hint="The base address of an OpenAI-compatible API, for example https://integrate.api.nvidia.com/v1">
              <input value={profile?.baseUrl ?? ""} onChange={(e) => updateProfile({ baseUrl: e.target.value })} placeholder="https://api.example.com/v1" className={inputClass} />
            </Field>
            {keyField("API key")}
          </>
        );
      case "ollama":
        return (
          <>
            <Field label="Program">
              <select
                value={OLLAMA_PRESETS.find((p) => p.value === ollamaBaseUrl(profile?.baseUrl))?.value ?? ""}
                onChange={(e) => e.target.value && updateProfile({ baseUrl: e.target.value, lastUsedPreset: e.target.value })}
                className={inputClass}
              >
                <option value="">Other address</option>
                {OLLAMA_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </Field>
            <Field label="Address" hint="Addresses on this computer are called straight from your browser. Start Ollama with OLLAMA_ORIGINS set to this website.">
              <input value={profile?.baseUrl ?? ""} onChange={(e) => updateProfile({ baseUrl: e.target.value, lastUsedPreset: "" })} placeholder="http://localhost:11434/v1" className={inputClass} />
            </Field>
          </>
        );
      case "kobold-horde":
        return keyField("Paste your key", undefined, "Without a key you wait behind everyone else.");
      case "zai":
        return (
          <>
            <Field label="Site" hint="A key only works on the site you made it on.">
              <select value={profile?.zaiRegion ?? "intl"} onChange={(e) => updateProfile({ zaiRegion: e.target.value as ZaiRegion })} className={inputClass}>
                <option value="intl">International (z.ai)</option>
                <option value="cn">China (bigmodel.cn)</option>
              </select>
            </Field>
            {keyField("Paste your key")}
          </>
        );
      case "cloudflare":
        return (
          <>
            <Field label="Account ID" hint="32 letters and numbers. In the Cloudflare dashboard, open Workers AI and choose Use REST API.">
              <input value={profile?.accountId ?? ""} onChange={(e) => updateProfile({ accountId: e.target.value.trim() })} placeholder="0123456789abcdef0123456789abcdef" className={`${inputClass} ${profile?.accountId ? "font-mono" : ""}`} />
            </Field>
            {keyField("Paste your token", "API token", "Make one with the Workers AI template.")}
          </>
        );
      default:
        return keyField("Paste your key");
    }
  };

  const models = props.providerModels[editing] ?? [];
  const modelId = isActive ? globalSettings.modelId : profile?.selectedModel ?? "";
  const model = models.find((m) => m.id === modelId);
  const shortId = modelId.split("/").pop() ?? "";

  const chooseModel = (id: string) => {
    const picked = models.find((m) => m.id === id) ?? { id, name: id, provider: editing };
    props.setGlobalSettings((prev) => ({ ...prev, modelId: id, ...limitsForModel(prev, picked) }));
    updateProfile({ selectedModel: id });
    setShowModels(false);
  };

  const statusText =
    status?.status === "connected" ? "Works" : status?.status === "testing" ? "Checking…" : status?.status === "error" ? "Didn't work" : "";

  return (
    <SettingsPage title="Connection" onBack={props.onBack}>
      <Card className="p-4 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <h2 className="flex-1 min-w-0 m-0 font-story text-[22px] font-medium text-fg truncate">{providerName(editing)}</h2>
          <button onClick={() => setShowProfiles(true)} className="label-mono h-9 px-3 rounded-full border border-line-strong hover:bg-sunken">
            Profile: {profile?.name ?? "Main"} ▾
          </button>
        </div>

        {KEY_LINKS[editing] && (
          <a
            href={KEY_LINKS[editing]!.href}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-quiet h-11 px-4 self-start inline-flex items-center gap-2 no-underline"
          >
            {KEY_LINKS[editing]!.button}
            <ExternalIcon />
          </a>
        )}

        {fields()}

        {status?.message && status.status !== "connected" && (
          <p className={`m-0 text-[13px] leading-snug ${status.status === "error" ? "text-pen" : "text-fg-muted"}`}>{status.message}</p>
        )}

        <div className="flex items-center gap-3">
          <button onClick={() => onConnect(editing)} className="btn-pen h-11 px-5">
            {isActive ? (status?.status === "connected" ? "Check again" : "Connect") : "Use this service"}
          </button>
          {isActive && statusText && (
            <span className={`text-[13px] font-semibold ${status?.status === "connected" ? "text-ok" : status?.status === "error" ? "text-pen" : "text-fg-muted"}`}>
              {status?.status === "connected" && "✓ "}{statusText}
            </span>
          )}
        </div>

        {isActive && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-fg">Model</span>
            <button onClick={() => setShowModels(true)} className="w-full min-h-[56px] rounded-xl border border-line-strong bg-page px-3 py-2 flex items-center gap-3 text-left hover:bg-sunken/60">
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-medium text-fg truncate">{model?.name || shortId || "Choose a model"}</span>
                {modelId && <span className="block font-mono text-[11px] text-fg-muted truncate">{modelId}</span>}
              </span>
              {modelId && isFree(modelId, model) && <span className="font-mono text-[10px] font-semibold text-ok bg-[#E9F5EE] px-1.5 py-0.5 rounded">FREE</span>}
              <Chevron />
            </button>
            {editing === "open-router" && (
              <span className="text-[12px] leading-snug text-fg-muted">Free models are shared and can be busy. If one is, try again in a minute or pick another.</span>
            )}
          </div>
        )}

        <LimitsBlock provider={editing} apiKey={profile?.apiKey ?? ""} />
      </Card>

      <SectionLabel>Other services</SectionLabel>
      <Card className="overflow-hidden">
        {AVAILABLE_PROVIDERS.filter((p) => p.id !== editing).map((p) => (
          <div key={p.id} className="flex items-center border-b border-line last:border-b-0">
            <button onClick={() => setEditing(p.id)} className="flex-1 min-w-0 min-h-[60px] flex items-center gap-3 pl-4 pr-2 py-2.5 text-left hover:bg-sunken/60">
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-medium text-fg">{p.name}</span>
                <span className="block text-[12.5px] text-fg-muted">{BLURBS[p.id]}</span>
              </span>
              {p.id === activeProvider && connectionStatus[p.id]?.status === "connected" ? (
                <span className="text-[12px] font-semibold text-ok">● In use</span>
              ) : (
                <Chevron />
              )}
            </button>
            {KEY_LINKS[p.id] && (
              <a
                href={KEY_LINKS[p.id]!.href}
                target="_blank"
                rel="noopener noreferrer"
                className="mr-3 h-9 px-3 rounded-full border border-line-strong flex items-center gap-1.5 text-[12.5px] font-semibold text-fg-soft hover:bg-sunken flex-shrink-0 no-underline"
                aria-label={`${KEY_LINKS[p.id]!.button} for ${p.name} (opens a new tab)`}
              >
                {p.id === "ollama" ? "Download" : p.id === "google-vertex" ? "Guide" : "Get key"}
                <ExternalIcon />
              </a>
            )}
          </div>
        ))}
      </Card>

      {showProfiles && (
        <ProfileSheet
          profiles={config?.profiles ?? []}
          activeId={config?.activeProfileId ?? null}
          onPick={(id) => { props.selectProfile(editing, id); setShowProfiles(false); }}
          onAdd={(name) => { addProfile(name); setShowProfiles(false); }}
          onDelete={(id) => props.deleteProfile(editing, id)}
          onClose={() => setShowProfiles(false)}
        />
      )}
      {showModels && (
        <ModelSheet
          models={models}
          loading={props.modelsFetching[editing]}
          selected={modelId}
          typeOnly={editing === "custom-openai"}
          onPick={chooseModel}
          onClose={() => setShowModels(false)}
        />
      )}
    </SettingsPage>
  );
}

function ProfileSheet({ profiles, activeId, onPick, onAdd, onDelete, onClose }: {
  profiles: ProviderProfile[];
  activeId: string | null;
  onPick: (id: string) => void;
  onAdd: (name: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  return (
    <Sheet label="Profiles" onClose={onClose}>
      <h2 className="m-0 mb-1 font-story text-[22px] font-medium text-fg">Profiles</h2>
      <p className="m-0 mb-3 text-[13px] text-fg-muted">Keep more than one key for the same service, and switch between them.</p>
      <div className="flex flex-col">
        {profiles.map((p) => (
          <div key={p.id} className="min-h-[52px] flex items-center gap-2 border-b border-line">
            <button onClick={() => onPick(p.id)} className="flex-1 min-w-0 h-[52px] flex items-center gap-3 text-left">
              <span className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${p.id === activeId ? "border-pen bg-pen shadow-[inset_0_0_0_3px_var(--color-page)]" : "border-line-strong"}`} aria-hidden="true" />
              <span className="text-[15px] text-fg truncate">{p.name}</span>
            </button>
            <button onClick={() => onDelete(p.id)} className="h-9 px-3 text-[13px] text-pen hover:bg-pen-tint rounded-lg">Delete</button>
          </div>
        ))}
      </div>
      <form className="flex gap-2 mt-4" onSubmit={(e) => { e.preventDefault(); onAdd(name.trim() || `Profile ${profiles.length + 1}`); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New profile name" className={inputClass} />
        <button type="submit" className="btn-pen h-11 px-4 flex-shrink-0">Add</button>
      </form>
    </Sheet>
  );
}

function ModelSheet({ models, loading, selected, typeOnly, onPick, onClose }: {
  models: FetchedModel[];
  loading?: boolean;
  selected: string;
  typeOnly: boolean;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(typeOnly ? selected : "");
  const q = query.trim().toLowerCase();
  const shown = models.filter((m) => m.id.toLowerCase().includes(q) || m.name?.toLowerCase().includes(q));
  const groups = [
    { label: "Free", items: shown.filter((m) => isFree(m.id, m)) },
    { label: "Paid", items: shown.filter((m) => !isFree(m.id, m)) },
  ].filter((g) => g.items.length > 0);
  const exact = models.some((m) => m.id.toLowerCase() === q);

  return (
    <Sheet label="Choose a model" onClose={onClose}>
      <h2 className="m-0 mb-3 font-story text-[22px] font-medium text-fg">Choose a model</h2>
      <form onSubmit={(e) => { e.preventDefault(); if (query.trim()) onPick(query.trim()); }}>
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={typeOnly ? "Model ID, for example gpt-4o" : "Search, or type a model ID"}
          className={inputClass}
        />
      </form>
      {typeOnly && <p className="m-0 mt-2 text-[12px] text-fg-muted">This service has no model list. Type the ID your endpoint uses and press Enter.</p>}
      {loading && <p className="m-0 mt-4 text-[13px] text-fg-muted">Loading models…</p>}
      {!typeOnly && !loading && models.length === 0 && <p className="m-0 mt-4 text-[13px] text-fg-muted">No list yet. Connect first, or type a model ID and press Enter.</p>}
      {q && !exact && (
        <button onClick={() => onPick(query.trim())} className="w-full mt-3 min-h-[48px] rounded-xl border border-dashed border-line-strong px-3 text-left text-[14px] text-fg hover:bg-sunken/60">
          Use “{query.trim()}”
        </button>
      )}
      <div className="mt-3 flex flex-col gap-3">
        {groups.map((g) => (
          <section key={g.label}>
            <h3 className="m-0 mb-1 label-mono">{g.label}</h3>
            {g.items.map((m) => (
              <button key={m.id} onClick={() => onPick(m.id)} className={`w-full min-h-[52px] flex items-center gap-3 px-2 py-2 text-left rounded-xl ${m.id === selected ? "bg-pen-tint" : "hover:bg-sunken/60"}`}>
                <span className="flex-1 min-w-0">
                  <span className="block text-[14.5px] font-medium text-fg truncate">{m.name || m.id}</span>
                  <span className="block font-mono text-[11px] text-fg-muted truncate">
                    {m.id}{m.context ? ` · ${Math.round(m.context / 1000).toLocaleString()}k memory` : ""}
                  </span>
                </span>
                {m.id === selected && <span className="text-pen text-[13px] font-semibold">✓</span>}
              </button>
            ))}
          </section>
        ))}
      </div>
    </Sheet>
  );
}
