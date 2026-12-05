"use client";

import { useEffect, useRef, useState } from "react";
import { PosterCard } from "@/components/cards/PosterCard";
import type { CardTitle } from "@/lib/card";

type Cursor = { popularity: number; id: string } | null;

/**
 * Poster grid that loads the next 48 titles as you near the bottom (Free page, NEXT_STEPS
 * 5.2). Pages use a keyset cursor (/api/browse), so title 2,000 loads as fast as title 50.
 */
export function InfiniteGrid({
  initial,
  next: firstNext,
  total,
  query,
  endpoint = "/api/browse",
  wide = false,
}: {
  initial: CardTitle[];
  next: Cursor;
  total: number;
  /** URL params for the endpoint (section + filters). */
  query: string;
  /** Next-page API (same `after=<popularity|pos>~<id>` cursor contract). */
  endpoint?: string;
  /** Landscape 16:9 grid (rows of video art), per the card rules. */
  wide?: boolean;
}) {
  const [cards, setCards] = useState(initial);
  const [next, setNext] = useState<Cursor>(firstNext);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !next || loading || failed) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        setLoading(true);
        fetch(`${endpoint}?${query}&after=${encodeURIComponent(`${next.popularity}~${next.id}`)}`)
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
          .then((j: { cards: CardTitle[]; next: Cursor }) => {
            // Guard against duplicates if a request is ever repeated.
            setCards((prev) => {
              const seen = new Set(prev.map((c) => c.id));
              return [...prev, ...j.cards.filter((c) => !seen.has(c.id))];
            });
            setNext(j.next);
          })
          .catch(() => setFailed(true))
          .finally(() => setLoading(false));
      },
      { rootMargin: "1200px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [next, loading, failed, query, endpoint]);

  if (cards.length === 0) {
    return (
      <div className="py-16 text-center text-muted">
        Nothing matches these filters. Try removing one.
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted" aria-live="polite">
        Showing {cards.length.toLocaleString()} of {total.toLocaleString()} titles
      </p>
      <ul
        className={
          wide
            ? "grid grid-cols-2 gap-x-2 gap-y-4 md:grid-cols-3 lg:grid-cols-4"
            : "grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8"
        }
      >
        {cards.map((c, i) => (
          <li key={c.id}>
            <PosterCard card={c} fluid wide={wide} priority={i < (wide ? 8 : 16)} />
          </li>
        ))}
        {loading &&
          Array.from({ length: 8 }, (_, i) => (
            <li key={`s${i}`}>
              <div
                className="skeleton rounded-md motion-safe:animate-shimmer"
                style={{ aspectRatio: wide ? "16 / 9" : "2 / 3" }}
              />
            </li>
          ))}
      </ul>
      {failed && (
        <p className="text-center text-sm text-muted">
          Couldn&apos;t load more.{" "}
          <button type="button" className="underline" onClick={() => setFailed(false)}>
            Try again
          </button>
        </p>
      )}
      <div ref={sentinel} aria-hidden className="h-px" />
    </div>
  );
}
