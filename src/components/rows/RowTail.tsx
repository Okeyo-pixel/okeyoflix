"use client";

import { useEffect, useRef, useState } from "react";
import { PosterCard } from "@/components/cards/PosterCard";
import type { CardTitle } from "@/lib/card";

/**
 * The rest of a row (BUILD_PLAN Phase 9 performance): the first ROW_HEAD cards
 * (src/config/rows.ts) render up front; these load when a marker after them comes within
 * ~600 px of the row's visible area, so pages start with a much smaller DOM.
 */
export function RowTail({ ids, wide }: { ids: string[]; wide: boolean }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [cards, setCards] = useState<CardTitle[] | null>(null);

  useEffect(() => {
    const el = marker.current;
    if (!el || cards || ids.length === 0) return;
    let cancelled = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        fetch(`/api/cards?${new URLSearchParams(ids.slice(0, 60).map((id) => ["id", id]))}`)
          .then((r) => (r.ok ? (r.json() as Promise<{ cards: CardTitle[] }>) : null))
          .then((j) => !cancelled && j && setCards(j.cards))
          .catch(() => {});
      },
      // Root = the row's own scroller: its overflow clips the marker, so a viewport root's
      // margin would never see it coming.
      { root: el.parentElement, rootMargin: "0px 600px" },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [ids, cards]);

  if (cards) {
    return (
      <>
        {cards.map((c) => (
          <PosterCard key={c.id} card={c} wide={wide} />
        ))}
      </>
    );
  }
  // A zero-width marker at the end of the server-rendered cards.
  return ids.length > 0 ? (
    <span ref={marker} aria-hidden className="shrink-0" style={{ width: 1 }} />
  ) : null;
}
