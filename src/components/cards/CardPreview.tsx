"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { circleClass } from "@/components/ui/Button";
import { Availability, QualityBadge } from "@/components/ui/Badge";
import { ChevronDownIcon, ExternalIcon, PlayIcon } from "@/components/icons";
import type { CardTitle } from "@/lib/card";
import { lengthLabel } from "@/lib/card";
import { BLUR_DATA_URL } from "@/lib/images";
import { FeedbackButtons } from "./FeedbackButtons";

/**
 * The enlarged hover panel (docs/ui-spec.md §3 Rows): backdrop, Play / Where to watch,
 * My List, thumbs up / down, Not for me (saved per profile; NEXT_STEPS §7.4), expand, and
 * meta with Kenya availability. Match % arrives with suggestions (Phase 8).
 */
export function CardPreview({ card, className = "" }: { card: CardTitle; className?: string }) {
  const image = card.backdropUrl ?? card.posterUrl;
  const length = lengthLabel(card);
  const router = useRouter();
  // Sensitive titles ask before playing (NEXT_STEPS §6.2).
  const [confirming, setConfirming] = useState(false);
  return (
    <div
      className={`overflow-hidden rounded-md bg-elevated shadow-2xl shadow-black/60 ring-1 ring-line ${className}`}
    >
      <Link
        href={`/title/${card.slug}`}
        className="relative block aspect-video bg-hover"
        tabIndex={-1}
      >
        {image && (
          <Image
            src={image}
            alt=""
            fill
            sizes="420px"
            placeholder="blur"
            blurDataURL={BLUR_DATA_URL}
            className="object-cover"
          />
        )}
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-elevated to-transparent px-3 pt-8 pb-2 text-sm font-bold text-fg">
          {card.title}
        </span>
      </Link>
      <div className="space-y-2.5 p-3">
        {confirming && (
          <div role="alertdialog" aria-label="Sensitive content" className="space-y-2 text-sm">
            <p className="text-fg">This title contains sensitive content. Continue?</p>
            <div className="flex gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => router.push(`/watch/${card.slug}`)}
                className="rounded bg-accent px-3 py-1.5 font-semibold text-on-accent"
              >
                Continue
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="rounded border border-line px-3 py-1.5 text-fg"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          {card.playable ? (
            <Link
              href={`/watch/${card.slug}`}
              aria-label={`Play ${card.title}`}
              title="Play"
              className={circleClass(true)}
            >
              <PlayIcon />
            </Link>
          ) : (
            <Link
              href={`/title/${card.slug}`}
              aria-label={`Where to watch ${card.title}`}
              title="Where to watch"
              className={circleClass(true)}
            >
              <ExternalIcon />
            </Link>
          )}
          <FeedbackButtons id={card.id} title={card.title} />
          <Link
            href={`/title/${card.slug}`}
            aria-label={`More info about ${card.title}`}
            title="More info"
            className={`${circleClass()} ml-auto`}
          >
            <ChevronDownIcon />
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <Availability playable={card.playable} providers={card.providers} />
          {length && <span className="text-fg">{length}</span>}
          {card.year && <span>{card.year}</span>}
          {card.quality && <QualityBadge quality={card.quality} />}
        </div>
        {card.genres.length > 0 && (
          <p className="text-xs text-fg">
            {card.genres.map((g, i) => (
              <span key={g}>
                {i > 0 && <span className="px-1.5 text-muted">•</span>}
                {g}
              </span>
            ))}
          </p>
        )}
      </div>
    </div>
  );
}
