"use client";

import { useState, type ReactNode } from "react";
import type { Character, Conversation, Persona } from "@/lib/types";
import { ScriptText } from "@/components/chat/components/ScriptText";
import { Avatar } from "./Avatar";
import { Sheet, SheetRow } from "./Sheet";
import { ActivityBell } from "./Activity";

export interface StoryRow {
  conversation: Conversation;
  character: Character;
  persona: Persona;
  /** Last line as plain text, for the list. */
  preview: string;
}

interface StoriesHomeProps {
  rows: StoryRow[];
  search: string;
  onSearch: (q: string) => void;
  onOpen: (conversation: Conversation) => void;
  onNewScene: () => void;
  onRename: (conversation: Conversation, title: string) => void;
  onDelete: (conversation: Conversation) => void;
  /** Turns {{char}}/{{user}} into names. */
  fillNames: (text: string, persona: Persona, character: Character) => string;
  /** Strips <think> blocks from a message. */
  stripThinking: (text: string) => string;
  formatTime: (ts: number) => string;
  /** Model chip shown in the phone header. */
  modelChip: ReactNode;
  /** Per story: a reply is being written, or a new one is waiting. */
  marks?: Record<string, "running" | "new">;
}

/** A story's name: the title the player gave it, else the character's name. */
export function storyTitle(row: Pick<StoryRow, "conversation" | "character">): string {
  return row.conversation.title?.trim() || row.character.name;
}

const SEARCH_ICON = <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="m20 20-3.5-3.5" /></svg>;

export function StoriesHome({ rows, search, onSearch, onOpen, onNewScene, onRename, onDelete, fillNames, stripThinking, formatTime, modelChip, marks = {} }: StoriesHomeProps) {
  const [menuFor, setMenuFor] = useState<StoryRow | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const latest = search ? null : rows[0];

  // The tail of the last reply, so the card reads like the page you stopped on.
  const lastReply = (() => {
    if (!latest) return "";
    const last = [...latest.conversation.messages].reverse().find((m) => m.role === "assistant" && !m.isContinue);
    if (!last) return "";
    const text = fillNames(stripThinking(last.content), latest.persona, latest.character).trim();
    const paragraphs = text.split(/\n+/).filter((p) => p.trim());
    return paragraphs.slice(-2).join("\n");
  })();
  const lineCount = latest ? latest.conversation.messages.filter((m) => !m.isContinue && m.role !== "system").length : 0;

  const closeMenu = () => {
    setMenuFor(null);
    setRenaming(null);
  };

  return (
    <div className="mx-auto w-full max-w-[1160px] px-5 lg:px-10 pt-3 lg:pt-9 pb-28 lg:pb-12 flex flex-col gap-6 lg:gap-9">
      {/* Phone header */}
      <header className="lg:hidden sticky top-0 z-30 -mx-5 px-5 py-2 bg-page/95 backdrop-blur flex items-center gap-2">
        <h1 className="flex-1 m-0 font-story text-[34px] font-medium tracking-[-0.01em] text-fg">Stories</h1>
        {modelChip}
        <button
          onClick={() => setShowSearch((v) => !v)}
          className="w-11 h-11 rounded-xl flex items-center justify-center text-fg-soft hover:bg-sunken"
          aria-label="Search stories"
          aria-expanded={showSearch}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.9} viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="m20 20-3.5-3.5" /></svg>
        </button>
        <ActivityBell />
      </header>
      {showSearch && (
        <label className="lg:hidden flex items-center gap-2 h-12 px-3.5 rounded-xl border border-line-strong bg-raised text-fg-muted">
          {SEARCH_ICON}
          <input autoFocus value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search stories" className="flex-1 min-w-0 bg-transparent text-[15px] text-fg placeholder-fg-muted focus:outline-none focus-visible:outline-none" />
        </label>
      )}

      {rows.length === 0 && !search ? (
        <section className="rounded-3xl border border-line bg-raised px-6 py-10 text-center flex flex-col items-center gap-3">
          <h2 className="m-0 font-story text-[26px] font-medium text-fg">No stories yet</h2>
          <p className="m-0 max-w-sm text-[15px] text-fg-muted">Pick a character, choose who you play, and the first scene starts.</p>
          <button onClick={onNewScene} className="btn-pen h-12 px-6 text-[15px] mt-2">Start your first scene</button>
        </section>
      ) : latest ? (
        <section className="rounded-3xl border border-line bg-raised overflow-hidden lg:grid lg:grid-cols-2">
          <div className="p-5 lg:p-9 flex flex-col gap-3 lg:gap-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="label-mono">Where you left off</span>
              <span className="lg:hidden font-mono text-[11px] text-fg-muted">{lineCount} {lineCount === 1 ? "line" : "lines"}</span>
            </div>
            <h2 className="m-0 font-story text-[26px] lg:text-[44px] leading-[1.1] font-medium tracking-[-0.01em] text-fg">{storyTitle(latest)}</h2>
            <p className="hidden lg:block m-0 text-[15px] text-fg-muted">
              {latest.character.name} · you are {latest.persona.name} · {lineCount} {lineCount === 1 ? "line" : "lines"}
            </p>
            {lastReply && (
              <div className="lg:hidden border-t border-dashed border-line-strong pt-3 max-h-[150px] overflow-hidden">
                <ScriptText content={lastReply} speaker={latest.character.name} mainCharacter={latest.character.name} />
              </div>
            )}
            <div className="flex gap-2.5 mt-1">
              <button onClick={() => onOpen(latest.conversation)} className="btn-pen h-12 px-6 text-[15px] flex-1 lg:flex-none">Continue scene</button>
            </div>
          </div>
          {lastReply && (
            <div className="hidden lg:block border-l border-line bg-note px-9 py-8 max-h-[260px] overflow-hidden">
              <ScriptText content={lastReply} speaker={latest.character.name} mainCharacter={latest.character.name} />
            </div>
          )}
        </section>
      ) : null}

      {(rows.length > 0 || search) && (
        <section className="flex flex-col gap-3 lg:gap-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="m-0 label-mono lg:font-story lg:text-[24px] lg:font-normal lg:normal-case lg:tracking-normal lg:text-fg">All stories</h2>
            <label className="hidden lg:flex items-center gap-2 h-10 w-[300px] px-3.5 rounded-xl border border-line-strong bg-raised text-fg-muted">
              {SEARCH_ICON}
              <input value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search stories" aria-label="Search stories" className="flex-1 min-w-0 bg-transparent text-sm text-fg placeholder-fg-muted focus:outline-none focus-visible:outline-none" />
            </label>
          </div>
          {rows.length === 0 ? (
            <p className="m-0 py-6 text-[15px] text-fg-muted">No stories match &ldquo;{search}&rdquo;.</p>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col lg:grid lg:grid-cols-3 lg:gap-4">
              {rows.map((row) => (
                <li key={row.conversation.id} className="relative border-b border-line lg:border lg:rounded-2xl lg:bg-raised lg:hover:border-line-strong transition-colors">
                  <button onClick={() => onOpen(row.conversation)} className="w-full flex lg:flex-col items-center lg:items-start gap-3.5 lg:gap-3 py-4 lg:p-5 pr-12 lg:pr-5 text-left">
                    <span className="lg:w-full flex items-center justify-between">
                      <Avatar name={row.character.name} src={row.character.avatar} size={40} />
                      <span className="hidden lg:block font-mono text-[11px] text-fg-muted mr-8">{formatTime(row.conversation.updatedAt)}</span>
                    </span>
                    <span className="min-w-0 flex-1 lg:w-full">
                      <span className="block font-story text-[19px] lg:text-[21px] leading-snug text-fg truncate">{storyTitle(row)}</span>
                      {row.conversation.branchOf && (
                        <span className="block font-mono text-[11px] text-fg-muted truncate mt-0.5">Branch of {row.conversation.branchOf.title}</span>
                      )}
                      <span className="block text-[13.5px] text-fg-muted truncate mt-0.5 lg:mt-2">{row.preview || "No lines yet"}</span>
                      {marks[row.conversation.id] === "running" && (
                        <span className="flex items-center gap-1.5 mt-1 text-[12px] font-semibold text-pen">
                          <span aria-hidden="true" className="w-[7px] h-[7px] rounded-full bg-pen animate-pulse motion-reduce:animate-none" />
                          Writing a reply…
                        </span>
                      )}
                      {marks[row.conversation.id] === "new" && (
                        <span className="flex items-center gap-1.5 mt-1 text-[12px] font-semibold text-ok">
                          <span aria-hidden="true" className="w-[7px] h-[7px] rounded-full bg-ok" />
                          New reply
                        </span>
                      )}
                    </span>
                    <span className="lg:hidden font-mono text-[11px] text-fg-muted flex-shrink-0">{formatTime(row.conversation.updatedAt)}</span>
                  </button>
                  <button
                    onClick={() => setMenuFor(row)}
                    className="absolute right-0 lg:right-2 top-1/2 lg:top-3 -translate-y-1/2 lg:translate-y-0 w-10 h-10 rounded-lg flex items-center justify-center text-fg-muted hover:text-fg hover:bg-sunken"
                    aria-label={`More for ${storyTitle(row)}`}
                  >
                    <svg className="w-[18px] h-[18px]" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {menuFor && (
        <Sheet label={storyTitle(menuFor)} onClose={closeMenu}>
          <div className="label-mono mb-1">Story</div>
          <h3 className="m-0 mb-3 font-story text-[22px] font-medium text-fg">{storyTitle(menuFor)}</h3>
          {renaming !== null ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                onRename(menuFor.conversation, renaming);
                closeMenu();
              }}
            >
              <input
                autoFocus
                value={renaming}
                onChange={(e) => setRenaming(e.target.value)}
                placeholder={menuFor.character.name}
                aria-label="Story name"
                className="h-12 px-3.5 rounded-xl border border-line-strong bg-raised text-[15px] text-fg focus:outline-none focus:border-you"
              />
              <p className="m-0 text-[12.5px] text-fg-muted">Leave empty to use the character&apos;s name.</p>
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
                hint="Give this story its own name"
                onClick={() => setRenaming(menuFor.conversation.title ?? "")}
              />
              <SheetRow
                danger
                icon={<svg fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>}
                title="Delete story"
                hint="You can undo for a few seconds"
                onClick={() => {
                  onDelete(menuFor.conversation);
                  closeMenu();
                }}
              />
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
