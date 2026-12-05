import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchClient } from "@/components/search/SearchClient";
import { browseCards, genresFor, metaList } from "@/lib/catalog";
import { readPrefs } from "@/lib/feed";

export const metadata: Metadata = { title: "Search" };

/** Search (BUILD_PLAN Phase 7): live FTS5 results over the full catalog, with filters. */
export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <div className="px-4 pt-20 pb-10 md:px-12 md:pt-24">
      <Suspense fallback={<div className="h-12 max-w-2xl rounded-md bg-elevated" />}>
        <SearchBody searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SearchBody({ searchParams }: Pick<PageProps<"/search">, "searchParams">) {
  const sp = await searchParams;
  const prefs = await readPrefs();
  const q = typeof sp.q === "string" ? sp.q : "";
  // Empty state: popular titles (respecting "Free only").
  const popular = (await browseCards({ pageSize: 18, playable: prefs.freeOnly ? true : undefined }))
    .items;
  return (
    <SearchClient
      initialQuery={q}
      freeOnly={prefs.freeOnly}
      popular={popular}
      genres={await genresFor()}
      providers={(await metaList("providers")).slice(0, 20)}
      languages={await metaList("languages")}
    />
  );
}
