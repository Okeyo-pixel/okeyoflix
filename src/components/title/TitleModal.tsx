"use client";

import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useContext, useEffect, useId, useRef } from "react";
import { CloseIcon } from "@/components/icons";
import { modalChanged } from "@/lib/media";

/** The dialog's label id (unique per open modal: closed ones stay in the DOM, hidden). */
const LabelContext = createContext<string | undefined>(undefined);
export const useModalLabelId = (): string | undefined => useContext(LabelContext);

const FOCUSABLE =
  'a[href], button:not([disabled]), select, input, textarea, iframe, [tabindex]:not([tabindex="-1"])';

/**
 * Title detail modal (docs/ui-spec.md §3 Title detail): a large centred panel over the page,
 * with its own URL. Closes on Esc, the close button or a click outside (router.back, so the
 * page underneath keeps its scroll position). Keeps keyboard focus inside while open, locks
 * the page scroll, fades and scales in (no scaling with reduced motion). Full screen on phones.
 */
export function TitleModal({ children }: { children: ReactNode }) {
  const router = useRouter();
  const panel = useRef<HTMLDivElement>(null);
  const labelId = useId();

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = "hidden";
    // Media rule: an open modal pauses the hero trailer (src/lib/media.ts). The cleanup also
    // runs when Next hides a closed modal in <Activity>.
    modalChanged(1);
    // Esc on the document, not just the panel: focus falls to <body> when the trailer
    // replaces the button that had it. (Only the visible modal's effect is active: Next
    // hides closed ones in <Activity>, which runs this cleanup.)
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      router.back();
    };
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("keydown", onEsc);
      html.style.overflow = overflow;
      modalChanged(-1);
      previous?.focus?.({ preventScroll: true });
    };
  }, [router]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !panel.current) return;
    // Focus trap: wrap Tab / Shift+Tab inside the panel.
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => el.offsetParent !== null,
    );
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (
      e.shiftKey &&
      (document.activeElement === first || document.activeElement === panel.current)
    ) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] overflow-y-auto overscroll-contain bg-black/70 motion-safe:animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) router.back();
      }}
      onKeyDown={onKeyDown}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
        tabIndex={-1}
        className="relative mx-auto min-h-svh w-full max-w-[880px] overflow-hidden bg-bg shadow-2xl shadow-black outline-none md:my-8 md:min-h-0 md:rounded-lg md:ring-1 md:ring-line motion-safe:animate-modal-in"
      >
        <button
          type="button"
          onClick={() => router.back()}
          aria-label="Close"
          className="absolute top-3 right-3 z-20 grid size-10 place-items-center rounded-full bg-bg/80 text-fg ring-1 ring-line hover:bg-hover [&_svg]:size-5"
        >
          <CloseIcon />
        </button>
        <LabelContext value={labelId}>{children}</LabelContext>
      </div>
    </div>
  );
}
