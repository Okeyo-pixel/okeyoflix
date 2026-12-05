import { NextResponse, type NextRequest } from "next/server";
import { getCardsByIds } from "@/lib/catalog";
import { parseQuery } from "@/lib/search-query";
import { entityTitleIds, getEntity } from "@/lib/smart-search";

/**
 * Next page of an entity grid (person / company / service / channel), for infinite scroll.
 * `after` = "<pos>~" (position in the entity's precomputed order): every page is a PK range.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const e = await getEntity(sp.get("seg") ?? "", sp.get("slug") ?? "");
  const after = Number((sp.get("after") ?? "").split("~")[0]);
  if (!e || !Number.isFinite(after))
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  const type = sp.get("type");
  const r = await entityTitleIds(
    e.id,
    parseQuery(""),
    {
      kind: type === "movie" || type === "series" ? type : undefined,
      free: sp.get("free") === "1",
    },
    { after },
  );
  const last = r.pos.at(-1);
  return NextResponse.json(
    {
      cards: await getCardsByIds(r.ids),
      next: r.ids.length === 48 && last !== undefined ? { popularity: last, id: "" } : null,
    },
    { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=86400" } },
  );
}
