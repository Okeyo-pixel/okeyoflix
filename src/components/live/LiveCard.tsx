import Image from "next/image";
import Link from "next/link";
import { LiveBadge } from "@/components/ui/Badge";
import { flag, type LiveCardData } from "@/lib/live";

/**
 * 16:9 Live TV card (docs/ui-spec.md, BUILD_PLAN Phase 6b): the channel's official logo on a
 * dark tile with the red-dot "LIVE" badge; the name sits under the tile, so no text ever
 * covers the badge. Clicking plays the channel in the "Now watching" player (LivePlayer).
 */
export function LiveCard({ channel, active = false }: { channel: LiveCardData; active?: boolean }) {
  return (
    <Link
      href={`/live?c=${encodeURIComponent(channel.id)}`}
      scroll={false}
      aria-label={`Watch ${channel.name} live`}
      aria-current={active ? "true" : undefined}
      // Width 170–300px: ~6 per row at 1440px, ~2 at 375px (inline: no generated-CSS dependency).
      style={{ width: "clamp(170px, 15vw, 300px)" }}
      className="group/card block shrink-0 snap-start"
    >
      <div
        className={`relative overflow-hidden rounded-md bg-gradient-to-br from-elevated to-bg ${
          active ? "ring-2 ring-accent" : "group-hover/card:ring-2 group-hover/card:ring-fg/60"
        }`}
        style={{ aspectRatio: "16 / 9" }}
      >
        {channel.logoUrl ? (
          <>
            {/* Subtle tint from the logo's own colours: the logo itself, blurred and dimmed. */}
            <Image
              src={channel.logoUrl}
              alt=""
              width={64}
              height={64}
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                filter: "blur(28px) saturate(1.4)",
                opacity: 0.35,
                transform: "scale(1.3)",
              }}
            />
            <Image
              src={channel.logoUrl}
              alt=""
              width={160}
              height={160}
              // Centred square logo, 62% of the tile's height (inline: no generated-CSS dependency).
              style={{
                position: "absolute",
                top: "19%",
                left: "50%",
                height: "62%",
                width: "auto",
                aspectRatio: "1 / 1",
                transform: "translateX(-50%)",
              }}
              className="rounded-lg object-contain shadow-lg"
            />
          </>
        ) : (
          <div className="absolute inset-0 grid place-items-center px-6 text-center text-xl font-bold text-fg">
            {channel.name}
          </div>
        )}
        {channel.thumbUrl && (
          // Live frame preview: on hover only (desktop), never the default card image.
          <Image
            src={channel.thumbUrl}
            alt=""
            fill
            sizes="300px"
            loading="lazy"
            className="live-hover-frame object-cover"
          />
        )}
        <span className="absolute top-1.5 left-1.5">
          <LiveBadge />
        </span>
      </div>
      <p className="mt-1.5 flex items-center gap-1.5 truncate text-sm font-semibold text-fg">
        <span aria-hidden>{flag(channel.country)}</span>
        <span className="truncate">{channel.name}</span>
      </p>
    </Link>
  );
}
