"use client";

import { useEffect, useRef, useState } from "react";
import type { Character, Persona } from "@/lib/types";
import { toAvatar } from "@/lib/image-gen";
import { Avatar } from "./Avatar";
import { PortraitStudio, type PortraitTools } from "./PortraitStudio";
import { SettingsPage } from "./settings/ui";

const field = "w-full rounded-xl border border-line-strong bg-raised px-3.5 py-3 text-[15px] leading-relaxed text-fg placeholder-fg-muted focus:outline-none focus:border-you";

interface PersonaFormProps {
  initial?: Pick<Persona, "name" | "description" | "relationship" | "avatar">;
  /** Name of the character this persona is connected to: shows the relationship field. */
  linkedName?: string;
  submitLabel: string;
  onSubmit: (name: string, description: string, relationship?: string, avatar?: string) => void;
  onCancel?: () => void;
  onDelete?: () => void;
  autoFocus?: boolean;
  /** Shows the picture row: upload, and drawing when portrait tools are given. */
  picture?: {
    /** Job id for the portrait page, so a drawing in progress comes back to it. */
    jobId: string;
    tools?: PortraitTools;
    /** Saves a new or removed picture right away (existing personas). */
    onChange?: (avatar: string | undefined) => void;
    /** Opens the portrait page as the form appears. */
    openDraw?: boolean;
  };
}

/** Name + "who are you" fields, used on the You page and in New scene. */
export function PersonaForm({ initial, linkedName, submitLabel, onSubmit, onCancel, onDelete, autoFocus, picture }: PersonaFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [relationship, setRelationship] = useState(initial?.relationship ?? "");
  const [avatar, setAvatarState] = useState(initial?.avatar);
  const [drawing, setDrawing] = useState(Boolean(picture?.openDraw));
  const [imageError, setImageError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const setAvatar = (next: string | undefined) => {
    setAvatarState(next);
    picture?.onChange?.(next);
  };
  const pickImage = (file: File | undefined) => {
    if (!file) return;
    setImageError(null);
    const reader = new FileReader();
    reader.onload = () => {
      toAvatar(reader.result as string)
        .then(setAvatar)
        .catch((e) => setImageError(e instanceof Error ? e.message : String(e)));
    };
    reader.readAsDataURL(file);
  };
  // The portrait page sits outside the form: its buttons would submit it and close the form.
  return (
    <>
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSubmit(name.trim(), description.trim(), linkedName ? relationship.trim() : undefined, avatar);
      }}
    >
      {picture && (
        <div className="flex items-center gap-3.5">
          <Avatar name={name || "?"} src={avatar} size={64} color="#2F5BD3" />
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0])} />
            <button type="button" onClick={() => fileRef.current?.click()} className="btn-quiet">{avatar ? "Change picture" : "Add picture"}</button>
            {avatar && <button type="button" onClick={() => setAvatar(undefined)} className="btn-quiet">Remove</button>}
            {picture.tools && (
              <button
                type="button"
                onClick={() => setDrawing(true)}
                disabled={!description.trim()}
                className="btn-quiet"
                title={description.trim() ? "Draw a portrait from the description" : "Write who you are first"}
              >
                Draw portrait
              </button>
            )}
          </div>
        </div>
      )}
      {imageError && <p className="m-0 text-[13px] text-pen">{imageError}</p>}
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
      {linkedName && (
        <label className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between">
            <span className="text-[14px] font-semibold text-fg">You and {linkedName}</span>
            <span className="text-[12.5px] text-fg-muted">{linkedName} knows this</span>
          </span>
          <textarea value={relationship} onChange={(e) => setRelationship(e.target.value)} rows={4} className={`${field} resize-y`} placeholder="How you know each other" />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {onDelete && (
          <button type="button" onClick={onDelete} className="h-10 px-3 rounded-xl text-sm font-medium text-pen hover:bg-pen-tint mr-auto">Delete</button>
        )}
        {onCancel && <button type="button" onClick={onCancel} className="btn-quiet ml-auto">Cancel</button>}
        <button type="submit" disabled={!name.trim()} className={`btn-pen h-11 px-5 text-[15px] ${onCancel ? "" : "w-full"}`}>{submitLabel}</button>
      </div>
    </form>
      {drawing && picture?.tools && (
        <PortraitStudio
          characterId={picture.jobId}
          name={name}
          description={description}
          tools={picture.tools}
          onUse={setAvatar}
          onClose={() => setDrawing(false)}
        />
      )}
    </>
  );
}

interface PersonasPageProps {
  personas: Persona[];
  /** To name the character a persona is connected to. */
  characters: Character[];
  onBack: () => void;
  onAdd: (name: string, description: string, avatar?: string) => void;
  onUpdate: (persona: Persona) => void;
  onDelete: (persona: Persona) => void;
  onStartScene: (persona: Persona) => void;
  /** Portrait drawing; absent hides the Draw portrait button. */
  portrait?: PortraitTools;
  /** Opens this persona's form with its portrait page (from the activity list). */
  drawFor?: { personaId: string; nonce: number } | null;
}

/** "You": the personas you play. Edit in place; add at the bottom. */
export function PersonasPage({ personas, characters, onBack, onAdd, onUpdate, onDelete, onStartScene, portrait, drawFor }: PersonasPageProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [drawNonce, setDrawNonce] = useState<number | null>(null);
  useEffect(() => {
    if (!drawFor) return;
    // Bringing back a drawing in progress: open that persona's form and its portrait page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEditingId(drawFor.personaId);
    setDrawNonce(drawFor.nonce);
  }, [drawFor]);

  return (
    <SettingsPage title="You" onBack={onBack}>
      <p className="m-0 text-[15px] text-fg-soft">Personas are who you play. Characters see this description, so they react to you.</p>

      {personas.map((p) =>
        editingId === p.id ? (
          <section key={p.id} className="rounded-2xl border border-line-strong bg-raised p-4">
            <PersonaForm
              key={drawNonce ?? 0}
              initial={p}
              picture={{
                jobId: `persona:${p.id}`,
                tools: portrait,
                onChange: (avatar) => onUpdate({ ...p, avatar }),
                openDraw: drawNonce !== null && drawFor?.personaId === p.id,
              }}
              linkedName={characters.find((c) => c.id === p.characterId)?.name}
              submitLabel="Save"
              onSubmit={(name, description, relationship, avatar) => {
                onUpdate({ ...p, name, description, avatar, ...(relationship !== undefined ? { relationship } : {}) });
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
            <Avatar name={p.name} src={p.avatar} size={44} color="#2F5BD3" />
            <div className="flex-1 min-w-0">
              <h2 className="m-0 font-story text-[19px] font-medium text-fg">{p.name}</h2>
              {(() => {
                const linked = characters.find((c) => c.id === p.characterId);
                return linked ? (
                  <span className="mt-1 inline-flex items-center gap-1.5 h-6 px-2 rounded-full border border-you-line bg-you-tint text-you text-[12px] font-semibold">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
                    Connected to {linked.name}
                  </span>
                ) : null;
              })()}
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
          picture={{ jobId: `persona:new-${formKey}`, tools: portrait }}
          onSubmit={(name, description, _relationship, avatar) => {
            onAdd(name, description, avatar);
            setFormKey((k) => k + 1);
          }}
        />
      </section>
    </SettingsPage>
  );
}
