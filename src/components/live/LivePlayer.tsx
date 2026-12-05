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
 * leaving the page stops it fully. Starts on a tap (autoplay with sound needs a gesture).
 */
export function LivePlayer({ channel }: { channel: LiveCardData }) {
  const mediaId = `live:${useId()}`;
  const frame = useRef<HTMLIFrameElement>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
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
    setPlayingId(channel.id);
  };

  return (
    <section aria-label="Now watching" className="space-y-3">
      <div className="relative mx-auto aspect-video w-[min(100%,calc(62svh*16/9))] overflow-hidden rounded-lg bg-black">
        {playing ? (
          <iframe
            ref={frame}
            key={channel.id}
            data-media="live"
            src={`${channel.src}${channel.src.includes("?") ? "&" : "?"}autoplay=1&playsinline=1&rel=0&enablejsapi=1`}
            title={`${channel.name} live`}
            allow="autoplay; encrypted-media; fullscreen; compute-pressure"
            className="absolute inset-0 size-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={play}
            className="group absolute inset-0 grid place-items-center"
            aria-label={`Play ${channel.name} live`}
          >
            {channel.thumbUrl && (
              // Plain img: a live frame, no need for next/image optimisation here.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={channel.thumbUrl}
                alt=""
                className="absolute inset-0 size-full object-cover opacity-60"
              />
            )}
            <span className="relative inline-flex h-12 items-center gap-2.5 rounded-md bg-accent px-6 text-base font-semibold text-on-accent group-hover:bg-accent-hover [&_svg]:size-6">
              <PlayIcon />
              Watch live
            </span>
          </button>
        )}
      </div>
      <div className="mx-auto flex w-[min(100%,calc(62svh*16/9))] items-center gap-2">
        <LiveBadge />
        <h2 className="text-lg font-semibold text-fg">{channel.name}</h2>
      </div>
    </section>
  );
}
