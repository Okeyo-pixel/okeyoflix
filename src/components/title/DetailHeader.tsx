"use client";

import Image from "next/image";
import { useState } from "react";
import { CloseIcon, EyeOffIcon, FilmIcon, PlayIcon } from "@/components/icons";
import { reveal, useAlwaysSensitive, useRevealed } from "@/lib/prefs-store";
import { useActiveProfile } from "@/lib/profile-store";

/**
 * Detail header: the backdrop (or the poster on a blurred matte when there is no backdrop),
 * fading into the page, with an official-trailer button (TMDB → YouTube, played only when
 * asked, with sound and controls). Sensitive titles stay blurred until revealed (§6.2).
 */
export function DetailHeader({
  id,
  title,
  backdropUrl,
  posterUrl,
  trailerYouTubeId,
  sensitive,
  priority = false,
}: {
  id: string;
  title: string;
  backdropUrl: string | null;
  posterUrl: string | null;
  trailerYouTubeId: string | null;
  sensitive: boolean;
  priority?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const profile = useActiveProfile();
  const revealed = useRevealed(id);
  const always = useAlwaysSensitive(profile);
  const concealed = sensitive && !revealed && !always;
  const image = backdropUrl ?? posterUrl;
  const blur = concealed ? "scale-110 blur-2xl" : "";

  return (
    <div className="relative aspect-video max-h-[70svh] w-full overflow-hidden bg-elevated">
      {image ? (
        backdropUrl ? (
          <Image
            src={backdropUrl}
            alt=""
            fill
            priority={priority}
            sizes="(min-width: 880px) 880px, 100vw"
            className={`object-cover ${blur}`}
          />
        ) : (
          <>
            {/* Poster or thumbnail only: shown whole on a dark matte, never cropped. */}
            <span aria-hidden className="absolute inset-0 bg-black" />
            <Image
              src={image}
              alt=""
              fill
              priority={priority}
              sizes="(min-width: 880px) 880px, 100vw"
              className={`object-contain ${blur}`}
            />
          </>
        )
      ) : (
        <span className="absolute inset-0 grid place-items-center bg-gradient-to-br from-hover via-elevated to-bg">
          <FilmIcon size={48} className="text-muted/70" />
        </span>
      )}

      {playing && trailerYouTubeId && (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${trailerYouTubeId}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
          title={`${title} trailer`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 z-10 size-full border-0 bg-black"
        />
      )}

      {!playing && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-bg via-bg/60 to-transparent" />
      )}

      {concealed && (
        <button
          type="button"
          onClick={() => reveal(id)}
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/65 text-fg"
        >
          <EyeOffIcon size={28} />
          <span className="text-sm font-semibold">Sensitive content — tap to reveal</span>
        </button>
      )}

      {trailerYouTubeId && !concealed && (
        <button
          type="button"
          onClick={() => setPlaying(!playing)}
          className="absolute top-3 left-3 z-20 inline-flex items-center gap-2 rounded-md bg-bg/80 px-3 py-2 text-sm font-semibold text-fg ring-1 ring-line hover:bg-hover [&_svg]:size-4"
        >
          {playing ? <CloseIcon /> : <PlayIcon />}
          {playing ? "Close trailer" : "Trailer"}
        </button>
      )}
    </div>
  );
}
