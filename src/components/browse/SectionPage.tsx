import { Hero } from "@/components/hero/Hero";
import { RowList } from "@/components/rows/RowList";
import { PAGES, type PageId } from "@/config/pages";
import { browseCards, genresFor } from "@/lib/catalog";
import { filterHref, hasFilters, parseFilters, toQuery, type SearchParams } from "@/lib/filters";
import { loadProviders, pickHero, renderableRows } from "@/lib/home";
import { CardGrid } from "./CardGrid";
import { FilterChips } from "./FilterChips";
import { GenreSelect } from "./GenreSelect";

/**
 * Series / Movies / Documentaries. Without filters: hero + rows (like Netflix). With a genre
 * or any filter chip: a paginated grid over the FULL catalog.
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
      <FilterChips path={path} filters={filters} kind={spec.kind} compact={compact} />
    </div>
  );

  if (hasFilters(filters)) {
    const result = browseCards(
      toQuery(filters, {
        kind: spec.kind ?? undefined,
        documentary: spec.documentary,
      }),
    );
    return (
      <div className="space-y-6 pt-20 md:pt-28">
        {header(false)}
        <div className="px-4 md:px-12">
          <CardGrid result={result} pageHref={(p) => filterHref(path, filters, { page: p })} />
        </div>
      </div>
    );
  }

  const scope = `page:${pageId}`;
  const rows = renderableRows(scope);
  const hero = pickHero(scope, rows, loadProviders());
  return (
    <div className="pb-8">
      {/* Header sits over the top of the hero (like Netflix), in flow so it can't collide. */}
      {hero ? (
        <Hero title={hero} headingLevel={2} top={header(true)} />
      ) : (
        <div className="pt-20 pb-8 md:pt-28">{header(true)}</div>
      )}
      <div className={hero ? "-mt-16 md:-mt-[9vw]" : ""}>
        <RowList scope={scope} rows={rows} />
      </div>
    </div>
  );
}
