"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { syncPrefCookies, useList } from "@/lib/prefs-store";
import { setActiveProfile, useActiveProfile } from "@/lib/profile-store";
import { LazyRow } from "./LazyRow";

/** Cards per endless row: fewer than the top rows (40) so small taste pools last longer. */
const ROW_SIZE = 20;
/** Rows left with fewer new titles than this (after de-duplication) are skipped. */
const MIN_ROW = 6;
/** Safety stop: never request more than this many batches in one page view. */
const MAX_BATCHES = 400;

interface FeedRow {
  id: string;
  label: string;
  ids: string[];
}

/**
 * Endless feed (NEXT_STEPS §8.1): when the user is ~1.5 screens from the bottom, loads the
 * next ~5 rows from /api/rows, drops titles already shown on this page (and "Not for me"
 * ones), and appends them. Rows virtualise themselves (LazyRow). At the true end it says so
 * and links to Explore and Free; the footer only follows after that.
 */
export function EndlessRows({ scope, shown }: { scope: string; shown: string[] }) {
  const profile = useActiveProfile();
  const hidden = useList(profile, "hidden");
  const router = useRouter();
  const [rows, setRows] = useState<FeedRow[]>([]);
  const [batch, setBatch] = useState(0);
  const [loading, setLoading] = useState(false);
  const [ended, setDone] = useState(false);
  const done = ended || batch >= MAX_BATCHES;
  const [failed, setFailed] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const seen = useRef<Set<string> | null>(null);
  const start = useRef<number | null>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || loading || done || failed) return;
    seen.current ??= new Set(shown);
    // Random starting point per page load: fresh rows on every refresh (§5.3).
    start.current ??= Math.floor(Math.random() * 1_000_000);
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        setLoading(true);
        const q = new URLSearchParams({
          scope,
          batch: String(batch),
          start: String(start.current),
        });
        fetch(`/api/rows?${q}`)
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
          .then((j: { rows: FeedRow[]; done: boolean }) => {
            const used = seen.current ?? new Set<string>();
            const skip = new Set(hidden);
            const fresh: FeedRow[] = [];
            for (const r of j.rows) {
              const ids = r.ids.filter((id) => !used.has(id) && !skip.has(id)).slice(0, ROW_SIZE);
              if (ids.length < MIN_ROW) continue;
              ids.forEach((id) => used.add(id));
              fresh.push({ ...r, ids });
            }
            setRows((prev) => [...prev, ...fresh]);
            setDone(j.done);
            // Next batch; if this one added nothing, the observer fires again at once.
            setBatch((b) => b + 1);
          })
          .catch(() => setFailed(true))
          .finally(() => setLoading(false));
      },
      // ~1.5 screens before the bottom.
      { rootMargin: "0px 0px 150% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [batch, loading, done, failed, scope, shown, hidden]);

  const goExplore = () => {
    setActiveProfile("explore");
    syncPrefCookies("explore");
    router.push("/");
    router.refresh();
  };

  return (
    <div className="space-y-6 md:space-y-8">
      {rows.map((r) => (
        <LazyRow key={r.id} ids={r.ids} title={r.label} />
      ))}
      {loading && (
        <>
          <RowSkeleton />
          <RowSkeleton />
        </>
      )}
      {failed && (
        <p className="px-4 text-center text-sm text-muted md:px-12">
          Couldn&apos;t load more rows.{" "}
          <button type="button" className="underline" onClick={() => setFailed(false)}>
            Try again
          </button>
        </p>
      )}
      {done && (
        <div className="mx-4 rounded-md border border-line bg-elevated p-6 text-center md:mx-12">
          <p className="text-lg font-semibold text-fg">
            You&apos;ve reached the end — explore more
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            {profile !== "explore" && (
              <button
                type="button"
                onClick={goExplore}
                className="rounded-md bg-accent px-4 py-2 font-semibold text-on-accent hover:bg-accent-hover"
              >
                Switch to Explore
              </button>
            )}
            <Link
              href="/free"
              className="rounded-md border border-line px-4 py-2 font-semibold text-fg hover:bg-hover"
            >
              Free to watch
            </Link>
          </div>
        </div>
      )}
      <div ref={sentinel} aria-hidden className="h-px" />
    </div>
  );
}
