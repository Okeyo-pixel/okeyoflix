import { NextResponse, type NextRequest } from "next/server";
import { PAGES, type PageId } from "@/config/pages";
import { FREE_ONLY_COOKIE, isProfileId } from "@/config/profile-meta";
import { extraRowCount, getExtraRows, getRowPool } from "@/lib/catalog";
import { samplePool } from "@/lib/feed";

/** Rows per batch (NEXT_STEPS §8.1: "batches of about 5"). */
const BATCH = 5;
/** Ids sampled per row; the client drops ones already on the page and keeps up to 40. */
const CANDIDATES = 80;

/**
 * Next batch of endless-feed rows for a profile or page: `batch` counts from 0, `start` is a
 * random offset chosen per page load, so every load walks the (pre-interleaved) row list from
 * a different place and samples fresh titles (fresh on refresh, §5.3). Primary-key reads only.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const scope = sp.get("scope") ?? "";
  const valid = isProfileId(scope) || (scope.startsWith("page:") && scope.slice(5) in PAGES);
  const batch = Number(sp.get("batch"));
  const start = Number(sp.get("start"));
  if (!valid || !Number.isInteger(batch) || batch < 0 || !Number.isInteger(start) || start < 0) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const page = scope.startsWith("page:") ? PAGES[scope.slice(5) as PageId] : null;
  const freeOnly = !!page?.playable || req.cookies.get(FREE_ONLY_COOKIE)?.value === "1";

  const count = await extraRowCount(scope);
  const from = batch * BATCH;
  if (count === 0 || from >= count) return NextResponse.json({ rows: [], done: true });
  const n = Math.min(BATCH, count - from);
  // Window [start + from, + n) on the row list, wrapping at the end (at most two range reads).
  const a = (start + from) % count;
  const infos = [
    ...(await getExtraRows(scope, a, n)),
    ...(await getExtraRows(scope, 0, Math.max(0, a + n - count))),
  ];

  const rows = await Promise.all(
    infos.map(async (info) => {
      const picked = samplePool(
        await getRowPool(scope, `x:${info.id}`, freeOnly),
        CANDIDATES,
        new Set(),
      );
      return {
        id: `x:${info.id}`,
        label: info.label,
        ids: picked.map((p) => p.id),
      };
    }),
  );
  return NextResponse.json(
    { rows, done: from + n >= count },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
