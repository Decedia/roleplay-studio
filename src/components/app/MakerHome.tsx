"use client";

import { useState } from "react";
import type { GeneratorConversation } from "@/lib/types";
import { Sheet, SheetRow } from "./Sheet";
import { ActivityBell } from "./Activity";

interface MakerHomeProps {
  sessions: GeneratorConversation[];
  onNew: () => void;
  onOpen: (session: GeneratorConversation) => void;
  onRename: (session: GeneratorConversation, name: string) => void;
  onDelete: (session: GeneratorConversation) => void;
  formatTime: (ts: number) => string;
}

function sessionName(session: GeneratorConversation): string {
  return session.name?.trim() || "Untitled idea";
}

/** Last line of a Maker chat as plain text. */
function preview(session: GeneratorConversation): string {
  const last = session.messages[session.messages.length - 1];
  if (!last) return "Not started";
  const text = last.content.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/```[\s\S]*?(```|$)/g, " [character card] ").replace(/[*_#>`]/g, "").replace(/\s+/g, " ").trim();
  return last.role === "user" ? `You: ${text}` : text;
}

/** Maker: chats with the model that end in a character card. */
export function MakerHome({ sessions, onNew, onOpen, onRename, onDelete, formatTime }: MakerHomeProps) {
  const [menuFor, setMenuFor] = useState<GeneratorConversation | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const sorted = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
  const close = () => {
    setMenuFor(null);
    setRenaming(null);
  };

  return (
    <div className="mx-auto w-full max-w-[760px] px-5 pt-3 lg:pt-9 pb-28 lg:pb-12 flex flex-col gap-5">
      <header className="sticky top-0 z-30 -mx-5 px-5 py-2 bg-page/95 backdrop-blur flex items-center gap-3">
        <h1 className="flex-1 m-0 font-story text-[30px] lg:text-[40px] font-medium tracking-[-0.01em] text-fg">Maker</h1>
        <button onClick={onNew} className="btn-pen h-11 px-5 text-[15px]">New idea</button>
        <ActivityBell className="lg:hidden" />
      </header>
      <p className="m-0 text-[15px] text-fg-soft">
        Describe a character idea. The Maker asks a few questions, then writes a full card when you say <span className="font-semibold">&ldquo;generate&rdquo;</span>. Save it to your cast from the card.
      </p>

      {sorted.length === 0 ? (
        <section className="rounded-3xl border border-dashed border-line-strong px-6 py-10 text-center flex flex-col items-center gap-3">
          <h2 className="m-0 font-story text-[22px] font-medium text-fg">No ideas yet</h2>
          <p className="m-0 max-w-sm text-[15px] text-fg-muted">Try: &ldquo;a ranger who guards the salt roads and trusts no one&rdquo;.</p>
          <button onClick={onNew} className="btn-pen h-11 px-5 text-[15px] mt-1">Start an idea</button>
        </section>
      ) : (
        <ul className="m-0 p-0 list-none flex flex-col">
          {sorted.map((session) => (
            <li key={session.id} className="relative border-b border-line">
              <button onClick={() => onOpen(session)} className="w-full flex items-center gap-3 py-4 pr-12 text-left">
                <span className="w-10 h-10 rounded-full border border-dashed border-line-strong flex items-center justify-center text-fg-muted flex-shrink-0" aria-hidden="true">
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path strokeLinecap="round" d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" /></svg>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-story text-[19px] leading-snug text-fg truncate">{sessionName(session)}</span>
                  <span className="block text-[13.5px] text-fg-muted truncate">{preview(session)}</span>
                </span>
                <span className="font-mono text-[11px] text-fg-muted flex-shrink-0">{formatTime(session.updatedAt)}</span>
              </button>
              <button
                onClick={() => setMenuFor(session)}
                className="absolute right-0 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg flex items-center justify-center text-fg-muted hover:text-fg hover:bg-sunken"
                aria-label={`More for ${sessionName(session)}`}
              >
                <svg className="w-[18px] h-[18px]" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
              </button>
            </li>
          ))}
        </ul>
      )}

      {menuFor && (
        <Sheet label={sessionName(menuFor)} onClose={close}>
          <div className="label-mono mb-1">Idea</div>
          <h3 className="m-0 mb-3 font-story text-[22px] font-medium text-fg">{sessionName(menuFor)}</h3>
          {renaming !== null ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                onRename(menuFor, renaming.trim());
                close();
              }}
            >
              <input autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value)} aria-label="Idea name" className="h-12 px-3.5 rounded-xl border border-line-strong bg-raised text-[15px] text-fg focus:outline-none focus:border-you" />
              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => setRenaming(null)} className="btn-quiet">Cancel</button>
                <button type="submit" className="btn-pen h-10 px-5 text-sm">Save name</button>
              </div>
            </form>
          ) : (
            <div>
              <SheetRow
                icon={<svg fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9l-4-4L4 16z" /></svg>}
                title="Rename"
                onClick={() => setRenaming(menuFor.name ?? "")}
              />
              <SheetRow
                danger
                icon={<svg fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>}
                title="Delete idea"
                hint="Characters you saved from it stay in your cast"
                onClick={() => {
                  onDelete(menuFor);
                  close();
                }}
              />
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
