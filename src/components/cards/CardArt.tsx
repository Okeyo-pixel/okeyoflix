"use client";

import Image from "next/image";
import { useState } from "react";
import { EyeOffIcon, FilmIcon } from "@/components/icons";
import { type CardTitle, lengthLabel } from "@/lib/card";

/**
 * A card's artwork inside its frame (poster 2:3 or wide 16:9):
 *   - a real placeholder layer (gradient, film mark, title) always sits underneath, so a slow
 *     or failed image never leaves an empty block (NEXT_STEPS §7.5);
 *   - posters fill poster frames and 16:9 art fills wide frames; other art in a poster frame
 *     (YouTube / Archive / Wikimedia thumbnails) is shown whole on a dark matte: never cropped;
 *   - sensitive titles are blurred under a dark cover until revealed (§6.2). The title text
 *     stays visible.
 */
export function CardArt({
  card,
  wide,
  sizes,
  priority = false,
  concealed = false,
}: {
  card: CardTitle;
  wide: boolean;
  sizes: string;
  priority?: boolean;
  concealed?: boolean;
}) {
  const [attempt, setAttempt] = useState<0 | 1 | 2>(0); // 1 = retrying unoptimised, 2 = failed
  if (card.art === "designed" || (card.art === "none" && !card.posterUrl && !card.backdropUrl)) {
    return (
      <>
        <DesignedTile card={card} wide={wide} bare={concealed} />
        {card.badgeUrl && <LeagueBadge url={card.badgeUrl} />}
        {concealed && <SensitiveCover title={card.title} />}
      </>
    );
  }
  const src =
    card.art === "landscape" && card.artUrl
      ? card.artUrl
      : wide
        ? (card.backdropUrl ?? card.posterUrl)
        : (card.posterUrl ?? card.backdropUrl);
  // Art that exactly fits the frame: TMDB posters in poster frames, TMDB backdrops in wide ones.
  // Wide frames: any 16:9 art fills them (YouTube's 4:3 thumbnails only lose their black
  // bars). Poster frames: only real posters fill them; anything else is shown whole.
  const fits = wide || card.art === "poster";
  const showImage = !!src && attempt < 2;
  const blur = concealed ? "scale-110 blur-2xl" : "";
  const onError = () => setAttempt((a) => (a === 0 ? 1 : 2));

  return (
    <>
      <Placeholder title={card.title} hideTitle={showImage} />
      {showImage &&
        (fits ? (
          <Image
            key={attempt}
            src={src}
            alt=""
            fill
            sizes={sizes}
            priority={priority}
            fetchPriority={priority ? "high" : undefined}
            unoptimized={attempt === 1}
            onError={onError}
            className={`object-cover ${blur}`}
            // Letterboxed art (scripts/scan-thumbs.ts): zoom the black bars out of the frame.
            style={
              wide && card.artCrop && !concealed
                ? { transform: `scale(${(1 / (1 - 2 * card.artCrop)).toFixed(3)})` }
                : undefined
            }
          />
        ) : (
          <>
            {/* Dark matte behind the whole thumbnail (no CSS blur: cheap on phones). */}
            <span aria-hidden className="absolute inset-0 bg-black" />
            <Image
              key={attempt}
              src={src}
              alt=""
              fill
              sizes={sizes}
              priority={priority}
              fetchPriority={priority ? "high" : undefined}
              unoptimized={attempt === 1}
              onError={onError}
              className={`object-contain ${blur}`}
            />
            {!concealed && <TitleStrip title={card.title} />}
          </>
        ))}
      {card.badgeUrl && !concealed && <LeagueBadge url={card.badgeUrl} />}
      {concealed && <SensitiveCover title={card.title} />}
    </>
  );
}

function Placeholder({ title, hideTitle }: { title: string; hideTitle: boolean }) {
  return (
    <span
      aria-hidden
      className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-hover via-elevated to-bg p-3 text-center"
    >
      <FilmIcon size={28} className="text-muted/70" />
      {!hideTitle && (
        <span className="line-clamp-3 text-sm leading-tight font-bold text-fg">{title}</span>
      )}
    </span>
  );
}

/**
 * Designed fallback tile (BUILD_PLAN backlog 0) for titles whose only art is poor (YouTube
 * hq/sd thumbnails with built-in bars, small Archive thumbnails, none): the channel's official
 * logo and the clean title on a dark gradient tinted by the logo, plus length and source.
 * Sizes are inline so the tile never depends on newly generated CSS.
 */
function DesignedTile({ card, wide, bare }: { card: CardTitle; wide: boolean; bare: boolean }) {
  const meta = [lengthLabel(card), card.sourceLabel].filter(Boolean).join(" · ");
  return (
    <span
      aria-hidden
      className="absolute inset-0 overflow-hidden bg-gradient-to-br from-hover via-elevated to-bg"
    >
      {card.logoUrl && (
        // The logo's own colours as a soft wash (a blurred copy: no image analysis needed).
        <Image
          src={card.logoUrl}
          alt=""
          width={48}
          height={48}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "blur(32px) saturate(1.3)",
            opacity: 0.3,
            transform: "scale(1.4)",
          }}
        />
      )}
      {/* Sensitive: the cover shows the title; no second copy underneath. */}
      {!bare && (
        <span
          className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 bg-gradient-to-t from-black/70 to-transparent"
          style={{ padding: wide ? "1.75rem 0.625rem 0.625rem" : "2.5rem 0.5rem 0.5rem" }}
        >
          {card.logoUrl && (
            <Image
              src={card.logoUrl}
              alt=""
              width={64}
              height={64}
              className="rounded-full shadow-md"
              style={{ width: wide ? "2rem" : "2.25rem", height: wide ? "2rem" : "2.25rem" }}
            />
          )}
          <span
            className="font-bold text-fg"
            style={{
              display: "-webkit-box",
              WebkitBoxOrient: "vertical",
              WebkitLineClamp: wide ? 2 : 4,
              overflow: "hidden",
              fontSize: wide ? "0.875rem" : "0.9375rem",
              lineHeight: 1.2,
              paddingRight: card.badgeUrl ? "1.75rem" : undefined,
            }}
          >
            {card.title}
          </span>
          {meta && <span className="text-xs text-muted">{meta}</span>}
        </span>
      )}
    </span>
  );
}

/** Sports: the league's / promotion's official logo in the bottom-right corner. */
function LeagueBadge({ url }: { url: string }) {
  return (
    <Image
      src={url}
      alt=""
      width={48}
      height={48}
      className="rounded-full shadow-md ring-1 ring-black/40"
      style={{
        position: "absolute",
        right: "0.375rem",
        bottom: "0.375rem",
        width: "1.5rem",
        height: "1.5rem",
      }}
    />
  );
}

function TitleStrip({ title }: { title: string }) {
  return (
    <span
      aria-hidden
      className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-2 pt-6 pb-2 text-sm leading-tight font-bold text-fg"
    >
      <span className="line-clamp-2">{title}</span>
    </span>
  );
}

function SensitiveCover({ title }: { title: string }) {
  return (
    <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/65 p-2 text-center">
      <EyeOffIcon size={22} className="text-fg" />
      <span className="text-[10px] leading-tight font-semibold text-fg md:text-[11px]">
        Sensitive content — tap to reveal
      </span>
      <span className="absolute inset-x-0 bottom-0 line-clamp-2 px-2 pb-2 text-xs leading-tight font-bold text-fg">
        {title}
      </span>
    </span>
  );
}
