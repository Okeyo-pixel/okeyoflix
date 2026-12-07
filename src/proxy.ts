// Access gate (BUILD_PLAN Phase 10). Every page and API needs the passcode cookie, except:
// static assets, robots.txt (so crawlers read "disallow"), the unlock page and its API, and
// /api/revalidate (protected by its own secret header). Every response also says noindex.
import { NextResponse, type NextRequest } from "next/server";
import { GATE_COOKIE, gateMode, gateToken, safeEqual } from "@/lib/gate";

const OPEN = new Set(["/unlock", "/api/unlock", "/api/revalidate", "/robots.txt"]);

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const mode = gateMode();
  if (mode === "off" || OPEN.has(pathname)) return noindex(NextResponse.next());

  if (mode === "on") {
    const cookie = request.cookies.get(GATE_COOKIE)?.value ?? "";
    if (cookie && safeEqual(cookie, await gateToken())) return noindex(NextResponse.next());
  }
  if (pathname.startsWith("/api/"))
    return noindex(NextResponse.json({ error: "locked" }, { status: 401 }));
  const url = request.nextUrl.clone();
  url.pathname = "/unlock";
  url.search = "";
  if (pathname !== "/") url.searchParams.set("next", `${pathname}${search}`);
  return noindex(NextResponse.redirect(url));
}

function noindex(res: NextResponse): NextResponse {
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export const config = {
  // Everything except Next's static files, image optimizer and files with an extension
  // (icons, fonts, images in public/). robots.txt is listed for the noindex header; the sitemap
  // lists every title, so it stays behind the gate.
  matcher: [
    "/((?!_next/static|_next/image|.*\\.[a-zA-Z0-9]{2,5}$).*)",
    "/robots.txt",
    "/sitemap.xml",
  ],
};
