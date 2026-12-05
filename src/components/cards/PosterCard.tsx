"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Availability, LiveBadge, QualityBadge } from "@/components/ui/Badge";
import type { CardTitle } from "@/lib/card";
import { reveal, useAlwaysSensitive, useList, useRevealed } from "@/lib/prefs-store";
import { useActiveProfile } from "@/lib/profile-store";
import { CardArt } from "./CardArt";
import { CardPreview } from "./CardPreview";

const HOVER_DELAY_MS = 400;
const SCALE = 1.4;
const MIN_PREVIEW_W = 280;
const EDGE_GAP = 8;

type ForcedState = "default" | "hover" | "focus";

interface Placement {
  left: number;
  top: number;
  width: number;
  origin: "left" | "center" | "right";
  startScale: number;
}

/**
 * Netflix-style card. Default: poster (2:3) or 16:9 thumbnail (`wide`). Desktop hover
 * (after ~400 ms) opens an enlarged preview that expands inward at the row edges.
 * `forceState` renders a fixed state for the /design page.
 */
export function PosterCard({
  card,
  wide = false,
  live = false,
  progress,
  forceState,
  fluid = false,
  priority = false,
  preview = true,
  replace = false,
}: {
  card: CardTitle;
  wide?: boolean;
  live?: boolean;
  /** 0–1: Continue Watching progress bar. */
  progress?: number;
  forceState?: ForcedState;
  /** Fill the parent's width (grids) instead of the row's computed card width. */
  fluid?: boolean;
  /** Load the image eagerly (first cards above the fold). */
  priority?: boolean;
  /** false: no hover preview (cards inside the title modal, which scrolls on its own). */
  preview?: boolean;
  /** Replace the history entry (title modal: back still closes it). */
  replace?: boolean;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  const timer = useRef<number | null>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [entered, setEntered] = useState(false);
  const profile = useActiveProfile();
  const hidden = useList(profile, "hidden").includes(card.id);
  const revealed = useRevealed(card.id);
  const alwaysSensitive = useAlwaysSensitive(profile);
  // Sensitive titles stay blurred until tapped (this session) or the profile opts in (§6.2).
  const concealed = card.sensitive && !revealed && !alwaysSensitive;

  const close = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setEntered(false);
    setPlacement(null);
  }, []);

  const open = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const bounds = el.closest("[data-row]")?.getBoundingClientRect() ?? {
      left: 0,
      right: window.innerWidth,
    };
    const width = Math.max(rect.width * SCALE, MIN_PREVIEW_W);
    let left = rect.left + rect.width / 2 - width / 2;
    let origin: Placement["origin"] = "center";
    if (left < bounds.left + EDGE_GAP) {
      left = Math.max(rect.left, EDGE_GAP);
      origin = "left";
    } else if (left + width > bounds.right - EDGE_GAP) {
      left = Math.min(rect.right, window.innerWidth - EDGE_GAP) - width;
      origin = "right";
    }
    const imageH = (width * 9) / 16;
    const top = Math.max(
      window.scrollY + EDGE_GAP,
      window.scrollY + rect.top + rect.height / 2 - imageH / 2 - 24,
    );
    setPlacement({
      left: left + window.scrollX,
      top,
      width,
      origin,
      startScale: rect.width / width,
    });
    requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
  }, []);

  const onEnter = () => {
    // Only on devices with a real hover pointer (no previews on touch).
    if (!preview || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    // Hover never reveals a sensitive title.
    if (concealed) return;
    timer.current = window.setTimeout(open, HOVER_DELAY_MS);
  };
  const onLeave = (e: React.MouseEvent) => {
    // Moving from the card into its preview keeps it open.
    const to = e.relatedTarget as Node | null;
    if (to && to instanceof Node && document.getElementById("card-preview")?.contains(to)) return;
    close();
  };

  useEffect(() => {
    if (!placement) return;
    const onScroll = () => close();
    window.addEventListener("scroll", onScroll, { passive: true });
    const row = ref.current?.closest("[data-row-scroller]");
    row?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      row?.removeEventListener("scroll", onScroll);
    };
  }, [placement, close]);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  if (forceState === "hover") {
    return (
      <div className="w-[300px]">
        <CardPreview card={card} />
      </div>
    );
  }

  // "Not for me": never shown again to this profile (§7.4).
  if (hidden) return null;

  return (
    <>
      <Link
        ref={ref}
        href={`/title/${card.slug}`}
        replace={replace}
        scroll={!replace}
        data-card
        onMouseEnter={onEnter}
        onMouseLeave={onLeave}
        onFocus={close}
        onClick={(e) => {
          if (!concealed) return;
          // First tap reveals (this session only); the next one opens the title.
          e.preventDefault();
          reveal(card.id);
        }}
        className={`group/card relative block shrink-0 snap-start overflow-hidden rounded-md bg-elevated transition-[filter] duration-200 hover:brightness-110 ${
          wide
            ? fluid
              ? "aspect-video w-full"
              : "aspect-video w-[calc((100vw-2*var(--pad))/var(--n-wide)-0.5rem)]"
            : fluid
              ? "aspect-[2/3] w-full"
              : "aspect-[2/3] w-[calc((100vw-2*var(--pad))/var(--n)-0.5rem)]"
        } ${forceState === "focus" ? "outline-2 outline-offset-2 outline-accent" : ""}`}
      >
        {/* Accessible name: the title first, then the visible badge text (WCAG 2.5.3). */}
        <span className="sr-only">{`${card.title}${card.year ? ` (${card.year})` : ""}`}</span>
        <CardArt
          card={card}
          wide={wide}
          concealed={concealed}
          priority={priority}
          sizes={
            wide
              ? "(min-width: 768px) 30vw, 70vw"
              : "(min-width: 1280px) 16vw, (min-width: 768px) 22vw, 32vw"
          }
        />
        <span className="absolute top-1.5 right-1.5 left-1.5 flex min-w-0 gap-1">
          {live ? (
            <LiveBadge />
          ) : (
            <Availability playable={card.playable} providers={card.providers} />
          )}
        </span>
        {card.playable && card.quality && !live && (
          <span className="absolute top-1.5 right-1.5">
            <QualityBadge quality={card.quality} />
          </span>
        )}
        {progress !== undefined && (
          <span className="absolute inset-x-0 bottom-0 h-1 bg-line" aria-hidden>
            <span
              className="block h-full bg-accent"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </span>
        )}
      </Link>
      {placement &&
        createPortal(
          <div
            id="card-preview"
            onMouseLeave={close}
            style={{
              left: placement.left,
              top: placement.top,
              width: placement.width,
              transformOrigin: `${placement.origin} center`,
              transform: entered ? "scale(1)" : `scale(${placement.startScale})`,
              opacity: entered ? 1 : 0,
            }}
            className="absolute z-50 transition-[transform,opacity] duration-[250ms] ease-out motion-reduce:transform-none!"
          >
            <CardPreview card={card} />
          </div>,
          document.body,
        )}
    </>
  );
}
