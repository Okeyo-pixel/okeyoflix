import { Hero } from "@/components/hero/Hero";
import Link from "next/link";
import { EndlessRows } from "@/components/rows/EndlessRows";
import { RowList } from "@/components/rows/RowList";
import { PAGES, type PageId } from "@/config/pages";
import { browseCards, genresFor } from "@/lib/catalog";
import { filterHref, hasFilters, parseFilters, toQuery, type SearchParams } from "@/lib/filters";
import { buildFeed, dealHero, readPrefs } from "@/lib/feed";
import { renderableRows } from "@/lib/home";
import { CardGrid } from "./CardGrid";
import { FilterChips } from "./FilterChips";
import { InfiniteGrid } from "./InfiniteGrid";
import { GenreSelect } from "./GenreSelect";

/**
 * Free / Series / Movies / Documentaries. Without filters: hero + rows (like Netflix). With a
 * genre or any filter chip: a grid over the FULL catalog (numbered pages; the Free page uses
 * infinite scroll and also lists everything free below its rows).
 */
export async function SectionPage({
  pageId,
  searchParams,
}: {
  pageId: PageId;
  searchParams: Promise<SearchParams>;
}) {
  const spec = PAGES[pageId];
  const path = `/${pageId}`;
  const sp = await searchParams;
  const filters = parseFilters(sp);
  // Free page: "?all=1" opens the full free grid (the page itself is an endless row feed).
  const showAll = spec.playable === true && sp.all === "1";
  const prefs = await readPrefs();
  // The Free page is always free-only; elsewhere the profile's "Free only" toggle decides.
  const freeOnly = spec.playable === true || prefs.freeOnly;
  const genres = (await genresFor(spec.kind ?? undefined, spec.documentary)).filter(
    (g) => !(spec.documentary && g === "Documentary"),
  );
  const hrefFor: Record<string, string> = Object.fromEntries([
    ["", filterHref(path, filters, { genre: undefined })],
    ...genres.map((g) => [g, filterHref(path, filters, { genre: g })]),
  ]);

  const header = (compact: boolean) => (
    <div className="space-y-4 px-4 md:px-12">
      <div className="flex flex-wrap items-center gap-4 md:gap-6">
        <h1 className="text-3xl font-bold text-fg md:text-4xl">
          {spec.label}
          {filters.genre && <span className="text-muted"> · {filters.genre}</span>}
        </h1>
        <GenreSelect genres={genres} value={filters.genre} hrefFor={hrefFor} />
      </div>
      <FilterChips
        path={path}
        filters={filters}
        kind={spec.kind}
        compact={compact}
        freePage={spec.playable === true}
      />
    </div>
  );

  const query = toQuery(filters, {
    kind: spec.kind ?? undefined,
    documentary: spec.documentary,
    playable: freeOnly ? true : undefined,
  });
  const infinite = spec.playable === true;
  const infiniteGrid = async () => {
    const first = await browseCards({ ...query, page: 1 });
    const params = new URLSearchParams(filterHref(path, filters, {}).split("?")[1] ?? "");
    params.set("section", pageId);
    if (freeOnly) params.set("freeOnly", "1");
    return (
      <InfiniteGrid
        // Remount when filters change so the list starts over.
        key={params.toString()}
        initial={first.items}
        next={first.next}
        total={first.total}
        query={params.toString()}
      />
    );
  };

  if (hasFilters(filters) || showAll) {
    return (
      <div className="space-y-6 pt-20 md:pt-28">
        {header(false)}
        <div className="px-4 md:px-12">
          {infinite ? (
            await infiniteGrid()
          ) : (
            <CardGrid
              result={await browseCards(query)}
              pageHref={(p) => filterHref(path, filters, { page: p })}
            />
          )}
        </div>
      </div>
    );
  }

  const scope = `page:${pageId}`;
  const rows = await renderableRows(scope);
  const { hero, deck } = await dealHero(scope, {
    freeOnly,
    hidden: prefs.hidden,
    pinned: prefs.pinnedHero,
    decks: prefs.decks,
  });
  const feed = await buildFeed(scope, rows, { freeOnly, hidden: prefs.hidden });
  return (
    <div className="pb-8">
      {/* Header sits over the top of the hero (like Netflix), in flow so it can't collide. */}
      {hero ? (
        <Hero
          key={hero.id}
          title={hero}
          scope={scope}
          deck={deck}
          headingLevel={2}
          top={header(true)}
        />
      ) : (
        <div className="pt-20 pb-8 md:pt-28">{header(true)}</div>
      )}
      <div className={hero ? "-mt-16 md:-mt-[9vw]" : ""}>
        <RowList scope={scope} feed={feed} />
        {infinite && (
          <p className="px-4 pt-6 md:px-12">
            <Link
              href="/free?all=1"
              className="inline-flex rounded-md border border-line px-4 py-2 text-sm font-semibold text-fg hover:bg-hover"
            >
              Browse everything free (full grid with filters)
            </Link>
          </p>
        )}
        {/* Endless feed (NEXT_STEPS §8.1). */}
        <div className="mt-6 md:mt-8">
          <EndlessRows scope={scope} shown={feed.flatMap((r) => r.ids)} />
        </div>
      </div>
    </div>
  );
}
