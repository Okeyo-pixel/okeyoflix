"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { PlayIcon } from "@/components/icons";
import { LiveBadge } from "@/components/ui/Badge";
import {
  blankFrame,
  claimMedia,
  registerMedia,
  releaseMedia,
  useStopWhenHidden,
  ytCommand,
} from "@/lib/media";
import type { LiveCardData } from "@/lib/live";

/**
 * "Now watching" on /live (BUILD_PLAN Phase 6b). Live mode: no progress saving and no seek bar
 * (YouTube's own live controls only). One video at a time: starting it stops every trailer;
 * leaving the page stops it fully. A card click starts it with sound; a shared /live?c= link
 * (`autoStart`) starts it muted, since browsers only allow muted autoplay without a gesture.
 */
const BOX = { width: "min(100%, calc(62svh * 16 / 9))", aspectRatio: "16 / 9" } as const;

export function LivePlayer({
  channel,
  autoStart = false,
}: {
  channel: LiveCardData;
  autoStart?: boolean;
}) {
  const mediaId = `live:${useId()}`;
  const frame = useRef<HTMLIFrameElement>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const playing = playingId === channel.id;

  const stop = useCallback(() => {
    blankFrame(frame.current);
    setPlayingId(null);
    releaseMedia(mediaId);
  }, [mediaId]);
  useEffect(() => {
    const off = registerMedia(mediaId, {
      stop,
      pause: () => ytCommand(frame.current, "pauseVideo"),
    });
    return () => {
      off();
      stop();
    };
  }, [mediaId, stop]);
  useStopWhenHidden(stop);

  const play = () => {
    claimMedia(mediaId);
    setMuted(false);
    setPlayingId(channel.id);
  };

  // A card click (BUILD_PLAN Phase 6b) changes ?c=: play that channel right away (the click is
  // the user gesture that allows sound) and bring the player into view. Next briefly hides the page while the new ?c= renders (effect
  // cleanups run and stop the player), so the start is queued until the page is shown again;
  // the pending id is cleared once used, so returning to /live later never autoplays.
  const section = useRef<HTMLElement>(null);
  const [shownId, setShownId] = useState(channel.id);
  // Direct link: start muted, no scroll (the player is already at the top).
  const [pending, setPending] = useState<{ id: string; muted: boolean } | null>(
    autoStart ? { id: channel.id, muted: true } : null,
  );
  if (shownId !== channel.id) {
    setShownId(channel.id);
    setPending({ id: channel.id, muted: false });
  }
  useEffect(() => {
    if (!pending || pending.id !== channel.id) return;
    const raf = window.requestAnimationFrame(() => {
      claimMedia(mediaId);
      setMuted(pending.muted);
      setPlayingId(pending.id);
      setPending(null);
      if (pending.muted) return;
      section.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [pending, channel.id, mediaId]);

  return (
    <section
      ref={section}
      aria-label="Now watching"
      className="space-y-3"
      // Clears the fixed top bar when scrolled into view.
      style={{ scrollMarginTop: "5rem" }}
    >
      <div
        className="relative mx-auto overflow-hidden rounded-lg bg-black"
        // 16:9, at most 62% of the screen height (inline: no generated-CSS dependency).
        style={BOX}
      >
        {channel.watchUrl ? (
          <>
            {(channel.thumbUrl ?? channel.logoUrl) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={channel.thumbUrl ?? channel.logoUrl ?? ""}
                alt=""
                className={`absolute inset-0 size-full opacity-60 ${channel.thumbUrl ? "object-cover" : "object-contain p-10"}`}
              />
            )}
            <a
              href={channel.watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="absolute inset-0 grid place-items-center"
            >
              <span className="relative inline-flex h-12 items-center gap-2.5 rounded-md bg-accent px-6 text-base font-semibold text-on-accent hover:bg-accent-hover [&_svg]:size-6">
                <PlayIcon />
                Watch on YouTube
              </span>
            </a>
          </>
        ) : playing ? (
          <iframe
            ref={frame}
            key={channel.id}
            data-media="live"
            src={`${channel.src}${channel.src.includes("?") ? "&" : "?"}autoplay=1&playsinline=1&rel=0&enablejsapi=1${muted ? "&mute=1" : ""}`}
            title={`${channel.name} live`}
            allow="autoplay; encrypted-media; fullscreen; compute-pressure"
            className="absolute inset-0 size-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={play}
            className="group absolute inset-0 grid place-items-center"
            aria-label={`Watch live: ${channel.name}`}
          >
            {(channel.thumbUrl ?? channel.logoUrl) && (
              // Plain img: a live frame, no need for next/image optimisation here.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={channel.thumbUrl ?? channel.logoUrl ?? ""}
                alt=""
                fetchPriority="high"
                className={`absolute inset-0 size-full opacity-60 ${channel.thumbUrl ? "object-cover" : "object-contain p-10"}`}
              />
            )}
            <span className="relative inline-flex h-12 items-center gap-2.5 rounded-md bg-accent px-6 text-base font-semibold text-on-accent group-hover:bg-accent-hover [&_svg]:size-6">
              <PlayIcon />
              Watch live
            </span>
          </button>
        )}
      </div>
      <div className="mx-auto flex items-center gap-2" style={{ width: BOX.width }}>
        <LiveBadge />
        <h2 className="text-lg font-semibold text-fg">{channel.name}</h2>
      </div>
    </section>
  );
}
