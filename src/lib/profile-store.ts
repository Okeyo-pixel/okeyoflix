"use client";

import { useSyncExternalStore } from "react";
import { isProfileId, PROFILE_COOKIE } from "@/config/profile-meta";
import type { ProfileId } from "./types";

/**
 * Active profile, persisted in localStorage (source of truth) and shared across tabs.
 * It is mirrored into a cookie so server components can render that profile's home.
 * `undefined` = not known yet (server render / before hydration), `null` = none chosen.
 */
const KEY = "okeyoflix:profile";
const listeners = new Set<() => void>();
/** Fallback when localStorage is unavailable (private mode): lasts for this page view. */
let memory: ProfileId | null = null;

function read(): ProfileId | null {
  try {
    const v = window.localStorage.getItem(KEY);
    return isProfileId(v) ? v : null;
  } catch {
    return memory; // storage blocked (private mode etc.)
  }
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function syncProfileCookie(id: ProfileId | null): void {
  document.cookie = id
    ? `${PROFILE_COOKIE}=${id}; Path=/; Max-Age=31536000; SameSite=Lax`
    : `${PROFILE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function cookieProfile(): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${PROFILE_COOKIE}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export function setActiveProfile(id: ProfileId | null): void {
  memory = id;
  syncProfileCookie(id);
  try {
    if (id) window.localStorage.setItem(KEY, id);
    else window.localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: memory keeps the choice for this page view */
  }
  listeners.forEach((l) => l());
}

export function useActiveProfile(): ProfileId | null | undefined {
  return useSyncExternalStore(subscribe, read, () => undefined);
}
