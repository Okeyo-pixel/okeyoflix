import { Hero } from "@/components/hero/Hero";
import { RowList } from "@/components/rows/RowList";
import { PAGES, type PageId } from "@/config/pages";
import { browseCards, genresFor } from "@/lib/catalog";
import { filterHref, hasFilters, parseFilters, toQuery, type SearchParams } from "@/lib/filters";
import { buildFeed, pickHero, readPrefs } from "@/lib/feed";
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
  const filters = parseFilters(await searchParams);
  const prefs = await readPrefs();
  // The Free page is always free-only; elsewhere the profile's "Free only" toggle decides.
  const freeOnly = spec.playable === true || prefs.freeOnly;
  const genres = genresFor(spec.kind ?? undefined, spec.documentary).filter(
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
  const infiniteGrid = () => {
    const first = browseCards({ ...query, page: 1 });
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

  if (hasFilters(filters)) {
    return (
      <div className="space-y-6 pt-20 md:pt-28">
        {header(false)}
        <div className="px-4 md:px-12">
          {infinite ? (
            infiniteGrid()
          ) : (
            <CardGrid
              result={browseCards(query)}
              pageHref={(p) => filterHref(path, filters, { page: p })}
            />
          )}
        </div>
      </div>
    );
  }

  const scope = `page:${pageId}`;
  const rows = renderableRows(scope);
  const hero = pickHero(scope, {
    freeOnly,
    recent: prefs.recentHeroes,
    hidden: prefs.hidden,
  });
  const feed = buildFeed(scope, rows, { freeOnly, hidden: prefs.hidden });
  return (
    <div className="pb-8">
      {/* Header sits over the top of the hero (like Netflix), in flow so it can't collide. */}
      {hero ? (
        <Hero title={hero} headingLevel={2} top={header(true)} />
      ) : (
        <div className="pt-20 pb-8 md:pt-28">{header(true)}</div>
      )}
      <div className={hero ? "-mt-16 md:-mt-[9vw]" : ""}>
        <RowList scope={scope} feed={feed} />
      </div>
      {infinite && (
        <section aria-labelledby="all-free" className="space-y-4 px-4 pt-10 md:px-12">
          <h2 id="all-free" className="text-lg font-semibold text-fg md:text-xl">
            Everything free to watch
          </h2>
          {infiniteGrid()}
        </section>
      )}
    </div>
  );
}
