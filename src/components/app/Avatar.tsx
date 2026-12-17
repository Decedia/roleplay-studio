"use client";

import { SPEAKER_COLORS } from "@/components/chat/components/ScriptText";

const AVATAR_COLORS = [...SPEAKER_COLORS, "#5B4BA8", "#4A4A52"];

/** A stable colour for a name, used behind initials. */
export function avatarColor(name: string): string {
  let hash = 0;
  for (const ch of name.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

interface AvatarProps {
  name: string;
  src?: string;
  /** Pixel size of the circle. */
  size?: number;
  color?: string;
  className?: string;
}

/** Round picture, or the first letter on a colour. */
export function Avatar({ name, src, size = 40, color, className = "" }: AvatarProps) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) };
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" style={style} className={`rounded-full object-cover flex-shrink-0 ${className}`} />;
  }
  return (
    <span
      aria-hidden="true"
      style={{ ...style, background: color ?? avatarColor(name) }}
      className={`rounded-full text-white font-story font-medium flex items-center justify-center flex-shrink-0 ${className}`}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
