"use client";

import Image from "next/image";
import Link from "next/link";
import { CircleButton, circleClass } from "@/components/ui/Button";
import { FreeBadge, ProviderBadge, QualityBadge } from "@/components/ui/Badge";
import { CheckIcon, ChevronDownIcon, ExternalIcon, PlayIcon, PlusIcon } from "@/components/icons";
import type { CardTitle } from "@/lib/card";
import { lengthLabel } from "@/lib/card";
import { BLUR_DATA_URL } from "@/lib/images";

export interface PreviewActions {
  inList?: boolean;
  /** Omit to hide the + My List button (it is wired up in Phase 8). */
  onToggleList?: () => void;
}

/**
 * The enlarged hover panel (docs/ui-spec.md §3 Rows): backdrop, Play / Where to watch,
 * + My List, expand, and meta. Match % and thumbs-up arrive with suggestions (Phase 8).
 */
export function CardPreview({
  card,
  actions = {},
  className = "",
}: {
  card: CardTitle;
  actions?: PreviewActions;
  className?: string;
}) {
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
              className={circleClass()}
            >
              <ExternalIcon />
            </Link>
          )}
          {actions.onToggleList && (
            <CircleButton
              label={actions.inList ? "Remove from My List" : "Add to My List"}
              onClick={actions.onToggleList}
            >
              {actions.inList ? <CheckIcon /> : <PlusIcon />}
            </CircleButton>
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
