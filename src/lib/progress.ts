"use client";

import { notifyStored } from "./prefs-store";
import type { ProfileId } from "./types";

/**
 * Watch progress per profile (BUILD_PLAN Phase 6; Continue Watching reads it in Phase 8).
 * localStorage only. Key: title id, or `<title id>#<episode id>` for episodes.
 */
export interface Progress {
  /** Seconds watched. */
  t: number;
  /** Duration in seconds (0 if unknown). */
  d: number;
  /** Saved at (epoch ms). */
  at: number;
}

const storageKey = (profile: ProfileId): string => `okeyoflix:${profile}:progress`;
const MAX_ENTRIES = 200;

function readAll(profile: ProfileId): Record<string, Progress> {
  try {
    return JSON.parse(localStorage.getItem(storageKey(profile)) ?? "{}") as Record<
      string,
      Progress
    >;
  } catch {
    return {};
  }
}

export const progressKey = (titleId: string, episodeId?: string | null): string =>
  episodeId ? `${titleId}#${episodeId}` : titleId;

export function readProgress(profile: ProfileId, key: string): Progress | null {
  return readAll(profile)[key] ?? null;
}

export function saveProgress(profile: ProfileId, key: string, t: number, d: number): void {
  if (!Number.isFinite(t) || t < 5) return;
  const all = readAll(profile);
  // Finished (last ~2 min or 95%): drop it so it doesn't offer a resume at the credits.
  if (d > 0 && (t > d - 120 || t / d > 0.95)) delete all[key];
  else all[key] = { t: Math.floor(t), d: Math.floor(d), at: Date.now() };
  const entries = Object.entries(all)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(storageKey(profile), JSON.stringify(Object.fromEntries(entries)));
    notifyStored();
  } catch {
    /* storage full or blocked: progress is best-effort */
  }
}

/** "12:34" or "1:02:03". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
