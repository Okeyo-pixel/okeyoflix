"use client";

import { useSyncExternalStore } from "react";
import { readListNow, setList } from "./prefs-store";
import { restoreProgress, takeProgress } from "./progress";
import type { ProfileId } from "./types";

/**
 * Removals with Undo (BUILD_PLAN Phase 8, reported 5 Dec): My List and viewing history, one
 * title or "Clear all", per profile. Every removal shows a 5-second "Undo" toast
 * (<UndoToast/> in the root layout). Removed titles stop counting as signals for Top Picks,
 * since suggest.ts reads the same lists and progress.
 */

export interface UndoState {
  /** Changes on every new toast (resets the timer). */
  seq: number;
  message: string;
  undo: () => void;
}

let current: UndoState | null = null;
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function showUndo(message: string, undo: () => void): void {
  current = { seq: ++seq, message, undo };
  emit();
}

export function dismissUndo(): void {
  current = null;
  emit();
}

export function useUndo(): UndoState | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => null,
  );
}

// ------------------------------------------------------------------ My List

export function removeFromMyList(profile: ProfileId, id: string, title?: string): void {
  const before = readListNow(profile, "my-list");
  if (!before.includes(id)) return;
  setList(
    profile,
    "my-list",
    before.filter((x) => x !== id),
  );
  showUndo(title ? `Removed “${title}” from My List` : "Removed from My List", () =>
    // Back in its old place, keeping anything added since.
    setList(profile, "my-list", mergeBack(before, readListNow(profile, "my-list"))),
  );
}

export function clearMyList(profile: ProfileId): void {
  const before = readListNow(profile, "my-list");
  if (before.length === 0) return;
  setList(profile, "my-list", []);
  showUndo(`Cleared My List (${before.length})`, () =>
    setList(profile, "my-list", mergeBack(before, readListNow(profile, "my-list"))),
  );
}

// ------------------------------------------------------------------ history

/** Clear a title's progress (Continue Watching) and its "I've watched this" mark. */
export function removeFromHistory(profile: ProfileId, id: string, title?: string): void {
  const progress = takeProgress(profile, [id]);
  const marked = readListNow(profile, "watched");
  if (marked.includes(id)) {
    setList(
      profile,
      "watched",
      marked.filter((x) => x !== id),
    );
  }
  showUndo(title ? `Removed “${title}” from history` : "Removed from history", () => {
    restoreProgress(profile, progress);
    if (marked.includes(id)) {
      setList(profile, "watched", mergeBack(marked, readListNow(profile, "watched")));
    }
  });
}

export function clearHistory(profile: ProfileId): void {
  const progress = takeProgress(profile, null);
  const marked = readListNow(profile, "watched");
  setList(profile, "watched", []);
  showUndo("Cleared viewing history", () => {
    restoreProgress(profile, progress);
    setList(profile, "watched", mergeBack(marked, readListNow(profile, "watched")));
  });
}

/** The old list restored in order, plus ids added after the removal (first). */
function mergeBack(old: string[], now: string[]): string[] {
  const added = now.filter((x) => !old.includes(x));
  return [...added, ...old];
}
