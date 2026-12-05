"use client";

import { useSyncExternalStore } from "react";
import {
  FREE_ONLY_COOKIE,
  HERO_PIN_COOKIE,
  HIDDEN_COOKIE,
  RECENT_HEROES_COOKIE,
} from "@/config/profile-meta";
import type { ProfileId } from "./types";

/**
 * Per-profile preferences in localStorage (source of truth), shared across tabs:
 *   - free-only toggle (NEXT_STEPS 5.2), mirrored into a cookie so the server can filter
 *   - recent hero picks (5.3), mirrored into a cookie so the server avoids repeats
 *   - My List, thumbs-up / thumbs-down and "Not for me" (hidden) ids (NEXT_STEPS §7.4): stored
 *     now, read by the taste engine in Phase 8. Hidden ids are mirrored into a cookie so the
 *     server never picks them again for this profile.
 *   - "Always show sensitive content" (§6.2), off by default
 */
/** "watched": "I've watched this" (catalog-only titles, Phase 8). */
export type FeedbackList = "my-list" | "liked" | "disliked" | "hidden" | "watched";
type ListName = FeedbackList | "recent-heroes";

/** Newest hidden ids kept in the cookie (the full list stays in localStorage). */
const HIDDEN_COOKIE_MAX = 120;

const key = (profile: ProfileId, name: string) => `okeyoflix:${name}:${profile}`;
const listeners = new Set<() => void>();
const memory = new Map<string, string>();
const cache = new Map<string, { raw: string | null; value: string[] }>();

function getRaw(k: string): string | null {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return memory.get(k) ?? null; // storage blocked (private mode)
  }
}

function setRaw(k: string, v: string): void {
  memory.set(k, v);
  try {
    window.localStorage.setItem(k, v);
  } catch {
    /* memory keeps it for this page view */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith("okeyoflix:")) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** Stable array per stored value (useSyncExternalStore needs referential stability). */
function readList(k: string): string[] {
  const raw = getRaw(k);
  const hit = cache.get(k);
  if (hit && hit.raw === raw) return hit.value;
  let value: string[] = [];
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) value = parsed.filter((x): x is string => typeof x === "string");
  } catch {
    /* corrupt value: treat as empty */
  }
  cache.set(k, { raw, value });
  return value;
}

const EMPTY: string[] = [];

function setCookie(name: string, value: string | null): void {
  document.cookie = value
    ? `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=31536000; SameSite=Lax`
    : `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

// ------------------------------------------------------------------ free only

export function readFreeOnly(profile: ProfileId): boolean {
  return getRaw(key(profile, "free-only")) === "1";
}

export function useFreeOnly(profile: ProfileId | null | undefined): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (profile ? readFreeOnly(profile) : false),
    () => false,
  );
}

export function setFreeOnly(profile: ProfileId, on: boolean): void {
  setRaw(key(profile, "free-only"), on ? "1" : "0");
  syncPrefCookies(profile);
}

/** Mirror this profile's prefs into the cookies the server reads. Returns true if changed. */
export function syncPrefCookies(profile: ProfileId): boolean {
  const free = readFreeOnly(profile) ? "1" : null;
  const recent = readList(key(profile, "recent-heroes")).join(".") || null;
  const hidden = readList(key(profile, "hidden")).slice(0, HIDDEN_COOKIE_MAX).join("|") || null;
  const changed = readCookie(FREE_ONLY_COOKIE) !== free || readCookie(HIDDEN_COOKIE) !== hidden;
  setCookie(FREE_ONLY_COOKIE, free);
  setCookie(RECENT_HEROES_COOKIE, recent);
  setCookie(HIDDEN_COOKIE, hidden);
  return changed;
}

// ------------------------------------------------------------------ lists

export function useList(profile: ProfileId | null | undefined, name: ListName): string[] {
  return useSyncExternalStore(
    subscribe,
    () => (profile ? readList(key(profile, name)) : EMPTY),
    () => EMPTY,
  );
}

export function toggleInList(profile: ProfileId, name: FeedbackList, id: string): void {
  const list = readList(key(profile, name));
  const adding = !list.includes(id);
  setRaw(key(profile, name), JSON.stringify(adding ? [id, ...list] : list.filter((x) => x !== id)));
  // Thumbs up and thumbs down exclude each other.
  const other = name === "liked" ? "disliked" : name === "disliked" ? "liked" : null;
  if (adding && other) {
    const o = readList(key(profile, other));
    if (o.includes(id)) setRaw(key(profile, other), JSON.stringify(o.filter((x) => x !== id)));
  }
  if (name === "hidden") syncPrefCookies(profile);
}

/** Current ids of a list (outside React). */
export function readListNow(profile: ProfileId, name: FeedbackList): string[] {
  return readList(key(profile, name));
}

/** Replace a list (removals, Clear all, Undo). */
export function setList(profile: ProfileId, name: FeedbackList, ids: string[]): void {
  setRaw(key(profile, name), JSON.stringify(ids));
  if (name === "hidden") syncPrefCookies(profile);
}

// ------------------------------------------------------------------ sensitive content

export function useAlwaysSensitive(profile: ProfileId | null | undefined): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (profile ? getRaw(key(profile, "always-sensitive")) === "1" : false),
    () => false,
  );
}

export function setAlwaysSensitive(profile: ProfileId, on: boolean): void {
  setRaw(key(profile, "always-sensitive"), on ? "1" : "0");
}

/** Titles revealed in this browser session only (sessionStorage, cleared with the tab). */
const REVEALED = "okeyoflix:revealed";
const revealedMemory = new Set<string>();

function readRevealed(): string {
  try {
    return window.sessionStorage.getItem(REVEALED) ?? "";
  } catch {
    return [...revealedMemory].join("\n");
  }
}

export function useRevealed(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => readRevealed().split("\n").includes(id),
    () => false,
  );
}

export function reveal(id: string): void {
  revealedMemory.add(id);
  try {
    const all = new Set(readRevealed().split("\n").filter(Boolean));
    all.add(id);
    window.sessionStorage.setItem(REVEALED, [...all].join("\n"));
  } catch {
    /* memory keeps it */
  }
  listeners.forEach((l) => l());
}

/** Hero shuffle-deck state for a scope (numbers only: version, seeds, positions). */
export function storeDeck(name: string, value: string): void {
  setCookie(name, value);
}

/** Pin the hero on screen, so a server re-render of this page doesn't re-roll it. */
export function pinHero(scope: string, id: string): void {
  setCookie(HERO_PIN_COOKIE, `${scope}~${id}`);
}

/** Remember a hero pick (last 3) so the next loads show something else. */
export function recordHero(profile: ProfileId, id: string): void {
  const list = readList(key(profile, "recent-heroes"));
  if (list[0] === id) return;
  setRaw(
    key(profile, "recent-heroes"),
    JSON.stringify([id, ...list.filter((x) => x !== id)].slice(0, 3)),
  );
  syncPrefCookies(profile);
}

// ------------------------------------------------------------------ raw values, export/import

/** A stored string that re-renders on change (e.g. watch progress, written by src/lib/progress.ts). */
export function useStoredRaw(k: string | null): string | null {
  return useSyncExternalStore(
    subscribe,
    () => (k ? getRaw(k) : null),
    () => null,
  );
}

/** Tell subscribers that another module wrote localStorage directly (progress). */
export function notifyStored(): void {
  listeners.forEach((l) => l());
}

const EXPORT_LISTS: FeedbackList[] = ["my-list", "liked", "disliked", "hidden", "watched"];

/** Everything this profile has stored, as one JSON-able object (Phase 8 export). */
export function exportProfile(profile: ProfileId): Record<string, unknown> {
  const lists = Object.fromEntries(EXPORT_LISTS.map((n) => [n, readList(key(profile, n))]));
  let progress: unknown = {};
  try {
    progress = JSON.parse(getRaw(`okeyoflix:${profile}:progress`) ?? "{}");
  } catch {
    /* keep {} */
  }
  return {
    app: "okeyoflix",
    version: 1,
    profile,
    exportedAt: new Date().toISOString(),
    lists,
    progress,
  };
}

/**
 * Merge an export into this profile: lists are unioned (imported ids first), progress keeps
 * the newer entry per title. Returns how many ids/entries were added, or null if invalid.
 */
export function importProfile(profile: ProfileId, data: unknown): number | null {
  if (!data || typeof data !== "object") return null;
  const d = data as { app?: unknown; lists?: Record<string, unknown>; progress?: unknown };
  if (d.app !== "okeyoflix" || !d.lists || typeof d.lists !== "object") return null;
  let added = 0;
  for (const n of EXPORT_LISTS) {
    const incoming = Array.isArray(d.lists[n])
      ? (d.lists[n] as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 2000)
      : [];
    const cur = readList(key(profile, n));
    const merged = [...new Set([...incoming, ...cur])];
    added += merged.length - cur.length;
    if (merged.length !== cur.length) setRaw(key(profile, n), JSON.stringify(merged));
  }
  if (d.progress && typeof d.progress === "object") {
    const pk = `okeyoflix:${profile}:progress`;
    let cur: Record<string, { at?: number }> = {};
    try {
      cur = JSON.parse(getRaw(pk) ?? "{}") as typeof cur;
    } catch {
      /* start empty */
    }
    for (const [k, v] of Object.entries(d.progress as Record<string, unknown>)) {
      const e = v as { t?: unknown; d?: unknown; at?: unknown };
      if (typeof e?.t !== "number" || typeof e.d !== "number" || typeof e.at !== "number") continue;
      if (!cur[k] || (cur[k].at ?? 0) < e.at) {
        if (!cur[k]) added++;
        cur[k] = { t: e.t, d: e.d, at: e.at } as (typeof cur)[string];
      }
    }
    setRaw(pk, JSON.stringify(cur));
  }
  if (added > 0) syncPrefCookies(profile);
  return added;
}
