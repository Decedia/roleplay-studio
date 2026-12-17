"use client";

import { useState, type ReactNode } from "react";
import type { Instruction, InstructionPosition, InstructionPreset, InstructionRole } from "@/lib/types";
import { Sheet, SheetRow } from "@/components/app/Sheet";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Card, Field, SectionLabel, SettingsPage, areaClass, inputClass } from "./ui";

const WHERE: { id: InstructionPosition; label: string; chip: string }[] = [
  { id: "before_context", label: "Before the story", chip: "Before story" },
  { id: "after_context", label: "After the story", chip: "After story" },
  { id: "inline_with_message", label: "Inside the chat", chip: "In chat" },
];

const ROLES: { id: InstructionRole; label: string }[] = [
  { id: "system", label: "Instruction" },
  { id: "user", label: "Your line" },
  { id: "assistant", label: "Character's line" },
];

const chipText = (part: Instruction) => {
  const where = WHERE.find((w) => w.id === part.position)?.chip ?? part.position;
  return part.position === "inline_with_message" ? `${where} · ${part.inlineIndex ?? 0}` : where;
};

export interface OtherPrompt {
  id: string;
  title: string;
  hint: string;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
}

interface StylesPageProps {
  onBack: () => void;
  styles: InstructionPreset[];
  activeId: string | null;
  parts: Instruction[];
  onSelect: (id: string) => void;
  onPartsChange: (parts: Instruction[]) => void;
  onCreate: (name: string, parts: Instruction[]) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  /** The app's own style: it can be reset but not deleted. */
  builtInId: string;
  onResetBuiltIn: () => void;
  onExport: (id: string) => void;
  /** Import button and its result notes; filled by the SillyTavern importer. */
  importSlot?: ReactNode;
  otherPrompts: OtherPrompt[];
}

const newPartId = () => `instruction_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

/** Story styles: pick a style, edit its parts, and the app's other prompts. */
export function StylesPage(props: StylesPageProps) {
  const { styles, activeId, parts, onPartsChange } = props;
  const [editingPart, setEditingPart] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [editingPrompt, setEditingPrompt] = useState<string | null>(null);
  const active = styles.find((s) => s.id === activeId);

  const patchPart = (id: string, patch: Partial<Instruction>) => onPartsChange(parts.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const movePart = (id: string, by: number) => {
    const i = parts.findIndex((p) => p.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= parts.length) return;
    const next = [...parts];
    [next[i], next[j]] = [next[j], next[i]];
    onPartsChange(next.map((p, order) => ({ ...p, order })));
  };
  const addPart = () => {
    const part: Instruction = { id: newPartId(), name: "New part", content: "", role: "system", position: "after_context", enabled: true, order: parts.length };
    onPartsChange([...parts, part]);
    setEditingPart(part.id);
  };

  const part = parts.find((p) => p.id === editingPart);
  const prompt = props.otherPrompts.find((p) => p.id === editingPrompt);
  const menuStyle = styles.find((s) => s.id === menuFor);

  return (
    <SettingsPage title="Story styles" onBack={props.onBack}>
      <p className="m-0 px-1 text-[14px] leading-relaxed text-fg-muted">A style is the set of instructions that shapes every reply.</p>

      <div role="radiogroup" aria-label="Story style" className="flex flex-col gap-2">
        {styles.map((s) => {
          const on = s.id === activeId;
          return (
            <div key={s.id} className={`rounded-2xl border bg-raised flex items-center ${on ? "border-fg border-2" : "border-line"}`}>
              <button role="radio" aria-checked={on} onClick={() => props.onSelect(s.id)} className="flex-1 min-w-0 min-h-[64px] flex items-center gap-3 px-4 py-3 text-left">
                <span className={`w-5 h-5 rounded-full border-2 flex-shrink-0 ${on ? "border-fg bg-fg shadow-[inset_0_0_0_4px_var(--color-raised)]" : "border-line-strong"}`} aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block font-story text-[17px] text-fg truncate">{s.name}</span>
                  <span className="block text-[12.5px] text-fg-muted">{s.id === props.builtInId ? "Built in · " : ""}{s.instructions.length === 1 ? "1 part" : `${s.instructions.length} parts`}</span>
                </span>
              </button>
              <button onClick={() => setMenuFor(s.id)} className="w-11 h-11 mr-1 rounded-xl text-fg-muted hover:bg-sunken flex items-center justify-center" aria-label={`More for ${s.name}`}>
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
              </button>
            </div>
          );
        })}
        {styles.length === 0 && <p className="m-0 px-1 text-[13px] text-fg-muted">No styles yet. Replies use only the character card.</p>}
      </div>

      {active && (
        <>
          <SectionLabel action={<button onClick={addPart} className="text-[13px] font-semibold text-pen hover:text-pen-soft">+ Part</button>}>
            Parts of {active.name}
          </SectionLabel>
          <Card className="overflow-hidden">
            {parts.map((p) => (
              <div key={p.id} className={`min-h-[56px] flex items-center gap-2 pl-4 pr-2 border-b border-line last:border-b-0 ${p.enabled ? "" : "opacity-55"}`}>
                <button onClick={() => setEditingPart(p.id)} className="flex-1 min-w-0 py-2.5 text-left">
                  <span className="block text-[15px] font-medium text-fg truncate">{p.name || "Untitled part"}</span>
                  <span className="block text-[12.5px] text-fg-muted truncate">{p.content.split("\n").find((l) => l.trim()) || "Empty"}</span>
                </button>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-fg-muted bg-sunken px-1.5 py-1 rounded whitespace-nowrap">{chipText(p)}</span>
                <ToggleSwitch checked={p.enabled} onCheckedChange={(v) => patchPart(p.id, { enabled: v })} />
              </div>
            ))}
            {parts.length === 0 && <p className="m-0 px-4 py-4 text-[13px] text-fg-muted">This style has no parts yet.</p>}
          </Card>
        </>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => props.onCreate("New style", [])} className="btn-quiet h-12">New style</button>
        {props.importSlot}
      </div>

      <SectionLabel>Other prompts</SectionLabel>
      <Card className="overflow-hidden">
        {props.otherPrompts.map((p) => (
          <button key={p.id} onClick={() => setEditingPrompt(p.id)} className="w-full min-h-[60px] flex items-center gap-3 px-4 py-2.5 text-left border-b border-line last:border-b-0 hover:bg-sunken/60">
            <span className="flex-1 min-w-0">
              <span className="block text-[15px] font-medium text-fg">{p.title}</span>
              <span className="block text-[12.5px] text-fg-muted">{p.hint}</span>
            </span>
            {p.value && p.value !== p.fallback && <span className="label-mono">Edited</span>}
          </button>
        ))}
      </Card>

      {part && (
        <Sheet label="Edit part" onClose={() => setEditingPart(null)}>
          <div className="flex flex-col gap-4">
            <Field label="Name">
              <input value={part.name} onChange={(e) => patchPart(part.id, { name: e.target.value })} className={inputClass} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Sent as">
                <select value={part.role} onChange={(e) => patchPart(part.id, { role: e.target.value as InstructionRole })} className={inputClass}>
                  {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
              </Field>
              <Field label="Where">
                <select value={part.position} onChange={(e) => patchPart(part.id, { position: e.target.value as InstructionPosition })} className={inputClass}>
                  {WHERE.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
                </select>
              </Field>
            </div>
            {part.position === "inline_with_message" && (
              <Field label="How far back" hint="0 puts it after your last message, 1 before it, and so on.">
                <input type="number" min={0} value={part.inlineIndex ?? 0} onChange={(e) => patchPart(part.id, { inlineIndex: Math.max(0, parseInt(e.target.value) || 0) })} className={inputClass} />
              </Field>
            )}
            <Field label="Text" hint="{{char}} and {{user}} become the character's and your name.">
              <textarea rows={9} value={part.content} onChange={(e) => patchPart(part.id, { content: e.target.value })} className={`${areaClass} font-mono text-[12.5px]`} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => movePart(part.id, -1)} className="btn-quiet">Move up</button>
              <button onClick={() => movePart(part.id, 1)} className="btn-quiet">Move down</button>
              <button onClick={() => { onPartsChange(parts.filter((p) => p.id !== part.id)); setEditingPart(null); }} className="btn-quiet text-pen">Delete</button>
              <button onClick={() => setEditingPart(null)} className="btn-pen h-10 px-5 ml-auto">Done</button>
            </div>
          </div>
        </Sheet>
      )}

      {menuStyle && (
        <Sheet label={menuStyle.name} onClose={() => setMenuFor(null)}>
          <h2 className="m-0 mb-2 font-story text-[22px] font-medium text-fg">{menuStyle.name}</h2>
          <SheetRow icon={<PenIcon />} title="Rename" onClick={() => { setRenaming({ id: menuStyle.id, name: menuStyle.name }); setMenuFor(null); }} />
          <SheetRow icon={<CopyIcon />} title="Make a copy" onClick={() => { props.onCreate(`${menuStyle.name} copy`, menuStyle.instructions.map((p) => ({ ...p, id: newPartId() }))); setMenuFor(null); }} />
          <SheetRow icon={<DownIcon />} title="Export" hint="Save as a file to share or keep" onClick={() => { props.onExport(menuStyle.id); setMenuFor(null); }} />
          {menuStyle.id === props.builtInId ? (
            <SheetRow icon={<ResetIcon />} title="Reset to original" hint="Undo your edits to this style. It can't be deleted." onClick={() => { props.onResetBuiltIn(); setMenuFor(null); }} />
          ) : (
            <SheetRow icon={<BinIcon />} title="Delete" danger onClick={() => { props.onDelete(menuStyle.id); setMenuFor(null); }} />
          )}
        </Sheet>
      )}

      {renaming && (
        <Sheet label="Rename style" onClose={() => setRenaming(null)}>
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (renaming.name.trim()) props.onRename(renaming.id, renaming.name.trim()); setRenaming(null); }}>
            <Field label="Style name">
              <input autoFocus value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} className={inputClass} />
            </Field>
            <button type="submit" className="btn-pen h-12">Save</button>
          </form>
        </Sheet>
      )}

      {prompt && (
        <Sheet label={prompt.title} onClose={() => setEditingPrompt(null)}>
          <div className="flex flex-col gap-3">
            <h2 className="m-0 font-story text-[22px] font-medium text-fg">{prompt.title}</h2>
            <p className="m-0 text-[13px] text-fg-muted">{prompt.hint}</p>
            <textarea rows={12} value={prompt.value || prompt.fallback} onChange={(e) => prompt.onChange(e.target.value)} className={`${areaClass} font-mono text-[12.5px]`} />
            <div className="flex gap-2">
              <button onClick={() => prompt.onChange("")} className="btn-quiet">Reset to default</button>
              <button onClick={() => setEditingPrompt(null)} className="btn-pen h-10 px-5 ml-auto">Done</button>
            </div>
          </div>
        </Sheet>
      )}
    </SettingsPage>
  );
}

const icon = (d: string) => <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d={d} /></svg>;
const PenIcon = () => icon("M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4");
const CopyIcon = () => icon("M8 8h11v11H8zM5 16V5h11");
const DownIcon = () => icon("M12 4v11m-5-5 5 5 5-5M5 20h14");
const BinIcon = () => icon("M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12");
const ResetIcon = () => icon("M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4");
