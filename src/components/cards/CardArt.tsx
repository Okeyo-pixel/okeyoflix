"use client";

import Image from "next/image";
import { useState } from "react";
import { EyeOffIcon, FilmIcon } from "@/components/icons";
import type { CardTitle } from "@/lib/card";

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
  const src = wide ? (card.backdropUrl ?? card.posterUrl) : (card.posterUrl ?? card.backdropUrl);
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
            unoptimized={attempt === 1}
            onError={onError}
            className={`object-cover ${blur}`}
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
              unoptimized={attempt === 1}
              onError={onError}
              className={`object-contain ${blur}`}
            />
            {!concealed && <TitleStrip title={card.title} />}
          </>
        ))}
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

function TitleStrip({ title }: { title: string }) {
  return (
    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-2 pt-6 pb-2 text-sm leading-tight font-bold text-fg">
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
