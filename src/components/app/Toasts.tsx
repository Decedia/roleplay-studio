"use client";

import type { Toast } from "@/hooks/useToast";

const Icon = ({ type }: { type: Toast["type"] }) => {
  if (type === "loading") {
    return <span className="w-5 h-5 rounded-full border-2 border-page/30 border-t-page animate-spin motion-reduce:animate-none flex-shrink-0" aria-hidden="true" />;
  }
  const tone = type === "success" ? "bg-ok" : type === "error" ? "bg-pen" : "bg-page/20";
  const d = type === "success" ? "m7 12.5 3.2 3.2L17 9" : type === "error" ? "M12 7.5v5.5M12 16.5h.01" : "M12 11v5M12 7.5h.01";
  return (
    <span className={`w-6 h-6 rounded-full ${tone} text-white flex items-center justify-center flex-shrink-0`} aria-hidden="true">
      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.6} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d={d} /></svg>
    </span>
  );
};

/** The app's pop-ups: one dark card each, above the bottom bar on phones, bottom right on desktop. */
export function Toasts({ toasts, onDismiss, raised = false }: { toasts: Toast[]; onDismiss: (id: string) => void; raised?: boolean }) {
  return (
    <div className={`fixed z-[76] left-3 right-3 ${raised ? "bottom-[136px]" : "bottom-[96px]"} lg:left-auto lg:right-6 lg:bottom-6 lg:w-[380px] flex flex-col gap-2 pointer-events-none`}>
      {toasts.map(toast => (
        <div
          key={toast.id}
          role={toast.type === "error" ? "alert" : "status"}
          className="pointer-events-auto rounded-2xl bg-fg text-page shadow-[0_8px_24px_rgba(0,0,0,0.18)] pl-3.5 pr-2 py-2.5 flex items-center gap-3"
        >
          <Icon type={toast.type} />
          <span className="flex-1 min-w-0">
            <span className="block text-[13.5px] font-semibold leading-snug line-clamp-4 break-words">{toast.message}</span>
            {toast.detail && <span className="block text-[12px] leading-snug opacity-75 line-clamp-4 break-words">{toast.detail}</span>}
          </span>
          {toast.action && (
            <button
              onClick={() => { toast.action?.onClick(); onDismiss(toast.id); }}
              className="h-9 px-3.5 rounded-full bg-page text-fg text-[13px] font-semibold flex-shrink-0"
            >
              {toast.action.label}
            </button>
          )}
          {toast.type !== "loading" && (
            <button onClick={() => onDismiss(toast.id)} aria-label="Dismiss" className="w-9 h-9 rounded-full flex items-center justify-center opacity-75 hover:opacity-100 flex-shrink-0">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
