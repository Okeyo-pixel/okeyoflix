import { NextResponse, type NextRequest } from "next/server";
import { getCardsByIds } from "@/lib/catalog";

/** Cards for a list of title ids (lazy rows; ids are chosen per request by buildFeed). */
export async function GET(req: NextRequest) {
  const ids = req.nextUrl.searchParams
    .getAll("id")
    .filter((id) => id.length > 0 && id.length <= 300)
    .slice(0, 60);
  return NextResponse.json(
    { cards: await getCardsByIds(ids) },
    // Same ids = same cards until the catalog is re-exported.
    { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=86400" } },
  );
}
