import { NextResponse, type NextRequest } from "next/server";
import { getRow, getRowCards } from "@/lib/catalog";

/** Cards for one pre-resolved row, used by rows that load as they scroll into view. */
export async function GET(req: NextRequest) {
  const scope = req.nextUrl.searchParams.get("scope") ?? "";
  const rowId = req.nextUrl.searchParams.get("row") ?? "";
  const limit = Math.min(Number(req.nextUrl.searchParams.get("limit") ?? 40) || 40, 60);
  const info = await getRow(scope, rowId);
  if (!info) return NextResponse.json({ error: "row not found" }, { status: 404 });
  return NextResponse.json(
    { row: info, cards: await getRowCards(scope, rowId, 0, limit) },
    // Rows only change when the catalog is re-exported.
    { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=86400" } },
  );
}
