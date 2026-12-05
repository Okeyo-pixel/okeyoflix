import { NextResponse, type NextRequest } from "next/server";
import { searchCards, type SearchQuery } from "@/lib/catalog";
import type { Decade, LengthBucket, TitleKind } from "@/lib/types";

/**
 * Title search (BUILD_PLAN Phase 7): FTS5 over the full catalog, with filters. The client
 * debounces; responses are cached briefly (the catalog only changes on export).
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const str = (k: string) => sp.get(k)?.trim() || undefined;
  const q: SearchQuery = {
    q: (sp.get("q") ?? "").slice(0, 100),
    kind: str("kind") as TitleKind | undefined,
    genre: str("genre"),
    topic: str("topic"),
    decade: str("decade") as Decade | undefined,
    lengthBucket: str("length") as LengthBucket | undefined,
    language: str("lang"),
    hd: sp.get("hd") === "1",
    free: sp.get("free") === "1",
    provider: str("provider"),
  };
  const result = await searchCards(q);
  return NextResponse.json(result, {
    headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" },
  });
}
