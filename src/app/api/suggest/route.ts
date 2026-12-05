import { NextResponse, type NextRequest } from "next/server";
import { isProfileId } from "@/config/profile-meta";
import { suggestFor, type Signals } from "@/lib/suggest";

const ids = (v: unknown): string[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 300)
        .slice(0, 200)
    : [];

/**
 * Top Picks and Because You Watched (BUILD_PLAN Phase 8). History lives in the browser
 * (localStorage, per profile), so the client sends the ids; nothing is stored here.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const profile = body?.profile;
  if (!body || typeof profile !== "string" || !isProfileId(profile)) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const s: Signals = {
    watched: ids(body.watched),
    myList: ids(body.myList),
    liked: ids(body.liked),
    disliked: ids(body.disliked),
    hidden: ids(body.hidden),
  };
  return NextResponse.json(await suggestFor(profile, s), {
    headers: { "Cache-Control": "no-store" },
  });
}
