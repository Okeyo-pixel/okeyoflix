"use client";

import { CloseIcon } from "@/components/icons";

/**
 * A card with a remove (×) button (BUILD_PLAN Phase 8): shown on hover or keyboard focus,
 * always shown on touch screens (`.removable` rules in globals.css).
 */
export function RemovableCard({
  label,
  onRemove,
  children,
  className = "",
}: {
  /** e.g. "Remove Severance from My List". */
  label: string;
  onRemove: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`removable relative shrink-0 snap-start ${className}`}>
      {children}
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={onRemove}
        className="removable-btn grid place-items-center rounded-full border border-fg/40 bg-bg/85 text-fg hover:border-fg hover:bg-bg focus-visible:outline-2 focus-visible:outline-accent [&_svg]:size-4"
      >
        <CloseIcon />
      </button>
    </div>
  );
}
