"use client";

import { useMemo } from "react";
import type { Progress } from "./progress";
import { useList, useStoredRaw } from "./prefs-store";
import type { ProfileId } from "./types";

export interface ContinueItem {
  id: string;
  /** 0–1 watched (0 when the duration is unknown). */
  frac: number;
  at: number;
}

/** Hidden from Continue Watching above this fraction (BUILD_PLAN Phase 8). */
const DONE = 0.95;

/**
 * Viewing history for a profile (localStorage): Continue Watching (most recent first, one
 * entry per title, finished ones hidden) and everything watched (in-site progress plus
 * "I've watched this"), most recent first.
 */
export function useHistory(profile: ProfileId | null | undefined): {
  continueWatching: ContinueItem[];
  watched: string[];
} {
  const raw = useStoredRaw(profile ? `okeyoflix:${profile}:progress` : null);
  const marked = useList(profile, "watched");
  return useMemo(() => {
    let all: Record<string, Progress> = {};
    try {
      all = JSON.parse(raw ?? "{}") as Record<string, Progress>;
    } catch {
      /* empty */
    }
    const byTitle = new Map<string, ContinueItem>();
    for (const [k, p] of Object.entries(all).sort((a, b) => b[1].at - a[1].at)) {
      const id = k.split("#")[0];
      if (byTitle.has(id)) continue;
      byTitle.set(id, { id, frac: p.d > 0 ? Math.min(1, p.t / p.d) : 0, at: p.at });
    }
    const recent = [...byTitle.values()];
    return {
      continueWatching: recent.filter((x) => x.frac <= DONE),
      watched: [...new Set([...recent.map((x) => x.id), ...marked])],
    };
  }, [raw, marked]);
}
