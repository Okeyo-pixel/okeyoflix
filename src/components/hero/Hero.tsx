"use client";

import Image from "next/image";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ExternalIcon, InfoIcon, PlayIcon } from "@/components/icons";
import { Availability, MetaBadge, QualityBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { blankFrame, useAmbientAllowed, useStopWhenHidden, ytCommand } from "@/lib/media";
import { pinHero, storeDeck } from "@/lib/prefs-store";
import type { QualityLabel } from "@/lib/types";

export interface HeroTitle {
  id: string;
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
  /** Kenya services (logos) for catalog-only titles. */
  providers: { name: string; logoUrl: string | null }[];
  trailerYouTubeId: string | null;
}

const TRAILER_DELAY_MS = 3000;
const YT_ORIGIN = "https://www.youtube-nocookie.com";

/**
 * Billboard (docs/ui-spec.md §3 Hero): full-bleed backdrop fading into --bg, title,
 * synopsis, badges, Play / More info. After ~3 s the official trailer (TMDB → YouTube) plays
 * MUTED with a mute toggle, and pauses while scrolled out of view. No autoplay with
 * reduced motion.
 *
 * Media rule (src/lib/media.ts): an ambient video. It pauses while a title modal is open,
 * another video plays or the tab is hidden, and comes back MUTED only when it is in view and
 * nothing else is playing. Hidden route / unmount: the iframe is blanked and removed.
 */
export function Hero({
  title,
  scope,
  headingLevel = 1,
  top,
  deck = null,
}: {
  /**
   * Picked ONCE on the server per page load. The parent keys this component by title id, so
   * backdrop, trailer, text and buttons always come from this one title.
   */
  title: HeroTitle;
  /** Page scope ("maurice", "page:movies"): pins this hero against server re-renders. */
  scope: string;
  /** 2 when the page already has its own h1 (section pages). */
  headingLevel?: 1 | 2;
  /** Section header (title, genre dropdown, chips) shown in flow at the top of the hero. */
  top?: ReactNode;
  /** Shuffle-deck state to store for the next page load (dealHero in src/lib/feed.ts). */
  deck?: { name: string; value: string } | null;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const root = useRef<HTMLElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [showTrailer, setShowTrailer] = useState(false);
  const [trailerReady, setTrailerReady] = useState(false);
  const [muted, setMuted] = useState(true);
  const [inView, setInView] = useState(true);
  const visible = useRef(true);
  const ambient = useAmbientAllowed();

  // Route hidden (Next keeps it mounted in <Activity>) or unmounted: stop and remove the video.
  const stop = useCallback(() => {
    blankFrame(frame.current);
    setShowTrailer(false);
    setTrailerReady(false);
    setMuted(true);
  }, []);
  useStopWhenHidden(stop);

  // Play only in view and while nothing else needs the screen. A short delay lets a modal
  // that replaces another (title A -> title B) settle before the hero resumes. After any
  // pause it comes back muted.
  const shouldPlay = showTrailer && inView && ambient;
  const interrupted = useRef(false);
  const latest = useRef({ ambient, shouldPlay });
  useEffect(() => {
    latest.current = { ambient, shouldPlay };
  }, [ambient, shouldPlay]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (!shouldPlay) {
        ytCommand(frame.current, "pauseVideo");
        if (!ambient) interrupted.current = true;
        return;
      }
      if (interrupted.current) {
        interrupted.current = false;
        ytCommand(frame.current, "mute");
        setMuted(true);
      }
      ytCommand(frame.current, "playVideo");
    }, 150);
    return () => window.clearTimeout(t);
  }, [shouldPlay, ambient]);

  // Shuffle deck: this card is dealt; the next page load deals the following one.
  useEffect(() => {
    if (deck) storeDeck(deck.name, deck.value);
  }, [deck]);
  // Pin it: router.refresh / back navigation re-render this page with the SAME hero.
  useEffect(() => {
    pinHero(scope, title.id);
  }, [scope, title.id]);

  useEffect(() => {
    if (!title.trailerYouTubeId) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setTimeout(() => {
      // Never start behind a modal or while another video plays.
      if (visible.current && latest.current.ambient) setShowTrailer(true);
    }, TRAILER_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [title.trailerYouTubeId]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        visible.current = entry.isIntersecting;
        setInView(entry.isIntersecting);
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Fade the trailer in only once YouTube reports it is PLAYING (state 1), plus time for its
  // own controls overlay to hide, so the backdrop never cross-fades into a paused frame or
  // the player UI. If it never plays (blocked, unavailable) the backdrop simply stays.
  useEffect(() => {
    if (!showTrailer) return;
    let timer = 0;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YT_ORIGIN || e.source !== frame.current?.contentWindow) return;
      let msg: { event?: string; info?: unknown };
      try {
        msg = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      const state =
        msg.event === "onStateChange"
          ? msg.info
          : msg.event === "infoDelivery"
            ? (msg.info as { playerState?: number } | undefined)?.playerState
            : undefined;
      if (state === 1 && !timer) timer = window.setTimeout(() => setTrailerReady(true), 1500);
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(timer);
    };
  }, [showTrailer]);

  const toggleMute = () => {
    ytCommand(frame.current, muted ? "unMute" : "mute");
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
      {/* Media layer: a size container, so the 16:9 trailer can be sized to COVER any hero
          shape (no black bars): width = max(100%, 16/9 of height), height likewise. */}
      <div className="absolute inset-0 overflow-hidden [container-type:size]">
        <Image
          src={title.backdropUrl}
          alt=""
          fill
          priority
          fetchPriority="high"
          sizes="100vw"
          className={`object-cover transition-opacity duration-1000 ${trailerReady ? "opacity-0" : "opacity-100"}`}
        />
        {showTrailer && src && (
          <iframe
            ref={frame}
            src={src}
            title={`${title.title} trailer`}
            data-media="hero"
            allow="autoplay; encrypted-media; picture-in-picture; compute-pressure"
            tabIndex={-1}
            // Subscribe to player events; the fade-in waits for "playing" (see effect above).
            onLoad={() => {
              frame.current?.contentWindow?.postMessage(
                JSON.stringify({ event: "listening", id: "hero" }),
                YT_ORIGIN,
              );
              // Commands sent before load are lost: re-apply the current state.
              if (!latest.current.shouldPlay) ytCommand(frame.current, "pauseVideo");
            }}
            // Cover-sized, then scaled up a little so YouTube's title bar stays out of view.
            // Clicks pass through to the page.
            className={`pointer-events-none absolute top-1/2 left-1/2 h-[max(100cqh,56.25cqw)] w-[max(100cqw,177.78cqh)] -translate-x-1/2 -translate-y-1/2 scale-[1.18] border-0 transition-opacity duration-1000 ${
              trailerReady ? "opacity-100" : "opacity-0"
            }`}
          />
        )}
      </div>
      {/* Scrims: top (under the nav), left (behind the text), bottom (fade into the page). */}
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-bg/85 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-r from-bg/90 via-bg/35 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-bg via-bg/70 to-transparent" />

      {/* In flow: clears the fixed nav at the top and the overlapping first row at the bottom
          (pages pull rows up by -mt-16 / -mt-[9vw]). */}
      <div className="relative z-10 flex flex-1 flex-col pt-20 pb-24 md:pt-24 md:pb-[calc(9vw+3rem)]">
        {top}
        <div className="min-h-6 flex-1" />
        <div className="max-w-[min(42rem,90vw)] space-y-3 px-4 md:space-y-4 md:px-12">
          <Heading
            className={`line-clamp-2 leading-[1.05] font-bold text-fg drop-shadow-lg ${
              // Long titles get a smaller size so two lines are enough.
              title.title.length > 26 ? "text-[30px] md:text-[44px]" : "text-[40px] md:text-[56px]"
            }`}
          >
            {title.title}
          </Heading>
          <div className="flex flex-wrap items-center gap-2 text-sm text-fg">
            <Availability playable={title.playable} providers={title.providers} size="lg" />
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

      {/* Bottom-right, like Netflix: mute toggle beside a rating chip flush to the edge. */}
      {/* Phones: top-right under the nav (the buttons fill the bottom), no chip. */}
      <div className="absolute top-20 right-4 z-10 flex items-center gap-3 md:top-auto md:right-0 md:bottom-[calc(9vw+3rem)]">
        {showTrailer && trailerReady && (
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Unmute trailer" : "Mute trailer"}
            aria-pressed={!muted}
            className="grid size-10 place-items-center rounded-full border-2 border-fg/70 bg-bg/40 text-fg hover:border-fg md:size-11"
          >
            {muted ? <SpeakerOffIcon /> : <SpeakerIcon />}
          </button>
        )}
        {(title.rating !== null || title.year) && (
          <span className="hidden border-l-4 border-fg/70 bg-bg/60 py-1.5 pr-12 pl-3 text-sm font-semibold text-fg md:block">
            {title.rating !== null ? `★ ${title.rating.toFixed(1)}` : title.year}
          </span>
        )}
      </div>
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
