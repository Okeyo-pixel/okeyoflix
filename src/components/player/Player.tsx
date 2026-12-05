"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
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

/**
 * Video player (BUILD_PLAN Phase 6, SCAFFOLD: native controls for now; the custom
 * auto-hiding controls and lime scrubber from docs/ui-spec.md come with the phase).
 *
 * - Plays `sources` in order; on an error it falls back to the next one and says
 *   "Playing backup source"; an error screen when all fail.
 * - Archive / direct files: HTML5 <video>. YouTube: the official embed via the IFrame API
 *   (postMessage), so progress can be tracked.
 * - Progress saved every ~10 s, on pause and on exit; "Resume from 12:34?" on return.
 * - Media rule (src/lib/media.ts): claims playback (stops every trailer); leaving the page or
 *   the route being hidden stops it fully (video paused + emptied, iframe blanked).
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
  const profile = useActiveProfile();
  const mediaId = `player:${useId()}`;
  const key = progressKey(titleId, episode?.id);

  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const [confirmed, setConfirmed] = useState(!sensitive);
  const [startAt, setStartAt] = useState(0);

  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const position = useRef({ t: 0, d: 0 });

  // Saved progress (read on the client only, so no hydration mismatch).
  const saved = useSyncExternalStore(
    noopSubscribe,
    () => (profile ? (readProgress(profile, key)?.t ?? 0) : 0),
    () => 0,
  );

  const source = sources[index] as PlayableSource | undefined;
  const failedAll = index >= sources.length;

  const save = useCallback(() => {
    if (profile) saveProgress(profile, key, position.current.t, position.current.d);
  }, [profile, key]);

  const fail = useCallback(() => {
    save();
    setIndex((i) => i + 1);
  }, [save]);

  // Media controller: register while mounted; stopping saves, pauses and unloads.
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

  const start = (from: number) => {
    claimMedia(mediaId);
    setStartAt(from);
    setStarted(true);
  };

  // Periodic save while playing.
  useEffect(() => {
    if (!started) return;
    const t = window.setInterval(save, SAVE_EVERY_MS);
    return () => window.clearInterval(t);
  }, [started, save]);

  // YouTube: progress and errors via the IFrame API messages.
  useEffect(() => {
    if (!started || source?.type !== "youtube") return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YT_ORIGIN || e.source !== frame.current?.contentWindow) return;
      let msg: { event?: string; info?: unknown };
      try {
        msg = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (msg.event === "onError") fail();
      if (msg.event === "infoDelivery" && msg.info && typeof msg.info === "object") {
        const info = msg.info as { currentTime?: number; duration?: number; playerState?: number };
        if (typeof info.currentTime === "number") position.current.t = info.currentTime;
        if (typeof info.duration === "number") position.current.d = info.duration;
        if (info.playerState === 2) save(); // paused
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [started, source?.type, fail, save]);

  // Keyboard: space play/pause, ← / → 10 s, F fullscreen (HTML5 sources).
  useEffect(() => {
    if (!started) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;
      const v = video.current;
      if (e.key === "f" || e.key === "F") {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void root.current?.requestFullscreen();
        return;
      }
      if (!v) return;
      if (e.key === " ") {
        e.preventDefault();
        if (v.paused) void v.play();
        else v.pause();
      } else if (e.key === "ArrowRight") v.currentTime += 10;
      else if (e.key === "ArrowLeft") v.currentTime -= 10;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [started]);

  const back = `/title/${slug}`;
  const offerResume = saved >= RESUME_MIN_S;

  return (
    <div ref={root} className="fixed inset-0 z-[70] flex flex-col bg-black text-fg">
      <div className="flex h-14 shrink-0 items-center gap-3 px-3 md:px-5">
        <Link
          href={back}
          aria-label="Back"
          className="grid size-10 place-items-center rounded-full hover:bg-white/10 [&_svg]:size-6"
        >
          <ChevronLeftIcon />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{title}</p>
          {episode && <p className="truncate text-xs text-muted">{episode.label}</p>}
        </div>
        {source && (
          <span className="rounded border border-fg/40 px-1.5 py-0.5 text-[11px] font-bold">
            {source.qualityLabel}
          </span>
        )}
        {next && (
          <Button
            variant="secondary"
            onClick={() => {
              save();
              router.replace(`/watch/${slug}?e=${encodeURIComponent(next.id)}`);
            }}
          >
            Next episode
          </Button>
        )}
      </div>

      {index > 0 && !failedAll && (
        <p role="status" className="bg-elevated px-4 py-1.5 text-center text-xs text-muted">
          Playing backup source
        </p>
      )}

      <div className="relative min-h-0 flex-1">
        {failedAll ? (
          <Center>
            <p className="text-lg font-semibold">This title can&rsquo;t be played right now.</p>
            <p className="text-sm text-muted">Every source failed. Try again later.</p>
            <Button variant="secondary" onClick={() => setIndex(0)}>
              Try again
            </Button>
          </Center>
        ) : !confirmed ? (
          <Center>
            <p className="text-lg">This title contains sensitive content. Continue?</p>
            <div className="flex gap-2">
              <Button autoFocus onClick={() => setConfirmed(true)}>
                Continue
              </Button>
              <Button variant="secondary" onClick={() => router.push(back)}>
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
        ) : source?.type === "youtube" ? (
          <iframe
            ref={frame}
            data-media="player"
            src={`${YT_ORIGIN}/embed/${source.videoId}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&start=${Math.floor(startAt)}`}
            title={title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen; compute-pressure"
            allowFullScreen
            onLoad={() =>
              frame.current?.contentWindow?.postMessage(
                JSON.stringify({ event: "listening", id: mediaId }),
                YT_ORIGIN,
              )
            }
            className="absolute inset-0 size-full border-0"
          />
        ) : source ? (
          <video
            ref={video}
            data-media="player"
            key={index}
            src={source.fileUrl}
            controls
            autoPlay
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => {
              if (startAt > 0) e.currentTarget.currentTime = startAt;
            }}
            onTimeUpdate={(e) => {
              position.current = {
                t: e.currentTarget.currentTime,
                d: e.currentTarget.duration || 0,
              };
            }}
            onPause={save}
            onEnded={save}
            onError={fail}
            className="absolute inset-0 size-full bg-black object-contain"
          />
        ) : null}
      </div>
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
      {children}
    </div>
  );
}

const noopSubscribe = () => () => {};
