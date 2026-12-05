import Image from "next/image";
import Link from "next/link";
import { LiveBadge } from "@/components/ui/Badge";
import { flag, type LiveCardData } from "@/lib/live";

/** 16:9 Live TV card (docs/ui-spec.md: 16:9 thumbnail, "LIVE" with a red dot). */
export function LiveCard({ channel, active = false }: { channel: LiveCardData; active?: boolean }) {
  return (
    <Link
      href={`/live?c=${encodeURIComponent(channel.id)}`}
      scroll={false}
      aria-label={`Watch ${channel.name} live`}
      aria-current={active ? "true" : undefined}
      // Width 220–420px (inline, so it never depends on generated CSS: a missing width gave
      // the image a 0 height).
      style={{ width: "clamp(220px, 22vw + 8rem, 420px)" }}
      className={`group/card relative block shrink-0 snap-start overflow-hidden rounded-md bg-elevated ${
        active ? "ring-2 ring-accent" : "hover:ring-2 hover:ring-fg/60"
      }`}
    >
      <div className="relative" style={{ aspectRatio: "16 / 9" }}>
        {channel.thumbUrl ? (
          <Image
            src={channel.thumbUrl}
            alt=""
            fill
            sizes="(min-width: 1024px) 22vw, (min-width: 768px) 30vw, 70vw"
            className="object-cover transition-transform duration-300 group-hover/card:scale-105"
          />
        ) : (
          <div className="grid size-full place-items-center bg-hover text-2xl font-bold text-fg">
            {channel.name}
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
        <span className="absolute top-1.5 left-1.5">
          <LiveBadge />
        </span>
        <p className="absolute inset-x-2 bottom-2 flex items-center gap-1.5 truncate text-sm font-semibold text-fg">
          <span aria-hidden>{flag(channel.country)}</span>
          <span className="truncate">{channel.name}</span>
        </p>
      </div>
    </Link>
  );
}
