import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { InfiniteGrid } from "@/components/browse/InfiniteGrid";
import { getCardsByIds } from "@/lib/catalog";
import { isLandscapeRow } from "@/lib/card";
import { parseQuery } from "@/lib/search-query";
import { entityCount, entityTitleIds, getEntity, type SearchFilters } from "@/lib/smart-search";

export type EntitySegment = "person" | "company" | "service" | "channel";

type Params = { slug: string };
type Search = Record<string, string | string[] | undefined>;

/** Filters from the URL: ?type=movie|series&free=1 */
export function entityFilters(sp: Search): SearchFilters {
  const type = sp.type === "movie" || sp.type === "series" ? sp.type : undefined;
  return { kind: type, free: sp.free === "1" };
}

export async function entityMetadata(
  segment: EntitySegment,
  params: Promise<Params>,
): Promise<Metadata> {
  const e = await getEntity(segment, (await params).slug);
  return e ? { title: e.name, description: `${e.name} on OkeyoFlix: ${e.n} titles.` } : {};
}

/**
 * Entity page (BUILD_PLAN Phase 7): everything for a person, company/network, service, or
 * channel/league as a filtered grid (card rules, filter chips, infinite paging).
 */
export function EntityPage({
  segment,
  params,
  searchParams,
}: {
  segment: EntitySegment;
  params: Promise<Params>;
  searchParams: Promise<Search>;
}) {
  return (
    <div className="space-y-6 px-4 pt-20 pb-10 md:px-12 md:pt-24">
      <Suspense fallback={<div className="h-24 max-w-xl rounded-lg bg-elevated" />}>
        <EntityBody segment={segment} params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function EntityBody({
  segment,
  params,
  searchParams,
}: {
  segment: EntitySegment;
  params: Promise<Params>;
  searchParams: Promise<Search>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const e = await getEntity(segment, slug);
  if (!e) notFound();
  const f = entityFilters(sp);
  const p = parseQuery("");
  const [first, total] = await Promise.all([entityTitleIds(e.id, p, f), entityCount(e.id, p, f)]);
  const cards = await getCardsByIds(first.ids);
  const lastPos = first.pos.at(-1);
  const query = new URLSearchParams({
    seg: segment,
    slug,
    ...(f.kind ? { type: f.kind } : {}),
    ...(f.free ? { free: "1" } : {}),
  }).toString();
  const href = (o: { type?: string; free?: boolean }) => {
    const u = new URLSearchParams();
    const type = "type" in o ? o.type : f.kind;
    const free = "free" in o ? o.free : f.free;
    if (type) u.set("type", type);
    if (free) u.set("free", "1");
    const s = u.toString();
    return `/${segment}/${slug}${s ? `?${s}` : ""}`;
  };
  const chip = (label: string, active: boolean, to: string) => (
    <Link
      key={label}
      href={to}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={`inline-flex h-9 items-center rounded-full border px-3 text-sm font-semibold ${
        active ? "border-accent bg-accent text-on-accent" : "border-line text-fg hover:bg-hover"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <>
      <header className="flex items-center gap-4">
        <span
          className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-elevated text-2xl font-bold text-fg"
          // Inline: the avatar size must not depend on generated CSS.
          style={{ width: 80, height: 80, borderRadius: 9999 }}
        >
          {e.image ? (
            <Image
              src={e.image}
              alt=""
              width={80}
              height={80}
              priority
              className={
                e.kind === "person"
                  ? "size-full object-cover"
                  : "size-full bg-white object-contain p-1.5"
              }
            />
          ) : (
            <span aria-hidden>{e.name.slice(0, 1)}</span>
          )}
        </span>
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-bold text-fg md:text-4xl">{e.name}</h1>
          <p className="text-sm text-muted">
            {e.sub} · {e.n.toLocaleString()} {e.n === 1 ? "title" : "titles"} on OkeyoFlix
          </p>
          {e.note && <p className="text-sm text-muted">{e.note}</p>}
        </div>
      </header>
      <nav aria-label="Filters" className="flex flex-wrap gap-2">
        {chip("All", !f.kind, href({ type: undefined }))}
        {chip("Movies", f.kind === "movie", href({ type: "movie" }))}
        {chip("Series", f.kind === "series", href({ type: "series" }))}
        {chip("Free to watch", !!f.free, href({ free: !f.free }))}
      </nav>
      <InfiniteGrid
        key={query}
        initial={cards}
        total={total}
        next={
          first.ids.length === 48 && lastPos !== undefined ? { popularity: lastPos, id: "" } : null
        }
        query={query}
        endpoint="/api/entity"
        wide={isLandscapeRow(cards)}
      />
    </>
  );
}
