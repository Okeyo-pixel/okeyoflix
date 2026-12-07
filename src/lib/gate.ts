// Access gate (BUILD_PLAN Phase 10): one passcode for the whole site, so only Maurice and RGee
// can use it. The cookie holds an HMAC of the passcode, never the passcode itself, so changing
// SITE_PASSCODE signs everyone out. Web Crypto only: shared by src/proxy.ts and /api/unlock.

export const GATE_COOKIE = "okf_gate";
/** A year, as the plan asks. */
export const GATE_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * "off": no passcode configured locally, so there is no gate (development).
 * "misconfigured": deployed on Vercel without SITE_PASSCODE. Fail closed: nothing is served.
 */
export function gateMode(): "on" | "off" | "misconfigured" {
  if (process.env.SITE_PASSCODE) return "on";
  return process.env.VERCEL ? "misconfigured" : "off";
}

/** Cookie value for the configured passcode (hex HMAC-SHA256). */
export async function gateToken(passcode = process.env.SITE_PASSCODE ?? ""): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(passcode),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("okeyoflix-gate-v1"));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison (both sides are short hex or user input). */
export function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** Only same-site relative paths are allowed as the post-unlock destination. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}
