"use client";

import { useEffect, useRef, useState } from "react";
import { PosterCard } from "@/components/cards/PosterCard";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { isLandscapeRow, type CardTitle } from "@/lib/card";
import { Row } from "./Row";

/**
 * A row that fetches its (already chosen) cards when it nears the viewport (docs/ui-spec.md §3 Motion and
 * loading: lazy-load rows). Shows a shimmer skeleton until then.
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

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        // Repeated id= params: some ids (Wikimedia file names) contain commas and spaces.
        fetch(`/api/cards?${new URLSearchParams(ids.map((id) => ["id", id]))}`)
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
          .then((j: { cards: CardTitle[] }) => !cancelled && setCards(j.cards))
          .catch(() => !cancelled && setFailed(true));
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [ids]);

  if (failed) return null;
  if (!cards) {
    return (
      <div ref={ref}>
        <RowSkeleton />
      </div>
    );
  }
  if (cards.length === 0) return null;
  const wide = isLandscapeRow(cards);
  return (
    <Row title={title} seeAllHref={seeAllHref}>
      {cards.map((c) => (
        <PosterCard key={c.id} card={c} wide={wide} />
      ))}
    </Row>
  );
}
