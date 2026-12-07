// Cache refresh after a catalog update (BUILD_PLAN Phase 10). Called by the GitHub Actions
// jobs (scripts/ci/revalidate.ts) after a swap or delta sync. Exempt from the passcode gate;
// protected by its own secret header instead:
//   POST /api/revalidate   x-revalidate-secret: <REVALIDATE_SECRET>
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/gate";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.REVALIDATE_SECRET ?? "";
  const given = request.headers.get("x-revalidate-secret") ?? "";
  if (!secret || !given || !safeEqual(given, secret))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Stale-while-revalidate: visitors get the old page once while the new one renders.
  revalidateTag("catalog", "max");
  revalidatePath("/", "layout");
  return NextResponse.json({ revalidated: true });
}
