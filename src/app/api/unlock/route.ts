// Passcode check for the access gate (BUILD_PLAN Phase 10). A plain form POST, so it works
// without JavaScript. Wrong passcodes wait a second before the answer (slows guessing).
import { NextResponse, type NextRequest } from "next/server";
import { GATE_COOKIE, GATE_MAX_AGE, gateMode, gateToken, safeEqual, safeNext } from "@/lib/gate";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const form = await request.formData().catch(() => null);
  const passcode = String(form?.get("passcode") ?? "");
  const next = safeNext(String(form?.get("next") ?? "/"));
  const back = (error: string): NextResponse => {
    const url = new URL("/unlock", request.url);
    url.searchParams.set("error", error);
    if (next !== "/") url.searchParams.set("next", next);
    return NextResponse.redirect(url, 303);
  };

  if (gateMode() === "misconfigured") return back("setup");
  if (gateMode() === "off") return NextResponse.redirect(new URL(next, request.url), 303);
  const expected = process.env.SITE_PASSCODE ?? "";
  if (!passcode || !safeEqual(passcode, expected)) {
    await new Promise((r) => setTimeout(r, 1000));
    return back("wrong");
  }
  const res = NextResponse.redirect(new URL(next, request.url), 303);
  res.cookies.set(GATE_COOKIE, await gateToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: GATE_MAX_AGE,
  });
  return res;
}
