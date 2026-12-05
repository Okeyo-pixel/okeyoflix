"use client";

import { useEffect, useRef, useState } from "react";
import { PosterCard } from "@/components/cards/PosterCard";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { ROW_HEAD } from "@/config/rows";
import { isLandscapeRow, type CardTitle } from "@/lib/card";
import { Row } from "./Row";
import { RowTail } from "./RowTail";

/** Rows load this far before they scroll into view. */
const LOAD_MARGIN = "600px 0px";
/** Rows further than this from the viewport unmount their cards (§8.1: memory stays low). */
const KEEP_MARGIN = "2500px 0px";

/**
 * A row that fetches its (already chosen) cards when it nears the viewport (docs/ui-spec.md
 * §3: lazy-load rows), shows a shimmer skeleton until then, and is virtualised: far off-screen
 * it becomes an empty block of the same height, so hundreds of rows don't keep their images.
 */
export function LazyRow({
  ids,
  title,
  seeAllHref,
}: {
  /** Title ids chosen for this row by the server (sampled per request). */
  ids: string[];
  title: string;
  seeAllHref?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [cards, setCards] = useState<CardTitle[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** Height of the row while it's parked far off-screen (null = rendered). */
  const [parked, setParked] = useState<number | null>(null);

  // Load once, shortly before the row scrolls into view.
  useEffect(() => {
    const el = ref.current;
    if (!el || cards) return;
    let cancelled = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        // Repeated id= params: some ids (Wikimedia file names) contain commas and spaces.
        fetch(`/api/cards?${new URLSearchParams(ids.slice(0, ROW_HEAD).map((id) => ["id", id]))}`)
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
          .then((j: { cards: CardTitle[] }) => {
            if (cancelled) return;
            // A sensitive title is never a row's first card (§6.2).
            const list = [...j.cards];
            const safe = list.findIndex((c) => !c.sensitive);
            if (safe > 0) list.unshift(...list.splice(safe, 1));
            setCards(list);
          })
          .catch(() => !cancelled && setFailed(true));
      },
      { rootMargin: LOAD_MARGIN },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [ids, cards]);

  // Virtualisation: track whether the row is within a few screens of the viewport.
  useEffect(() => {
    const el = ref.current;
    if (!el || !cards) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setParked(null);
        else if (el.offsetHeight > 0) setParked(el.offsetHeight);
      },
      { rootMargin: KEEP_MARGIN },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [cards]);

  if (failed || cards?.length === 0) return null;
  if (!cards) {
    return (
      <div ref={ref}>
        <RowSkeleton />
      </div>
    );
  }
  if (parked !== null) {
    return <div ref={ref} style={{ height: parked }} aria-hidden />;
  }
  const wide = isLandscapeRow(cards);
  return (
    <div ref={ref}>
      <Row title={title} seeAllHref={seeAllHref}>
        {cards.map((c) => (
          <PosterCard key={c.id} card={c} wide={wide} />
        ))}
        <RowTail ids={ids.slice(ROW_HEAD)} wide={wide} />
      </Row>
    </div>
  );
}
