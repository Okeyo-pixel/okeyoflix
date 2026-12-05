import { NextResponse, type NextRequest } from "next/server";
import { PAGES, type PageId } from "@/config/pages";
import { browseCards } from "@/lib/catalog";
import { parseFilters, toQuery } from "@/lib/filters";

/**
 * Next page of a section's filtered grid, for infinite scroll. `after` is the keyset cursor
 * ("<popularity>~<id>") returned by the previous page, so deep pages stay as cheap as the first.
 */
export async function GET(req: NextRequest) {
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const pageId = sp.section as PageId;
  const spec = PAGES[pageId];
  if (!spec) return NextResponse.json({ error: "unknown section" }, { status: 400 });

  const filters = parseFilters(sp);
  const sep = (sp.after ?? "").indexOf("~");
  const popularity = Number(sp.after?.slice(0, sep));
  if (sep < 1 || !Number.isFinite(popularity)) {
    return NextResponse.json({ error: "bad cursor" }, { status: 400 });
  }
  const result = await browseCards({
    ...toQuery(filters, {
      kind: spec.kind ?? undefined,
      documentary: spec.documentary,
      playable: spec.playable || filters.free || sp.freeOnly === "1" ? true : undefined,
    }),
    after: { popularity, id: (sp.after ?? "").slice(sep + 1) },
  });
  return NextResponse.json(
    { cards: result.items, next: result.next },
    { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=86400" } },
  );
}
