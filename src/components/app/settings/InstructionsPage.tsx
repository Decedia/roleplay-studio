"use client";

import { useEffect, useRef, useState } from "react";
import type { Instruction, InstructionPosition } from "@/lib/types";
import { BUILT_IN_INSTRUCTIONS, INSTRUCTION_GROUPS, type BuiltInInstruction, type InstructionGroupId } from "@/lib/instructions";
import { Sheet } from "@/components/app/Sheet";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Card, Field, SectionLabel, SettingsPage, areaClass, inputClass } from "./ui";

/** One block of a reply as the model reads it. */
export interface SentBlock {
  label: string;
  /** Where the block comes from: "Style", "App", "Your card", "Chat"... */
  source: string;
  text: string;
  /** Opens this instruction when tapped. */
  key?: string;
  partId?: string;
}

export type PartWhere = "before" | "after";

interface InstructionsPageProps {
  onBack: () => void;
  overrides: Record<string, string>;
  /** null puts the default back. */
  onOverride: (key: string, text: string | null) => void;
  styleName: string | null;
  styleParts: Instruction[];
  onPartsChange: (parts: Instruction[]) => void;
  /** Original text of the built-in style's parts, by part id, for Reset. */
  partDefaults: Record<string, string>;
  onOpenStyles: () => void;
  summaryNotes: string;
  onSummaryNotes: (text: string) => void;
  /** Writes a part from the user's words with the chat model; undefined when no model is connected. */
  writeInstruction?: (ask: string, where: PartWhere, signal: AbortSignal, change?: { previous: string; request: string }) => Promise<{ name: string; text: string }>;
  /** One reply of the latest story, or null when there is no story yet. */
  sentPreview: () => { title: string; blocks: SentBlock[] } | null;
}

type Target = { kind: "builtIn"; key: string } | { kind: "part"; id: string } | { kind: "summaryNotes" };

const WHERE_CHIP: Record<InstructionPosition, string> = { before_context: "Before story", after_context: "Last thing", inline_with_message: "In chat" };

const newPartId = () => `instruction_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

/** First line worth showing: skips a bare label line like "[User]". */
const firstLine = (text: string) => text.split("\n").map((l) => l.trim()).find((l) => l && !/^\[[^\]]+\]$/.test(l)) || text.trim() || "Empty";

const Badge = ({ children, tone }: { children: string; tone: "changed" | "yours" | "off" }) => (
  <span
    className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded-md whitespace-nowrap ${
      tone === "changed" ? "bg-pen/10 text-pen-soft" : tone === "yours" ? "bg-ok/15 text-fg" : "bg-sunken text-fg-muted"
    }`}
  >
    {children}
  </span>
);

const Chip = ({ children }: { children: string }) => (
  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-fg-muted bg-sunken px-1.5 py-1 rounded whitespace-nowrap">{children}</span>
);

function ItemRow({ name, text, chip, badges, onClick }: { name: string; text: string; chip: string; badges: { label: string; tone: "changed" | "yours" | "off" }[]; onClick: () => void }) {
  return (
    <button onClick={onClick} className="w-full min-h-[60px] flex items-center gap-2.5 px-4 py-2.5 text-left border-b border-line last:border-b-0 hover:bg-sunken/60 transition-colors">
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-1.5 min-w-0">
          <span className="text-[15px] font-medium text-fg truncate">{name}</span>
          {badges.map((b) => <Badge key={b.label} tone={b.tone}>{b.label}</Badge>)}
        </span>
        <span className="block text-[12.5px] text-fg-muted truncate mt-0.5">{firstLine(text)}</span>
      </span>
      <Chip>{chip}</Chip>
    </button>
  );
}

/** Every instruction the app sends, grouped by the feature that sends it. */
export function InstructionsPage(props: InstructionsPageProps) {
  const { overrides, styleParts, partDefaults } = props;
  const [target, setTarget] = useState<Target | null>(null);
  const [writing, setWriting] = useState(false);
  const [showSent, setShowSent] = useState(false);

  const textOf = (b: BuiltInInstruction) => overrides[b.key] ?? b.text;
  const patchPart = (id: string, patch: Partial<Instruction>) => props.onPartsChange(styleParts.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const partBadges = (p: Instruction) => {
    const out: { label: string; tone: "changed" | "yours" | "off" }[] = [];
    const def = partDefaults[p.id];
    if (def === undefined) out.push({ label: "Yours", tone: "yours" });
    else if (def !== p.content) out.push({ label: "Changed", tone: "changed" });
    if (!p.enabled) out.push({ label: "Off", tone: "off" });
    return out;
  };

  if (showSent) {
    return <SentView preview={props.sentPreview()} onBack={() => setShowSent(false)} onOpen={(t) => setTarget(t)} target={target} editor={renderEditor()} />;
  }

  function renderEditor() {
    if (!target) return null;
    const close = () => setTarget(null);
    if (target.kind === "builtIn") {
      const b = BUILT_IN_INSTRUCTIONS.find((i) => i.key === target.key);
      if (!b) return null;
      const text = textOf(b);
      return (
        <EditorSheet
          title={b.name}
          when={b.when}
          about={b.about}
          warning={b.warning}
          slots={b.slots.map((s) => `{{${s.name}}} is ${s.means}`)}
          text={text}
          onText={(v) => props.onOverride(b.key, v === b.text ? null : v)}
          canReset={text !== b.text}
          onReset={() => props.onOverride(b.key, null)}
          onClose={close}
        />
      );
    }
    if (target.kind === "summaryNotes") {
      return (
        <EditorSheet
          title="Your summary notes"
          when="Added to the end of the story summary instruction"
          about="Your own extra rules for summaries, also on Settings > Memory. Leave it empty to send nothing."
          slots={[]}
          text={props.summaryNotes}
          placeholder="For example: keep every promise and secret"
          onText={props.onSummaryNotes}
          canReset={false}
          onClose={close}
        />
      );
    }
    const part = styleParts.find((p) => p.id === target.id);
    if (!part) return null;
    const def = partDefaults[part.id];
    return (
      <EditorSheet
        title={part.name || "Untitled part"}
        when={part.position === "after_context" ? "Read right before every reply" : part.position === "before_context" ? "Read before the story, every reply" : "Read inside the chat, every reply"}
        about={`Part of your story style${props.styleName ? `, ${props.styleName}` : ""}. Order, where it goes and who says it are on Story styles.`}
        slots={["{{char}} is the character's name", "{{user}} is your persona's name"]}
        text={part.content}
        onText={(v) => patchPart(part.id, { content: v })}
        name={def === undefined ? part.name : undefined}
        onName={(v) => patchPart(part.id, { name: v })}
        enabled={part.enabled}
        onEnabled={(v) => patchPart(part.id, { enabled: v })}
        canReset={def !== undefined && def !== part.content}
        onReset={() => def !== undefined && patchPart(part.id, { content: def })}
        onDelete={def === undefined ? () => { props.onPartsChange(styleParts.filter((p) => p.id !== part.id).map((p, order) => ({ ...p, order }))); close(); } : undefined}
        onClose={close}
      />
    );
  }

  const addPart = (name: string, text: string, where: PartWhere) => {
    const part: Instruction = { id: newPartId(), name: name.trim() || "New part", content: text, role: "system", position: where === "after" ? "after_context" : "before_context", enabled: true, order: styleParts.length };
    props.onPartsChange([...styleParts, part]);
    setWriting(false);
  };

  const changedCount = Object.keys(overrides).length;
  const groupItems = (id: InstructionGroupId) => BUILT_IN_INSTRUCTIONS.filter((b) => b.group === id);

  return (
    <SettingsPage
      title="Instructions"
      onBack={props.onBack}
      action={<button onClick={() => setShowSent(true)} className="btn-quiet h-10 px-3.5 text-[13.5px] whitespace-nowrap">See what&apos;s sent</button>}
    >
      <p className="m-0 px-1 text-[14px] leading-relaxed text-fg-muted">
        Every instruction the app gives the model, grouped by the feature that sends it. Tap one to read or change it. Anything you change can go back to the original.
        {changedCount > 0 && ` You changed ${changedCount === 1 ? "1 built-in instruction" : `${changedCount} built-in instructions`}.`}
      </p>

      {INSTRUCTION_GROUPS.map((g) => (
        <section key={g.id} className="flex flex-col gap-2" aria-labelledby={`instr-group-${g.id}`}>
          <SectionLabel action={g.id === "story" && props.styleName ? <button onClick={() => setWriting(true)} className="text-[13.5px] font-semibold text-pen hover:text-pen-soft min-h-[44px] px-1 whitespace-nowrap">+ New part</button> : undefined}>
            <span id={`instr-group-${g.id}`}>{g.title}</span>
          </SectionLabel>
          <p className="m-0 -mt-1.5 px-1 text-[12.5px] text-fg-muted">{g.hint}</p>
          <Card className="overflow-hidden">
            {g.id === "story" && (
              props.styleName ? (
                <>
                  <div className="flex items-center gap-2 px-4 pt-3 pb-1">
                    <span className="label-mono flex-1 min-w-0 truncate">From your style: {props.styleName}</span>
                    <button onClick={props.onOpenStyles} className="text-[12.5px] font-semibold text-pen hover:text-pen-soft whitespace-nowrap">Change style</button>
                  </div>
                  {styleParts.map((p) => (
                    <ItemRow key={p.id} name={p.name || "Untitled part"} text={p.content} chip={WHERE_CHIP[p.position]} badges={partBadges(p)} onClick={() => setTarget({ kind: "part", id: p.id })} />
                  ))}
                  {styleParts.length === 0 && <p className="m-0 px-4 py-3 text-[13px] text-fg-muted border-b border-line">This style has no parts yet.</p>}
                  <div className="px-4 pt-3 pb-1 label-mono">Added by the app</div>
                </>
              ) : (
                <button onClick={props.onOpenStyles} className="w-full px-4 py-3 text-left text-[13px] text-fg-muted border-b border-line hover:bg-sunken/60">No story style is picked. Pick one on Story styles to add your own parts.</button>
              )
            )}
            {groupItems(g.id).map((b) => (
              <ItemRow key={b.key} name={b.name} text={textOf(b)} chip={b.chip} badges={overrides[b.key] !== undefined ? [{ label: "Changed", tone: "changed" }] : []} onClick={() => setTarget({ kind: "builtIn", key: b.key })} />
            ))}
            {g.id === "memory" && (
              <ItemRow name="Your summary notes" text={props.summaryNotes || "Empty: nothing extra is sent"} chip="In summary" badges={props.summaryNotes.trim() ? [{ label: "Yours", tone: "yours" }] : []} onClick={() => setTarget({ kind: "summaryNotes" })} />
            )}
          </Card>
        </section>
      ))}

      <p className="m-0 px-1 text-[12.5px] leading-relaxed text-fg-muted">Each character&apos;s own system prompt and instructions are in the character editor, under Advanced.</p>

      {renderEditor()}
      {writing && <WriterSheet styleName={props.styleName ?? ""} write={props.writeInstruction} onAdd={addPart} onClose={() => setWriting(false)} />}
    </SettingsPage>
  );
}

interface EditorSheetProps {
  title: string;
  when: string;
  about: string;
  warning?: string;
  slots: string[];
  text: string;
  placeholder?: string;
  onText: (v: string) => void;
  name?: string;
  onName?: (v: string) => void;
  enabled?: boolean;
  onEnabled?: (v: boolean) => void;
  canReset: boolean;
  onReset?: () => void;
  onDelete?: () => void;
  onClose: () => void;
}

function EditorSheet(p: EditorSheetProps) {
  return (
    <Sheet label={p.title} onClose={p.onClose}>
      <div className="flex flex-col gap-3">
        <h2 className="m-0 font-story text-[22px] font-medium text-fg">{p.title}</h2>
        <div className="flex flex-wrap gap-1.5">
          <span className="text-[12.5px] font-medium text-fg bg-sunken px-2.5 py-1 rounded-full">{p.when}</span>
        </div>
        <p className="m-0 text-[13px] leading-relaxed text-fg-muted">{p.about}</p>
        {p.warning && <p className="m-0 text-[13px] leading-relaxed text-pen-soft">{p.warning}</p>}
        {p.onName && p.name !== undefined && (
          <Field label="Name">
            <input value={p.name} onChange={(e) => p.onName?.(e.target.value)} className={inputClass} />
          </Field>
        )}
        {p.onEnabled && (
          <label className="flex items-center gap-3 min-h-[44px]">
            <span className="flex-1 text-[15px] font-medium text-fg">Send this part</span>
            <ToggleSwitch checked={!!p.enabled} onCheckedChange={p.onEnabled} />
          </label>
        )}
        <Field label="Text sent to the model" hint={p.slots.length ? `Filled in by the app: ${p.slots.join("; ")}.` : undefined}>
          <textarea rows={12} value={p.text} placeholder={p.placeholder} onChange={(e) => p.onText(e.target.value)} className={`${areaClass} font-mono text-[12.5px]`} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {p.onReset && <button onClick={p.onReset} disabled={!p.canReset} className="btn-quiet disabled:opacity-45">Reset to original</button>}
          {p.onDelete && <button onClick={p.onDelete} className="btn-quiet text-pen">Delete</button>}
          <button onClick={p.onClose} className="btn-pen h-10 px-5 ml-auto">Done</button>
        </div>
      </div>
    </Sheet>
  );
}

function WriterSheet({ styleName, write, onAdd, onClose }: { styleName: string; write: InstructionsPageProps["writeInstruction"]; onAdd: (name: string, text: string, where: PartWhere) => void; onClose: () => void }) {
  const [ask, setAsk] = useState("");
  const [where, setWhere] = useState<PartWhere>("before");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; text: string } | null>(null);
  const [change, setChange] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const run = async (withChange: boolean) => {
    if (!write || !ask.trim() || busy) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError(null);
    try {
      const result = await write(ask.trim(), where, controller.signal, withChange && draft && change.trim() ? { previous: draft.text, request: change.trim() } : undefined);
      if (controller.signal.aborted) return;
      setDraft((prev) => ({ name: prev?.name && withChange ? prev.name : result.name, text: result.text }));
      setChange("");
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (abort.current === controller) setBusy(false);
    }
  };

  const WHERES: { id: PartWhere; label: string; hint: string }[] = [
    { id: "before", label: "With the rules, before the story", hint: "Good for how characters talk and behave" },
    { id: "after", label: "Right before each reply", hint: "Strongest pull. Good for short rules that must be followed" },
  ];

  return (
    <Sheet label="New part" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <h2 className="m-0 font-story text-[22px] font-medium text-fg">New part</h2>
        <Field label="What should the model do?" hint="In your own words. The app writes the instruction for you.">
          <textarea autoFocus rows={3} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="For example: everyone talks like Victorian nobles and never uses modern slang" className={areaClass} />
        </Field>
        <div role="radiogroup" aria-label="When it is read" className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-fg">When should it read it?</span>
          {WHERES.map((w) => (
            <button key={w.id} role="radio" aria-checked={where === w.id} onClick={() => setWhere(w.id)} className={`flex items-start gap-3 text-left px-3.5 py-3 rounded-xl bg-raised ${where === w.id ? "border-2 border-fg" : "border border-line"}`}>
              <span className={`mt-0.5 w-[18px] h-[18px] rounded-full flex-shrink-0 ${where === w.id ? "border-[5px] border-fg" : "border-2 border-line-strong"}`} aria-hidden="true" />
              <span>
                <span className="block text-[14.5px] font-semibold text-fg">{w.label}</span>
                <span className="block text-[12.5px] text-fg-muted">{w.hint}</span>
              </span>
            </button>
          ))}
        </div>

        {busy && (
          <p role="status" className="m-0 flex items-center gap-2.5 rounded-xl bg-sunken px-3.5 py-3 text-[13.5px] text-fg-muted">
            <span className="w-4 h-4 rounded-full border-2 border-line-strong border-t-pen animate-spin motion-reduce:animate-none" aria-hidden="true" />
            Writing the instruction with your chat model…
          </p>
        )}
        {error && <p role="alert" className="m-0 text-[13px] text-pen-soft">Couldn&apos;t write it: {error}</p>}
        {!write && <p className="m-0 text-[13px] text-fg-muted">Connect a chat model in Settings, Connection to have it written for you, or write it yourself.</p>}

        {draft && (
          <div className="flex flex-col gap-3 pt-1">
            <span className="label-mono">Check it and change anything</span>
            <Field label="Name">
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Instruction" hint="{{char}} and {{user}} become the character's and your name.">
              <textarea rows={8} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} className={`${areaClass} font-mono text-[12.5px]`} />
            </Field>
            {write && (
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(true); }}>
                <input aria-label="Ask for a change" value={change} onChange={(e) => setChange(e.target.value)} placeholder="Ask for a change, e.g. make it shorter" className={`${inputClass} flex-1 min-w-0`} />
                <button type="submit" disabled={busy || !change.trim()} className="btn-quiet h-11 px-3.5 disabled:opacity-45">Rewrite</button>
              </form>
            )}
          </div>
        )}

        <div className="flex flex-col gap-1.5 pt-1">
          {draft ? (
            <button onClick={() => onAdd(draft.name, draft.text, where)} disabled={!draft.text.trim()} className="btn-pen h-12 disabled:opacity-50">Add to {styleName}</button>
          ) : (
            <>
              {write && <button onClick={() => void run(false)} disabled={busy || !ask.trim()} className="btn-pen h-12 disabled:opacity-50">Write it for me</button>}
              <button onClick={() => setDraft({ name: "New part", text: ask })} className="btn-quiet h-11">I&apos;ll write it myself</button>
            </>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function SentView({ preview, onBack, onOpen, editor }: { preview: { title: string; blocks: SentBlock[] } | null; onBack: () => void; onOpen: (t: Target) => void; target: Target | null; editor: React.ReactNode }) {
  return (
    <SettingsPage title="What's sent" onBack={onBack}>
      {preview ? (
        <>
          <p className="m-0 px-1 text-[13.5px] leading-relaxed text-fg-muted">
            The next reply in {preview.title}, in the order the model reads it. Tap Open on a block to change the instruction behind it.
          </p>
          {preview.blocks.map((b, i) => <SentCard key={i} block={b} onOpen={onOpen} />)}
        </>
      ) : (
        <p className="m-0 px-1 text-[14px] text-fg-muted">Start a story first. This page then shows what its next reply sends.</p>
      )}
      {editor}
    </SettingsPage>
  );
}

function SentCard({ block, onOpen }: { block: SentBlock; onOpen: (t: Target) => void }) {
  const [open, setOpen] = useState(false);
  const target: Target | null = block.key ? { kind: "builtIn", key: block.key } : block.partId ? { kind: "part", id: block.partId } : null;
  const long = block.text.length > 360 || block.text.split("\n").length > 7;
  const head = (
    <>
      <span className="label-mono min-w-0 truncate">{block.label}</span>
      <span className="flex items-center gap-1.5 text-[11.5px] text-fg-muted whitespace-nowrap">
        {target ? `Open · ${block.source}` : block.source}
        {target && <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m9 6 6 6-6 6" /></svg>}
      </span>
    </>
  );
  return (
    <div className={`rounded-xl border border-line ${target ? "bg-raised" : "bg-sunken"}`}>
      {target ? (
        <button onClick={() => onOpen(target)} className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 pt-2 text-left rounded-t-xl hover:bg-sunken/60">{head}</button>
      ) : (
        <div className="min-h-[44px] flex items-center justify-between gap-2 px-3.5 pt-2">{head}</div>
      )}
      <div className="px-3.5 pb-3">
        <p className={`m-0 text-[13px] leading-relaxed text-fg whitespace-pre-wrap break-words ${long && !open ? "line-clamp-6" : ""}`}>{block.text}</p>
      </div>
      {long && (
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="w-full min-h-[40px] px-3.5 pb-1 text-left text-[12.5px] font-semibold text-pen hover:text-pen-soft border-t border-line">
          {open ? "Show less" : "Show all"}
        </button>
      )}
    </div>
  );
}
