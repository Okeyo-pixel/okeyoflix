import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RowList } from "@/components/rows/RowList";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { SPORTS } from "@/config/sports";
import { buildFeed, readPrefs } from "@/lib/feed";
import { renderableRows } from "@/lib/home";
import { liveInKenya } from "@/lib/title";
import type { Sport } from "@/lib/types";

export const metadata: Metadata = { title: "Sports" };

/**
 * Sports (BUILD_PLAN Phase 6c): football, basketball, combat and rugby only, from the leagues'
 * and promotions' own YouTube channels. Highlights, replays and documentaries play free here;
 * live matches mostly don't, so a "Watch live in Kenya" panel lists the official broadcasters
 * (only entries Maurice has verified).
 */
export default function SportsPage({ searchParams }: PageProps<"/sports">) {
  return (
    <div className="space-y-6 pt-20 pb-8 md:pt-24">
      <Suspense
        fallback={
          <div className="space-y-8">
            <RowSkeleton />
            <RowSkeleton />
          </div>
        }
      >
        <SportsBody searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SportsBody({ searchParams }: Pick<PageProps<"/sports">, "searchParams">) {
  const { sport: param } = await searchParams;
  const spec = SPORTS.find((s) => s.id === param) ?? SPORTS[0];
  const scope = `sports:${spec.id}`;
  const prefs = await readPrefs();
  const rows = await renderableRows(scope);
  const feed = await buildFeed(scope, rows, { freeOnly: false, hidden: prefs.hidden });
  const live = liveInKenya(spec.id);

  return (
    <>
      <header className="space-y-4 px-4 md:px-12">
        <h1 className="text-3xl font-bold text-fg md:text-4xl">Sports</h1>
        <nav aria-label="Sport" className="flex flex-wrap gap-2">
          {SPORTS.map((s) => (
            <SportChip key={s.id} id={s.id} label={s.label} active={s.id === spec.id} />
          ))}
        </nav>
      </header>
      {feed.length > 0 ? (
        <RowList scope={scope} feed={feed} />
      ) : (
        <p className="px-4 text-muted md:px-12">
          No {spec.label.toLowerCase()} videos yet. They appear after the next sports refresh.
        </p>
      )}
      <section
        aria-label="Watch live in Kenya"
        className="mx-4 space-y-3 rounded-lg border border-line bg-elevated p-4 md:mx-12 md:p-5"
      >
        <h2 className="text-lg font-semibold text-fg">
          Watch {spec.label.toLowerCase()} live in Kenya
        </h2>
        <p className="text-sm text-fg">
          Highlights, replays and documentaries play free here, but{" "}
          <strong>most live matches are not free</strong>: they&rsquo;re shown by paid broadcasters.
        </p>
        {live.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {live.map((l) => (
              <div key={l.league} className="space-y-1">
                <h3 className="font-semibold text-fg">{l.league}</h3>
                <ul className="space-y-0.5 text-sm text-muted">
                  {l.broadcasters.map((b) => (
                    <li key={b.name}>
                      <span className="text-fg">{b.name}</span> · {b.platform}
                      {b.freeToAir ? " · free-to-air" : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">
            The list of Kenyan broadcasters per league is being checked and will appear here soon.
          </p>
        )}
      </section>
    </>
  );
}

function SportChip({ id, label, active }: { id: Sport; label: string; active: boolean }) {
  return (
    <Link
      href={`/sports?sport=${id}`}
      aria-current={active ? "page" : undefined}
      className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors ${
        active
          ? "border-accent bg-accent text-on-accent"
          : "border-line text-fg hover:border-fg/60 hover:bg-hover"
      }`}
    >
      {label}
    </Link>
  );
}
