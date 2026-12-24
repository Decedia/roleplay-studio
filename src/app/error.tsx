"use client";

import { useEffect } from "react";
import { addLog } from "@/lib/debugLogger";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    addLog("error", [
      `React error boundary: ${error.message}`,
      error.stack || "",
      error.digest ? `digest: ${error.digest}` : "",
    ]);
  }, [error]);

  return (
    <div className="flex items-center justify-center min-h-screen p-4">
      <div className="max-w-md w-full bg-raised border border-line-strong rounded-2xl p-6 text-center">
        <div className="flex justify-center mb-4">
          <svg className="w-12 h-12 text-pen" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
          </svg>
        </div>
        <h2 className="text-xl font-semibold text-fg mb-2">Something went wrong</h2>
        <p className="text-sm text-fg-muted mb-4">{error.message}</p>
        <button
          onClick={reset}
          className="px-4 py-2 bg-pen text-on-pen rounded-lg hover:bg-pen-soft transition-colors"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
