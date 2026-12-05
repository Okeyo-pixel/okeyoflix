"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ChevronLeftIcon, PlayIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { blankFrame, claimMedia, registerMedia, releaseMedia, ytCommand } from "@/lib/media";
import { useActiveProfile } from "@/lib/profile-store";
import { clock, progressKey, readProgress, saveProgress } from "@/lib/progress";
import type { PlaybackSource } from "@/lib/types";

export type PlayableSource = Exclude<PlaybackSource, { type: "external" }>;

const YT_ORIGIN = "https://www.youtube-nocookie.com";
const SAVE_EVERY_MS = 10_000;
/** Offer "Resume from…" only past this point. */
const RESUME_MIN_S = 30;
/** Controls hide after this long without input while playing (docs/ui-spec.md Player). */
const HIDE_MS = 3000;
/** Next-episode countdown at the end of an episode. */
const COUNTDOWN_S = 10;
/** Height of the top bar (h-16); the video sits below it, never under it. */
const TOP_BAR = "4rem";
/** 16:9 box that fits below the top bar: full width, or full height when the window is wide. */
const FIT_BOX = {
  width: `min(100vw, calc((100dvh - ${TOP_BAR}) * 16 / 9))`,
  aspectRatio: "16 / 9",
} as const;
const FILL = { width: "100%", height: "100%" } as const;
/**
 * A YouTube embed that never answers the IFrame API handshake within this time counts as failed
 * (blocked network, offline). Real errors arrive as onError codes long before.
 */
const YT_TIMEOUT_MS = 20_000;

/** Why a source failed: shown in the error state and logged per source in dev. */
type FailReason =
  | "yt-bad-id"
  | "yt-player"
  | "yt-removed"
  | "yt-embed-blocked"
  | "yt-timeout"
  | "file-404"
  | "file-403"
  | "file-http"
  | "file-format"
  | "file-network";

const REASON_TEXT: Record<FailReason, string> = {
  "yt-bad-id": "The YouTube video link is broken.",
  "yt-player": "YouTube's player ran into an error.",
  "yt-removed": "The video was removed from YouTube or made private.",
  "yt-embed-blocked":
    "The owner doesn't allow this video to play outside YouTube (this includes age-restricted videos and videos not available in Kenya).",
  "yt-timeout": "YouTube didn't respond. Check your connection, or whether YouTube is blocked.",
  "file-404": "The video file is no longer available at its source.",
  "file-403": "The source refused access to the video file.",
  "file-http": "The source returned an error for the video file.",
  "file-format": "This browser can't play the video file's format.",
  "file-network": "The video file couldn't be downloaded (network error).",
};

/** YouTube IFrame API onError codes. */
function ytReason(code: unknown): FailReason {
  if (code === 2) return "yt-bad-id";
  if (code === 100) return "yt-removed";
  if (code === 101 || code === 150 || code === 153) return "yt-embed-blocked";
  return "yt-player";
}

/** <video> error → reason; a HEAD request tells 404/403 apart from format problems. */
async function fileReason(url: string, code: number | undefined): Promise<FailReason> {
  try {
    const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(8000) });
    if (res.status === 404 || res.status === 410) return "file-404";
    if (res.status === 403 || res.status === 401) return "file-403";
    if (!res.ok) return "file-http";
  } catch {
    // Opaque/CORS-blocked HEAD: fall back to the media error code.
  }
  if (code === 2) return "file-network";
  return "file-format";
}

/**
 * Video player (BUILD_PLAN Phase 6, docs/ui-spec.md Player).
 *
 * - Full-screen black view; top bar (back arrow, title, episode, quality badge, next episode)
 *   and, for HTML5 sources, custom controls (lime scrubber, play/pause, ±10 s, mute, time,
 *   fullscreen). Controls and cursor hide after 3 s without input while playing.
 * - Archive / direct files play in <video>; YouTube in the official embed (its own controls)
 *   via the IFrame API, so progress can be tracked.
 * - Sources play in order; an error falls back to the next with "Playing backup source"; an
 *   error screen when all fail.
 * - Progress every ~10 s, on pause and on exit; "Resume from 12:34?" on return (per title or
 *   episode, per profile). Next-episode countdown at the end of an episode.
 * - Keys: space / K play-pause, ← / → 10 s, M mute, F fullscreen (HTML5 sources; F for all).
 * - Media rule (src/lib/media.ts): claims playback (stops every trailer); leaving the page or
 *   the route being hidden stops it fully (video emptied, iframe blanked).
 */
export function Player({
  titleId,
  slug,
  title,
  sources,
  sensitive,
  episode,
  next,
}: {
  titleId: string;
  slug: string;
  title: string;
  sources: PlayableSource[];
  sensitive: boolean;
  episode: { id: string; label: string } | null;
  next: { id: string; label: string } | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const profile = useActiveProfile();
  const mediaId = `player:${useId()}`;
  const key = progressKey(titleId, episode?.id);
  const back = `/title/${slug}`;
  const nextHref = next ? `/watch/${slug}?e=${encodeURIComponent(next.id)}` : null;

  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const [confirmed, setConfirmed] = useState(!sensitive);
  const [startAt, setStartAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [countdown, setCountdown] = useState<number | null>(null);
  /** One reason per failed source, in source order. */
  const [reasons, setReasons] = useState<FailReason[]>([]);

  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const position = useRef({ t: 0, d: 0 });
  const hideTimer = useRef(0);
  const pointer = useRef({ x: -1, y: -1 });

  // Saved progress, read on the client only (no hydration mismatch).
  const saved = useSyncExternalStore(
    noopSubscribe,
    () => (profile ? (readProgress(profile, key)?.t ?? 0) : 0),
    () => 0,
  );

  const source = sources[index] as PlayableSource | undefined;
  const failedAll = index >= sources.length;
  const html5 = source !== undefined && source.type !== "youtube";

  const save = useCallback(() => {
    if (profile) saveProgress(profile, key, position.current.t, position.current.d);
  }, [profile, key]);

  // Guard: one failure per source (an error and the watchdog can both fire).
  const failedIndex = useRef(-1);
  const fail = useCallback(
    (reason: FailReason) => {
      if (failedIndex.current === index) return;
      failedIndex.current = index;
      save();
      if (process.env.NODE_ENV !== "production") {
        console.info(`[player] source ${index + 1}/${sources.length} failed: ${reason}`);
      }
      setReasons((r) => [...r, reason]);
      setIndex((i) => i + 1);
    },
    [save, index, sources.length],
  );

  // ---------------------------------------------------------------- media controller
  const stop = useCallback(() => {
    save();
    const v = video.current;
    if (v) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
    blankFrame(frame.current);
    setStarted(false);
    setPlaying(false);
    releaseMedia(mediaId);
  }, [save, mediaId]);
  useEffect(() => {
    const off = registerMedia(mediaId, {
      stop,
      pause: () => {
        video.current?.pause();
        ytCommand(frame.current, "pauseVideo");
      },
    });
    return () => {
      off();
      stop();
    };
  }, [mediaId, stop]);

  // Left /watch while this page stays mounted (intercepted route, cached route): stop fully.
  const onWatch = pathname.startsWith("/watch/");
  const [wasOnWatch, setWasOnWatch] = useState(onWatch);
  if (wasOnWatch !== onWatch) {
    setWasOnWatch(onWatch);
    // Back on /watch later: show the Play / Resume prompt again, never a silent autoplay.
    if (!onWatch) {
      setStarted(false);
      setPlaying(false);
    }
  }
  useEffect(() => {
    if (onWatch) return;
    // The media elements unmount (render returns null); keep the position and free the slot.
    save();
    releaseMedia(mediaId);
  }, [onWatch, save, mediaId]);

  // No page scroll behind the player.
  useEffect(() => {
    if (!onWatch) return;
    const html = document.documentElement;
    const body = document.body;
    const prev = [html.style.overflow, body.style.overflow];
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      [html.style.overflow, body.style.overflow] = prev;
    };
  }, [onWatch]);

  const start = (from: number) => {
    claimMedia(mediaId);
    setStartAt(from);
    setStarted(true);
  };

  // ---------------------------------------------------------------- progress
  useEffect(() => {
    if (!started) return;
    const t = window.setInterval(save, SAVE_EVERY_MS);
    // Tab closed / reloaded: save too.
    window.addEventListener("pagehide", save);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("pagehide", save);
    };
  }, [started, save]);

  const ended = useCallback(() => {
    save();
    setPlaying(false);
    if (nextHref) setCountdown(COUNTDOWN_S);
  }, [save, nextHref]);

  // Next-episode countdown.
  useEffect(() => {
    if (countdown === null || !nextHref) return;
    if (countdown <= 0) {
      router.replace(nextHref);
      return;
    }
    const t = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [countdown, nextHref, router]);

  // YouTube: progress, state and errors via the IFrame API messages.
  useEffect(() => {
    if (!started || source?.type !== "youtube") return;
    // Handshake like the official IFrame API: keep saying "listening" until the player answers
    // (a single message on iframe load can arrive before the player script is ready).
    let answered = false;
    const hello = window.setInterval(() => {
      frame.current?.contentWindow?.postMessage(
        JSON.stringify({ event: "listening", id: mediaId }),
        YT_ORIGIN,
      );
    }, 250);
    // Watchdog, per source: only an embed that never answers at all counts as failed.
    const watchdog = window.setTimeout(() => {
      if (!answered) fail("yt-timeout");
    }, YT_TIMEOUT_MS);
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YT_ORIGIN || e.source !== frame.current?.contentWindow) return;
      if (!answered) {
        answered = true;
        window.clearInterval(hello);
        window.clearTimeout(watchdog);
      }
      let msg: { event?: string; info?: unknown };
      try {
        msg = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (msg.event === "onError") fail(ytReason(msg.info));
      if (msg.event === "infoDelivery" && msg.info && typeof msg.info === "object") {
        const info = msg.info as { currentTime?: number; duration?: number; playerState?: number };
        if (typeof info.currentTime === "number") position.current.t = info.currentTime;
        if (typeof info.duration === "number") position.current.d = info.duration;
        if (info.playerState === 1) setPlaying(true);
        if (info.playerState === 2) {
          setPlaying(false);
          save();
        }
        if (info.playerState === 0) ended();
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.clearInterval(hello);
      window.clearTimeout(watchdog);
      window.removeEventListener("message", onMessage);
    };
  }, [started, source?.type, index, fail, save, ended, mediaId]);

  // ---------------------------------------------------------------- controls
  const poke = useCallback(() => {
    setChrome(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setChrome(false), HIDE_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(hideTimer.current), []);
  // Chrome fires a synthetic mousemove when the element under a still cursor changes (e.g. the
  // controls fading out), which would show them again at once: only real movement counts.
  const onMouseMove = (e: ReactMouseEvent) => {
    const p = pointer.current;
    if (p.x === e.clientX && p.y === e.clientY) return;
    pointer.current = { x: e.clientX, y: e.clientY };
    poke();
  };
  // Leave the player. A soft navigation to /title/… would be intercepted by the modal route and
  // keep this page mounted underneath, so: browser Back when we came from inside the app,
  // otherwise a full load of the title page.
  const leave = useCallback(() => {
    stop();
    const loadedAt = performance.getEntriesByType("navigation")[0]?.name ?? window.location.href;
    const cameFromApp = new URL(loadedAt).pathname !== window.location.pathname;
    if (cameFromApp) {
      router.back();
    } else {
      // A full load on purpose: router.push would open the title modal over this page.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(back);
    }
  }, [stop, router, back]);
  // Controls stay up while paused or not yet playing.
  const showChrome = chrome || !playing;

  const toggle = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  }, []);
  const seek = useCallback((delta: number) => {
    const v = video.current;
    if (v) v.currentTime = Math.max(0, Math.min(v.duration || Infinity, v.currentTime + delta));
  }, []);
  const toggleMute = useCallback(() => {
    const v = video.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  }, []);
  const fullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  }, []);

  useEffect(() => {
    if (!started) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== "range") return;
      poke();
      const k = e.key.toLowerCase();
      if (k === "f") return fullscreen();
      if (!video.current) return;
      if (k === " " || k === "k") {
        e.preventDefault();
        toggle();
      } else if (k === "arrowright") {
        e.preventDefault();
        seek(10);
      } else if (k === "arrowleft") {
        e.preventDefault();
        seek(-10);
      } else if (k === "m") toggleMute();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [started, poke, fullscreen, toggle, seek, toggleMute]);

  const offerResume = saved >= RESUME_MIN_S;
  // Embed-blocked YouTube source: offer the video on YouTube itself (official upload).
  const blockedAt = reasons.indexOf("yt-embed-blocked");
  const blockedSource = blockedAt >= 0 ? sources[blockedAt] : undefined;
  const youTubeBlocked = blockedSource?.type === "youtube" ? blockedSource.videoId : null;

  // Only /watch/… shows the player. If this page stays mounted under another route (e.g. a
  // /title/… link intercepted by the modal), it renders nothing (and its media effects stop).
  if (!onWatch) return null;

  return (
    <div
      ref={root}
      onMouseMove={onMouseMove}
      onTouchStart={poke}
      // Exactly one dynamic viewport: the /watch page never scrolls.
      style={{ height: "100dvh" }}
      className={`fixed inset-x-0 top-0 z-[70] overflow-hidden bg-black text-fg ${showChrome ? "" : "cursor-none"}`}
    >
      {/* Media */}
      {/*
        The stage: the area below our top bar. The video box FITS inside it (16:9, as large as
        fits, centred, black letterboxing), so the top bar never covers the video and YouTube's
        own controls are never cut off. Pure CSS (dvh), so it follows resizes, rotation, mobile
        browser bars and fullscreen. Inline styles: they don't depend on generated classes.
      */}
      {started && !failedAll && source && (
        <div
          className="absolute inset-x-0 bottom-0 flex items-center justify-center"
          style={{ top: TOP_BAR }}
        >
          <div className="relative" style={FIT_BOX}>
            {source.type === "youtube" && (
              <iframe
                ref={frame}
                key={index}
                data-media="player"
                src={`${YT_ORIGIN}/embed/${source.videoId}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&start=${Math.floor(startAt)}`}
                title={title}
                // No picture-in-picture permission: the player never starts as a corner box.
                allow="autoplay; encrypted-media; fullscreen; compute-pressure"
                className="absolute inset-0 border-0"
                style={FILL}
              />
            )}
            {source.type !== "youtube" && (
              <video
                ref={video}
                data-media="player"
                key={index}
                src={source.fileUrl}
                autoPlay
                playsInline
                disablePictureInPicture
                preload="metadata"
                onClick={toggle}
                onLoadedMetadata={(e) => {
                  if (startAt > 0) e.currentTarget.currentTime = startAt;
                  setDuration(e.currentTarget.duration || 0);
                }}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  position.current = { t: v.currentTime, d: v.duration || 0 };
                  setTime(v.currentTime);
                }}
                onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
                onPlay={() => {
                  setPlaying(true);
                  poke();
                }}
                onPause={() => {
                  setPlaying(false);
                  save();
                }}
                onEnded={ended}
                onError={(e) => {
                  const code = e.currentTarget.error?.code;
                  const url = source.fileUrl;
                  void fileReason(url, code).then(fail);
                }}
                className="absolute inset-0 bg-black object-contain"
                style={FILL}
              />
            )}
          </div>
        </div>
      )}

      {/* Top bar */}
      <div
        className={`absolute inset-x-0 top-0 z-10 flex h-16 items-center gap-3 bg-gradient-to-b from-black/90 to-black/0 px-3 transition-opacity duration-300 md:px-5 ${
          showChrome || source?.type === "youtube" ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <button
          type="button"
          onClick={leave}
          aria-label="Back"
          className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-white/10 [&_svg]:size-7"
        >
          <ChevronLeftIcon />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{title}</p>
          {episode && <p className="truncate text-xs text-muted">{episode.label}</p>}
        </div>
        {index > 0 && !failedAll && (
          <span role="status" className="hidden rounded bg-elevated px-2 py-1 text-xs sm:inline">
            Playing backup source
          </span>
        )}
        {source && (
          <span className="rounded border border-fg/50 px-1.5 py-0.5 text-[11px] font-bold">
            {source.qualityLabel}
          </span>
        )}
        {nextHref && (
          <Button
            variant="secondary"
            onClick={() => {
              save();
              router.replace(nextHref);
            }}
          >
            Next episode
          </Button>
        )}
      </div>
      {index > 0 && !failedAll && (
        <p
          role="status"
          style={{ top: TOP_BAR }}
          className="absolute inset-x-0 z-10 bg-elevated/90 py-1 text-center text-xs sm:hidden"
        >
          Playing backup source
        </p>
      )}

      {/* Bottom controls (HTML5 sources; YouTube shows its own) */}
      {started && html5 && !failedAll && (
        <div
          className={`absolute inset-x-0 bottom-0 z-10 space-y-2 bg-gradient-to-t from-black/90 to-black/0 px-3 pt-10 pb-4 transition-opacity duration-300 md:px-6 ${
            showChrome ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          <input
            type="range"
            aria-label="Seek"
            min={0}
            max={duration || 0}
            step={1}
            value={Math.min(time, duration || 0)}
            onChange={(e) => {
              const v = video.current;
              if (v) v.currentTime = Number(e.target.value);
              setTime(Number(e.target.value));
            }}
            className="h-1.5 w-full cursor-pointer accent-accent"
          />
          <div className="flex items-center gap-2 md:gap-4">
            <CtlButton label={playing ? "Pause" : "Play"} onClick={toggle}>
              {playing ? <PauseGlyph /> : <PlayIcon />}
            </CtlButton>
            <CtlButton label="Back 10 seconds" onClick={() => seek(-10)}>
              <span className="text-xs font-bold">−10</span>
            </CtlButton>
            <CtlButton label="Forward 10 seconds" onClick={() => seek(10)}>
              <span className="text-xs font-bold">+10</span>
            </CtlButton>
            <CtlButton label={muted ? "Unmute" : "Mute"} onClick={toggleMute}>
              <SpeakerGlyph off={muted} />
            </CtlButton>
            <span className="text-sm text-muted tabular-nums">
              {clock(time)} / {clock(duration)}
            </span>
            <span className="flex-1" />
            <CtlButton label="Full screen" onClick={fullscreen}>
              <FullscreenGlyph />
            </CtlButton>
          </div>
        </div>
      )}

      {/* Overlays: error, sensitive confirm, start / resume, next-episode countdown */}
      {failedAll ? (
        <Center>
          <p className="text-lg font-semibold">This title can&rsquo;t be played here.</p>
          <ul className="max-w-lg space-y-1 text-sm text-muted">
            {[...new Set(reasons)].map((r) => (
              <li key={r}>{REASON_TEXT[r]}</li>
            ))}
          </ul>
          <div className="flex flex-wrap justify-center gap-2">
            {youTubeBlocked && (
              <a
                href={`https://www.youtube.com/watch?v=${youTubeBlocked}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center rounded-md bg-accent px-4 font-semibold text-on-accent hover:bg-accent-hover"
              >
                Watch on YouTube
              </a>
            )}
            {reasons.some((r) => r === "yt-timeout" || r === "file-network") && (
              <Button
                variant="secondary"
                onClick={() => {
                  failedIndex.current = -1;
                  setReasons([]);
                  setIndex(0);
                }}
              >
                Try again
              </Button>
            )}
            <Button variant="secondary" onClick={leave}>
              Back to details
            </Button>
          </div>
        </Center>
      ) : !confirmed ? (
        <Center>
          <p className="text-lg">This title contains sensitive content. Continue?</p>
          <div className="flex gap-2">
            <Button autoFocus onClick={() => setConfirmed(true)}>
              Continue
            </Button>
            <Button variant="secondary" onClick={leave}>
              Cancel
            </Button>
          </div>
        </Center>
      ) : !started ? (
        <Center>
          {offerResume ? (
            <>
              <p className="text-lg">Resume from {clock(saved)}?</p>
              <div className="flex gap-2">
                <Button autoFocus icon={<PlayIcon />} onClick={() => start(saved)}>
                  Resume
                </Button>
                <Button variant="secondary" onClick={() => start(0)}>
                  Start over
                </Button>
              </div>
            </>
          ) : (
            <Button autoFocus size="lg" icon={<PlayIcon />} onClick={() => start(0)}>
              Play
            </Button>
          )}
        </Center>
      ) : countdown !== null && next ? (
        <div className="absolute right-4 bottom-24 z-20 w-72 space-y-3 rounded-lg bg-elevated/95 p-4 ring-1 ring-line">
          <p className="text-sm text-muted">Next episode in {countdown}</p>
          <p className="font-semibold">{next.label}</p>
          <div className="flex gap-2">
            <Button autoFocus onClick={() => nextHref && router.replace(nextHref)}>
              Play now
            </Button>
            <Button variant="secondary" onClick={() => setCountdown(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Center({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
      {children}
    </div>
  );
}

function CtlButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-10 place-items-center rounded-full text-fg hover:bg-white/10 [&_svg]:size-6"
    >
      {children}
    </button>
  );
}

const noopSubscribe = () => () => {};

function PauseGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
    </svg>
  );
}

function SpeakerGlyph({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M4 9h4l5-4v14l-5-4H4V9Z" fill="currentColor" />
      {off ? (
        <path d="m17 9 5 6m0-6-5 6" strokeLinecap="round" />
      ) : (
        <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" strokeLinecap="round" />
      )}
    </svg>
  );
}

function FullscreenGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path
        d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
