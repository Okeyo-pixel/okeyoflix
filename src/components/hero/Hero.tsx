"use client";

import Image from "next/image";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ExternalIcon, InfoIcon, PlayIcon } from "@/components/icons";
import { FreeBadge, MetaBadge, ProviderBadge, QualityBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import type { QualityLabel } from "@/lib/types";

export interface HeroTitle {
  slug: string;
  title: string;
  overview: string;
  backdropUrl: string;
  year: number | null;
  rating: number | null;
  quality: QualityLabel | null;
  length: string | null;
  playable: boolean;
  providerName: string | null;
  trailerYouTubeId: string | null;
}

const TRAILER_DELAY_MS = 3000;
const YT_ORIGIN = "https://www.youtube-nocookie.com";

/** Send a command to the YouTube IFrame player (enablejsapi=1). */
function yt(frame: HTMLIFrameElement | null, func: "playVideo" | "pauseVideo" | "mute" | "unMute") {
  frame?.contentWindow?.postMessage(
    JSON.stringify({ event: "command", func, args: [] }),
    YT_ORIGIN,
  );
}

/**
 * Billboard (docs/ui-spec.md §3 Hero): full-bleed backdrop fading into --bg, title,
 * synopsis, badges, Play / More info. After ~3 s the official trailer (TMDB → YouTube) plays
 * MUTED with a mute toggle, and pauses while scrolled out of view. No autoplay with
 * reduced motion.
 */
export function Hero({
  title,
  headingLevel = 1,
  top,
}: {
  title: HeroTitle;
  /** 2 when the page already has its own h1 (section pages). */
  headingLevel?: 1 | 2;
  /** Section header (title, genre dropdown, chips) shown in flow at the top of the hero. */
  top?: ReactNode;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const root = useRef<HTMLElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [showTrailer, setShowTrailer] = useState(false);
  const [trailerReady, setTrailerReady] = useState(false);
  const [muted, setMuted] = useState(true);
  const visible = useRef(true);

  useEffect(() => {
    if (!title.trailerYouTubeId) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setTimeout(() => {
      if (visible.current) setShowTrailer(true);
    }, TRAILER_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [title.trailerYouTubeId]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        visible.current = entry.isIntersecting;
        yt(frame.current, entry.isIntersecting ? "playVideo" : "pauseVideo");
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const toggleMute = () => {
    yt(frame.current, muted ? "unMute" : "mute");
    setMuted(!muted);
  };

  const id = title.trailerYouTubeId;
  const src = id
    ? `${YT_ORIGIN}/embed/${id}?autoplay=1&mute=1&controls=0&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&enablejsapi=1&loop=1&playlist=${id}`
    : null;

  return (
    <section
      ref={root}
      aria-label={`Featured: ${title.title}`}
      // min-height, not height: if the text + header need more room (short tablet heroes,
      // long titles) the hero grows instead of letting them overlap the nav or the rows.
      className="relative flex min-h-[max(420px,72svh)] w-full flex-col overflow-hidden md:min-h-[min(56.25vw,88svh)]"
    >
      <Image
        src={title.backdropUrl}
        alt=""
        fill
        priority
        sizes="100vw"
        className={`object-cover transition-opacity duration-1000 ${trailerReady ? "opacity-0" : "opacity-100"}`}
      />
      {showTrailer && src && (
        <iframe
          ref={frame}
          src={src}
          title={`${title.title} trailer`}
          allow="autoplay; encrypted-media; picture-in-picture"
          tabIndex={-1}
          onLoad={() => window.setTimeout(() => setTrailerReady(true), 1200)}
          // Oversized so YouTube's chrome stays outside the visible area; clicks pass through.
          className={`pointer-events-none absolute top-1/2 left-1/2 h-[140%] w-[140%] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-1000 md:h-[125%] md:w-[125%] ${
            trailerReady ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
      {/* Legibility gradients: left side for text, bottom fade into the page. */}
      <div className="absolute inset-0 bg-gradient-to-r from-bg/90 via-bg/35 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-bg via-bg/70 to-transparent" />

      {/* In flow: clears the fixed nav at the top and the overlapping first row at the bottom
          (pages pull rows up by -mt-16 / -mt-[9vw]). */}
      <div className="relative z-10 flex flex-1 flex-col pt-20 pb-24 md:pt-24 md:pb-[calc(9vw+3rem)]">
        {top}
        <div className="min-h-6 flex-1" />
        <div className="max-w-[min(42rem,90vw)] space-y-3 px-4 md:space-y-4 md:px-12">
          <Heading className="text-[40px] leading-[1.05] font-bold text-fg drop-shadow-lg md:text-[56px]">
            {title.title}
          </Heading>
          <div className="flex flex-wrap items-center gap-2 text-sm text-fg">
            {title.playable ? (
              <FreeBadge />
            ) : (
              title.providerName && <ProviderBadge name={title.providerName} />
            )}
            {title.quality && <QualityBadge quality={title.quality} />}
            {title.year && <MetaBadge>{title.year}</MetaBadge>}
            {title.rating !== null && (
              <span className="font-semibold text-accent">★ {title.rating.toFixed(1)}</span>
            )}
            {title.length && <span className="text-muted">{title.length}</span>}
          </div>
          <p className="line-clamp-3 max-w-xl text-sm text-fg drop-shadow md:text-lg">
            {title.overview}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            {title.playable ? (
              <ButtonLink href={`/watch/${title.slug}`} size="lg" icon={<PlayIcon />}>
                Play
              </ButtonLink>
            ) : (
              <ButtonLink href={`/title/${title.slug}`} size="lg" icon={<ExternalIcon />}>
                Where to watch
              </ButtonLink>
            )}
            <ButtonLink
              href={`/title/${title.slug}`}
              size="lg"
              variant="secondary"
              icon={<InfoIcon />}
            >
              More info
            </ButtonLink>
          </div>
        </div>
      </div>

      {showTrailer && trailerReady && (
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? "Unmute trailer" : "Mute trailer"}
          aria-pressed={!muted}
          className="absolute right-4 bottom-24 z-10 grid size-10 place-items-center rounded-full border-2 border-fg/70 bg-bg/40 text-fg hover:border-fg md:right-12 md:bottom-[calc(9vw+3rem)] md:size-11"
        >
          {muted ? <SpeakerOffIcon /> : <SpeakerIcon />}
        </button>
      )}
    </section>
  );
}

function SpeakerIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
    >
      <path d="M4 9h4l5-4v14l-5-4H4V9Z" fill="currentColor" />
      <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" strokeLinecap="round" />
    </svg>
  );
}

function SpeakerOffIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
    >
      <path d="M4 9h4l5-4v14l-5-4H4V9Z" fill="currentColor" />
      <path d="m16 9 6 6M22 9l-6 6" strokeLinecap="round" />
    </svg>
  );
}
