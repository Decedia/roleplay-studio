"use client";

import type { StoryMoment } from "@/components/chat/components/ScriptText";
import { Avatar, avatarColor } from "./Avatar";

interface MomentCardProps {
  moment: StoryMoment;
  /** Picture to show: drawn for this look, else the character's portrait. */
  image?: string;
  /** True when the picture was drawn for exactly this look. */
  drawn?: boolean;
  /** Opens the portrait page for this look. Absent while a reply streams. */
  onDraw?: () => void;
  /** Set when a picture was drawn for this look and the person is in the cast. */
  onUseAsPortrait?: () => void;
  /** True when that drawn picture is already the character's portrait. */
  isPortrait?: boolean;
}

const drawButton = "inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-sunken px-3.5 font-sans text-[13px] font-medium text-fg hover:bg-line transition-colors";

function DrawIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />
    </svg>
  );
}

/**
 * A story moment from the reply: a big card when someone enters, a slim one
 * when their look changes, and a pill when they come back.
 */
export function MomentCard({ moment, image, drawn, onDraw, onUseAsPortrait, isPortrait }: MomentCardProps) {
  const { kind, name, looks } = moment;

  if (kind === "return") {
    return (
      <div className="flex items-center gap-2.5 my-1 font-sans">
        <div className="flex-1 h-px bg-line" />
        <div className="flex items-center gap-2 rounded-full border border-line-strong bg-raised py-1 pl-1 pr-3">
          <Avatar name={name} src={image} size={28} />
          <span className="text-[13px] text-fg"><b className="font-semibold">{name}</b> is back</span>
        </div>
        <div className="flex-1 h-px bg-line" />
      </div>
    );
  }

  if (kind === "look") {
    return (
      <div className="rounded-2xl border border-line-strong bg-raised p-3 flex flex-wrap items-center gap-3 font-sans">
        <Avatar name={name} src={image} size={48} />
        <div className="flex-1 min-w-[160px] flex flex-col gap-0.5">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-you">New look · {name}</span>
          {looks && <span className="text-[13.5px] leading-[1.45] text-fg-soft">{looks}</span>}
        </div>
        {(onDraw || onUseAsPortrait) && (
          <div className="flex gap-2 ml-auto">
            {onDraw && <button onClick={onDraw} className={drawButton}><DrawIcon />{drawn ? "Redraw" : "Draw portrait"}</button>}
            {onUseAsPortrait && (isPortrait
              ? <span className="inline-flex h-9 items-center px-1 text-[13px] text-fg-muted">Their portrait</span>
              : <button onClick={onUseAsPortrait} className={drawButton}>Use as portrait</button>)}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-line-strong bg-raised overflow-hidden flex font-sans">
      <div className="w-[104px] flex-shrink-0 self-stretch min-h-[128px] relative" style={image ? undefined : { background: avatarColor(name) }}>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt={`Portrait of ${name}`} className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center font-story text-[44px] text-white">
            {name.charAt(0).toUpperCase()}
          </span>
        )}
      </div>
      <div className="flex-1 min-w-0 px-4 py-3 flex flex-col gap-1">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-pen">Enters the story</span>
        <span className="font-story text-[22px] font-semibold leading-tight text-fg">{name}</span>
        {looks && <span className="text-[13.5px] leading-[1.45] text-fg-soft">{looks}</span>}
        {(onDraw || onUseAsPortrait) && (
          <div className="flex flex-wrap gap-2 mt-1.5">
            {onDraw && <button onClick={onDraw} className={drawButton}><DrawIcon />{drawn ? "Redraw" : "Draw portrait"}</button>}
            {onUseAsPortrait && !isPortrait && <button onClick={onUseAsPortrait} className={drawButton}>Use as portrait</button>}
          </div>
        )}
      </div>
    </div>
  );
}
