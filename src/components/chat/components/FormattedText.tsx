"use client";

import { useMemo } from "react";
import { parseRoleplayText, getSegmentClasses } from "@/lib/text-formatter";
import { SafeHtml } from "@/lib/html-render";
import { CollapsibleTagSection } from "./CollapsibleTagSection";

interface FormattedTextProps {
  content: string;
}

export function FormattedText({ content }: FormattedTextProps) {
  const segments = useMemo(() => parseRoleplayText(content), [content]);

  return (
    <span className="whitespace-pre-wrap break-words">
      {segments.map((segment, index) => {
        const key = `${segment.type}-${index}`;
        const classes = getSegmentClasses(segment.type);
        
        switch (segment.type) {
          case "action":
            return (
              <span key={key} className={classes}>
                <span className="text-fg-muted">*</span>
                {segment.content}
                <span className="text-fg-muted">*</span>
              </span>
            );
          case "dialogue":
            return (
              <span key={key} className={classes}>
                <span className="text-fg-muted">&ldquo;</span>
                {segment.content}
                <span className="text-fg-muted">&rdquo;</span>
              </span>
            );
          case "thought":
            return (
              <span key={key} className={classes}>
                <span className="text-fg-muted">(</span>
                {segment.content}
                <span className="text-fg-muted">)</span>
              </span>
            );
          case "ooc":
            return (
              <span key={key} className={classes}>
                <span className="text-pen">((</span>
                {segment.content}
                <span className="text-pen">))</span>
              </span>
            );
          case "bold":
            return (
              <strong key={key} className={classes}>
                {segment.content}
              </strong>
            );
          case "code":
            return (
              <code key={key} className={classes}>
                {segment.content}
              </code>
            );
          case "codeblock":
            return (
              <pre key={key} className={classes}>
                <code>{segment.content}</code>
              </pre>
            );
          case "html":
            return <SafeHtml key={key} html={segment.content} block={segment.block} />;
          case "collapsible":
            return (
              <CollapsibleTagSection 
                key={key} 
                tagName={segment.tagName || "tag"} 
                content={segment.content} 
              />
            );
          default:
            return (
              <span key={key} className={classes}>
                {segment.content}
              </span>
            );
        }
      })}
    </span>
  );
}
