import { NextResponse, type NextRequest } from "next/server";
import { autocomplete } from "@/lib/smart-search";

/** Nav search box suggestions (BUILD_PLAN Phase 7): top ~6 titles, people, companies, services. */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 60);
  const start = performance.now();
  const items = await autocomplete(q);
  return NextResponse.json(
    { items, ms: Math.round(performance.now() - start) },
    { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" } },
  );
}
