"use client";

import React from "react";

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  disabled?: boolean;
  isLoading?: boolean;
  onCancel?: () => void;
}

export function ChatInput({
  value,
  onChange,
  onSubmit,
  onKeyDown,
  placeholder = "Type a message...",
  disabled = false,
  isLoading = false,
  onCancel,
}: ChatInputProps) {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  
  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!value) {
      el.style.height = "auto";
      el.style.height = "48px";
    }
  }, [value]);

  const handleInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
    const target = e.target as HTMLTextAreaElement;
    target.style.height = "auto";
    target.style.height = Math.min(target.scrollHeight, 200) + "px";
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (onKeyDown) {
      onKeyDown(e);
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 border-t border-line bg-raised z-50">
      <div className="max-w-[720px] mx-auto px-3 sm:px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onInput={handleInput}
            placeholder={placeholder}
            rows={1}
            aria-label={placeholder}
            className="flex-1 min-h-[48px] max-h-[200px] resize-none rounded-2xl border border-line-strong bg-page px-4 py-3 text-[15px] leading-snug text-fg placeholder-fg-muted focus:outline-none focus:border-you disabled:opacity-60"
            disabled={disabled}
          />
          {isLoading && onCancel ? (
            <button
              key="stop"
              type="button"
              onClick={(e) => {
                // Stops the click from also sending once this becomes Send.
                e.preventDefault();
                onCancel();
              }}
              className="w-12 h-12 flex-shrink-0 rounded-2xl border border-line-strong bg-raised text-fg flex items-center justify-center hover:bg-sunken"
              aria-label="Stop"
              title="Stop"
            >
              <span className="w-3.5 h-3.5 rounded-[3px] bg-fg" aria-hidden="true" />
            </button>
          ) : (
            <button
              key="send"
              type="submit"
              disabled={disabled || isLoading}
              className="btn-pen w-12 h-12 flex-shrink-0 rounded-2xl"
              aria-label={value.trim() ? "Send" : "Send the last message again"}
              title={value.trim() ? "Send" : "Send the last message again"}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5m-6 6 6-6 6 6" /></svg>
            </button>
          )}
        </form>
        <p className="m-0 mt-1.5 text-[12px] text-fg-muted hidden sm:block">Enter sends, Shift+Enter adds a line. Sending nothing asks again.</p>
      </div>
    </div>
  );
}
