import type { ProfileId } from "../lib/types.ts";

/** Display data only (safe for client bundles). Rows live in profiles.ts. */
export interface ProfileMeta {
  id: ProfileId;
  displayName: string;
  avatar: string;
  /** Avatar tile tint. Palette-friendly; red is reserved for errors/LIVE (docs/ui-spec.md). */
  accent: string;
}

export const PROFILE_META: Record<ProfileId, ProfileMeta> = {
  maurice: { id: "maurice", displayName: "Maurice", avatar: "🎬", accent: "#B9FF66" },
  rgee: { id: "rgee", displayName: "RGee", avatar: "🍿", accent: "#C9A7FF" },
  explore: { id: "explore", displayName: "Explore", avatar: "🧭", accent: "#66D9FF" },
};

export const PROFILE_ORDER: ProfileId[] = ["maurice", "rgee", "explore"];

export function isProfileId(v: unknown): v is ProfileId {
  return typeof v === "string" && v in PROFILE_META;
}

/** Cookie mirroring the active profile (localStorage stays the source of truth on the client). */
export const PROFILE_COOKIE = "okeyoflix-profile";

/** "Free only" toggle for the active profile ("1" = on), mirrored from localStorage. */
export const FREE_ONLY_COOKIE = "okeyoflix-free-only";
/** Last few hero title ids shown to the active profile (so the hero doesn't repeat). */
export const RECENT_HEROES_COOKIE = "okeyoflix-recent-heroes";
/** The active profile's "Not for me" ids (newest first, "|"-separated): never picked again. */
export const HIDDEN_COOKIE = "okeyoflix-hidden";
/**
 * The hero currently on screen ("<scope>~<title id>"). A server re-render of the same page
 * (router.refresh, back navigation) keeps it, so the hero is picked once per page load.
 */
export const HERO_PIN_COOKIE = "okeyoflix-hero";
