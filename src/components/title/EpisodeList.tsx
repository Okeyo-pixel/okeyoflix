"use client";

import Link from "next/link";
import { useState } from "react";
import { PlayIcon } from "@/components/icons";

export interface EpisodeItem {
  id: string;
  season: number;
  episode: number;
  title: string;
  overview: string;
  runtimeMinutes: number | null;
  airDate: string | null;
}

/** "Episodes" with a season dropdown (docs/ui-spec.md §3 Title detail). */
export function EpisodeList({
  slug,
  episodes,
  headingLevel,
}: {
  slug: string;
  episodes: EpisodeItem[];
  /** One below the title: 2 on the page, 3 in the modal. */
  headingLevel: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const seasons = [...new Set(episodes.map((e) => e.season))].sort((a, b) => a - b);
  const [season, setSeason] = useState(seasons[0]);
  const shown = episodes.filter((e) => e.season === season).sort((a, b) => a.episode - b.episode);

  return (
    <section aria-label="Episodes" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Heading className="text-xl font-semibold text-fg">Episodes</Heading>
        {seasons.length > 1 && (
          <select
            aria-label="Season"
            value={season}
            onChange={(e) => setSeason(Number(e.target.value))}
            className="rounded-md border border-line bg-elevated px-3 py-2 text-sm font-semibold text-fg"
          >
            {seasons.map((s) => (
              <option key={s} value={s}>
                {s === 0 ? "Specials" : `Season ${s}`}
              </option>
            ))}
          </select>
        )}
      </div>
      <ol className="divide-y divide-line border-y border-line">
        {shown.map((e) => (
          <li key={e.id}>
            <Link
              href={`/watch/${slug}?e=${encodeURIComponent(e.id)}`}
              className="group flex items-start gap-3 py-3 hover:bg-hover md:gap-4 md:px-2"
            >
              <span className="w-6 shrink-0 pt-0.5 text-center text-lg font-semibold text-muted">
                {e.episode}
              </span>
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold text-fg">{e.title}</span>
                  {e.runtimeMinutes && (
                    <span className="shrink-0 text-sm text-muted">{e.runtimeMinutes}m</span>
                  )}
                </span>
                {e.overview && (
                  <span className="line-clamp-2 text-sm text-muted">{e.overview}</span>
                )}
              </span>
              <span
                aria-hidden
                className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border-2 border-muted text-fg group-hover:border-accent group-hover:text-accent [&_svg]:size-3.5"
              >
                <PlayIcon />
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
