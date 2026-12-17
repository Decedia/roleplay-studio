"use client";

import { useState } from "react";
import type { Persona } from "@/lib/types";
import { Avatar } from "./Avatar";

const field = "w-full rounded-xl border border-line-strong bg-raised px-3.5 py-3 text-[15px] leading-relaxed text-fg placeholder-fg-muted focus:outline-none focus:border-you";

interface PersonaFormProps {
  initial?: Pick<Persona, "name" | "description">;
  submitLabel: string;
  onSubmit: (name: string, description: string) => void;
  onCancel?: () => void;
  onDelete?: () => void;
  autoFocus?: boolean;
}

/** Name + "who are you" fields, used on the You page and in New scene. */
export function PersonaForm({ initial, submitLabel, onSubmit, onCancel, onDelete, autoFocus }: PersonaFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSubmit(name.trim(), description.trim());
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-semibold text-fg">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} className={field} autoFocus={autoFocus} placeholder="e.g. Kael" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="flex items-baseline justify-between">
          <span className="text-[14px] font-semibold text-fg">Who are you?</span>
          <span className="text-[12.5px] text-fg-muted">Looks, job, manner</span>
        </span>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} className={`${field} resize-y`} placeholder="Courier, 28. Quiet, notices details." />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        {onDelete && (
          <button type="button" onClick={onDelete} className="h-10 px-3 rounded-xl text-sm font-medium text-pen hover:bg-pen-tint mr-auto">Delete</button>
        )}
        {onCancel && <button type="button" onClick={onCancel} className="btn-quiet ml-auto">Cancel</button>}
        <button type="submit" disabled={!name.trim()} className={`btn-pen h-11 px-5 text-[15px] ${onCancel ? "" : "w-full"}`}>{submitLabel}</button>
      </div>
    </form>
  );
}

interface PersonasPageProps {
  personas: Persona[];
  onBack: () => void;
  onAdd: (name: string, description: string) => void;
  onUpdate: (persona: Persona) => void;
  onDelete: (persona: Persona) => void;
  onStartScene: (persona: Persona) => void;
}

/** "You": the personas you play. Edit in place; add at the bottom. */
export function PersonasPage({ personas, onBack, onAdd, onUpdate, onDelete, onStartScene }: PersonasPageProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);

  return (
    <div className="mx-auto w-full max-w-[640px] px-5 pt-2 lg:pt-8 pb-28 lg:pb-12 flex flex-col gap-4">
      <header className="flex items-center gap-1 -ml-2">
        <button onClick={onBack} className="w-11 h-11 rounded-xl flex items-center justify-center text-fg-soft hover:bg-sunken" aria-label="Back to settings">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6" /></svg>
        </button>
        <h1 className="m-0 font-story text-[28px] font-medium text-fg">You</h1>
      </header>
      <p className="m-0 text-[15px] text-fg-soft">Personas are who you play. Characters see this description, so they react to you.</p>

      {personas.map((p) =>
        editingId === p.id ? (
          <section key={p.id} className="rounded-2xl border border-line-strong bg-raised p-4">
            <PersonaForm
              initial={p}
              submitLabel="Save"
              onSubmit={(name, description) => {
                onUpdate({ ...p, name, description });
                setEditingId(null);
              }}
              onCancel={() => setEditingId(null)}
              onDelete={() => {
                onDelete(p);
                setEditingId(null);
              }}
            />
          </section>
        ) : (
          <section key={p.id} className="rounded-2xl border border-line bg-raised p-4 flex items-start gap-3.5">
            <Avatar name={p.name} size={44} color="#2F5BD3" />
            <div className="flex-1 min-w-0">
              <h2 className="m-0 font-story text-[19px] font-medium text-fg">{p.name}</h2>
              <p className="m-0 mt-0.5 text-[14px] text-fg-muted line-clamp-3 whitespace-pre-wrap">{p.description || "No description yet."}</p>
              <button onClick={() => onStartScene(p)} className="mt-2 text-[14px] font-semibold text-pen hover:text-pen-soft">Start a scene as {p.name}</button>
            </div>
            <button onClick={() => setEditingId(p.id)} className="w-10 h-10 rounded-lg flex items-center justify-center text-fg-soft hover:bg-sunken" aria-label={`Edit ${p.name}`}>
              <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9l-4-4L4 16z" /></svg>
            </button>
          </section>
        )
      )}

      <section className="rounded-2xl border border-dashed border-line-strong p-4 flex flex-col gap-3">
        <h2 className="m-0 label-mono">New persona</h2>
        <PersonaForm
          key={formKey}
          submitLabel="Add persona"
          onSubmit={(name, description) => {
            onAdd(name, description);
            setFormKey((k) => k + 1);
          }}
        />
      </section>
    </div>
  );
}
