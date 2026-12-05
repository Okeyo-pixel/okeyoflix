"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * One video at a time (BUILD_PLAN standing rule "media rule"): a single global controller for
 * ALL playback (hero trailer, title trailers, later the player and live TV).
 *
 * - On-demand videos (a title's trailer, the player) `claim()` before playing: every other
 *   registered video is stopped first, and the background hero trailer pauses.
 * - The hero trailer is "ambient": it plays only while nothing is claimed, no title modal is
 *   open, the tab is visible and it is in view (`useAmbientAllowed`).
 * - Tab hidden (`visibilitychange`): everything pauses.
 *
 * Next.js keeps a route you navigated away from (and a closed modal) mounted but HIDDEN
 * (React <Activity>), running effect cleanups. Video components therefore stop and unmount
 * their iframe in an effect cleanup (`useStopWhenHidden`), so no audio survives a hidden route.
 */

interface Entry {
  /** Stop and unmount (another video claimed playback, or the route was hidden). */
  stop: () => void;
  /** Pause in place (tab hidden). */
  pause: () => void;
}

interface State {
  /** Id of the on-demand video currently playing, if any. */
  current: string | null;
  /** Title modals open (a modal pauses the hero). */
  modals: number;
  tabHidden: boolean;
}

const players = new Map<string, Entry>();
let state: State = { current: null, modals: 0, tabHidden: false };
const listeners = new Set<() => void>();

function set(next: Partial<State>): void {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

const SERVER_STATE: State = { current: null, modals: 0, tabHidden: false };

if (typeof document !== "undefined") {
  state.tabHidden = document.hidden;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) for (const p of players.values()) p.pause();
    set({ tabHidden: document.hidden });
  });
}

/** Register a video; returns the unregister function. */
export function registerMedia(id: string, entry: Entry): () => void {
  players.set(id, entry);
  return () => {
    if (players.get(id) === entry) players.delete(id);
    releaseMedia(id);
  };
}

/** Call before an on-demand video starts: stops every other video first. */
export function claimMedia(id: string): void {
  for (const [other, p] of players) if (other !== id) p.stop();
  set({ current: id });
}

/** The video stopped (closed, ended, unmounted). */
export function releaseMedia(id: string): void {
  if (state.current === id) set({ current: null });
}

/** A title modal opened (+1) or closed (-1). */
export function modalChanged(delta: 1 | -1): void {
  set({ modals: Math.max(0, state.modals + delta) });
}

/** True when an ambient (background) video may play: nothing else on screen wants sound. */
export function useAmbientAllowed(): boolean {
  const s = useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER_STATE,
  );
  return s.current === null && s.modals === 0 && !s.tabHidden;
}

/**
 * Runs `stop` when the component is hidden or unmounted (route change, closed modal kept
 * in Next's <Activity>, profile switch), so the iframe never outlives its visibility.
 */
export function useStopWhenHidden(stop: () => void): void {
  useEffect(() => () => stop(), [stop]);
}

/** Silence an iframe immediately (before React unmounts it) so no audio lingers. */
export function blankFrame(frame: HTMLIFrameElement | null): void {
  if (frame && frame.src !== "about:blank") frame.src = "about:blank";
}

/** YouTube IFrame API command (the embed needs enablejsapi=1). */
export function ytCommand(
  frame: HTMLIFrameElement | null,
  func: "playVideo" | "pauseVideo" | "mute" | "unMute",
): void {
  frame?.contentWindow?.postMessage(
    JSON.stringify({ event: "command", func, args: [] }),
    "https://www.youtube-nocookie.com",
  );
}
