import { NextResponse, type NextRequest } from "next/server";
import { smartSearch, type SearchFilters } from "@/lib/smart-search";
import type { Decade, LengthBucket, TitleKind } from "@/lib/types";

/**
 * Smarter search (BUILD_PLAN Phase 7): query understanding + titles, people, companies,
 * services, channels and leagues, grouped. The client debounces; responses are cached briefly
 * (the catalog only changes on export).
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const str = (k: string) => sp.get(k)?.trim() || undefined;
  const filters: SearchFilters = {
    kind: str("kind") as TitleKind | undefined,
    genre: str("genre"),
    topic: str("topic"),
    decade: str("decade") as Decade | undefined,
    lengthBucket: str("length") as LengthBucket | undefined,
    language: str("lang"),
    hd: sp.get("hd") === "1",
    free: sp.get("free") === "1",
    provider: str("provider"),
    profile: str("profile"),
  };
  const result = await smartSearch((sp.get("q") ?? "").slice(0, 100), filters);
  return NextResponse.json(result, {
    headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" },
  });
}
