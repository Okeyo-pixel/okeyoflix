"use client";

import { useEffect } from "react";
import { dismissUndo, useUndo } from "@/lib/removals";

const SHOW_MS = 5000;

/** The 5-second "Undo" toast after a removal (BUILD_PLAN Phase 8). Mounted once in the layout. */
export function UndoToast() {
  const toast = useUndo();
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(dismissUndo, SHOW_MS);
    return () => window.clearTimeout(t);
  }, [toast]);

  return (
    <div
      role="status"
      aria-live="polite"
      // Above the mobile tab bar; centred (inline: no generated-CSS dependency).
      style={{
        position: "fixed",
        left: "50%",
        bottom: "calc(5.5rem + env(safe-area-inset-bottom))",
        transform: "translateX(-50%)",
        zIndex: 60,
        width: "max-content",
        maxWidth: "calc(100vw - 2rem)",
      }}
    >
      {toast && (
        <div className="flex items-center gap-4 rounded-md border border-line bg-elevated px-4 py-3 text-sm text-fg shadow-xl">
          <span className="min-w-0 truncate">{toast.message}</span>
          <button
            type="button"
            onClick={() => {
              toast.undo();
              dismissUndo();
            }}
            className="shrink-0 rounded font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
