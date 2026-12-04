"use client";

import Image from "next/image";
import Link from "next/link";
import { CircleButton, circleClass } from "@/components/ui/Button";
import { FreeBadge, ProviderBadge, QualityBadge } from "@/components/ui/Badge";
import {
  CheckIcon,
  ChevronDownIcon,
  ExternalIcon,
  PlayIcon,
  PlusIcon,
  ThumbUpIcon,
} from "@/components/icons";
import type { CardTitle } from "@/lib/card";
import { lengthLabel } from "@/lib/card";
import { BLUR_DATA_URL } from "@/lib/images";
import { toggleInList, useList } from "@/lib/prefs-store";
import { useActiveProfile } from "@/lib/profile-store";

/**
 * The enlarged hover panel (docs/ui-spec.md §3 Rows): backdrop, Play / Where to watch,
 * + My List, thumbs-up, expand, and meta. My List / thumbs-up are saved per profile in
 * localStorage (their pages and the suggestions that use them come in Phase 8). Match %
 * arrives with suggestions (Phase 8).
 */
export function CardPreview({ card, className = "" }: { card: CardTitle; className?: string }) {
  const profile = useActiveProfile();
  const inList = useList(profile, "my-list").includes(card.id);
  const liked = useList(profile, "liked").includes(card.id);
  const image = card.backdropUrl ?? card.posterUrl;
  const length = lengthLabel(card);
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
        <div className="flex items-center gap-2">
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
          {profile && (
            <>
              <CircleButton
                label={inList ? "Remove from My List" : "Add to My List"}
                onClick={() => toggleInList(profile, "my-list", card.id)}
              >
                {inList ? <CheckIcon /> : <PlusIcon />}
              </CircleButton>
              <CircleButton
                label={liked ? "Remove thumbs-up" : "I like this"}
                onClick={() => toggleInList(profile, "liked", card.id)}
              >
                <ThumbUpIcon fill={liked ? "currentColor" : "none"} />
              </CircleButton>
            </>
          )}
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
          {card.playable ? (
            <FreeBadge />
          ) : (
            card.providerName && <ProviderBadge name={card.providerName} />
          )}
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
