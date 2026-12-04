import type { QualityLabel } from "@/lib/types";

const BASE =
  "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] leading-none font-bold";

/** Lime "Free": plays in-site. */
export function FreeBadge() {
  return <span className={`${BASE} bg-accent text-on-accent uppercase`}>Free</span>;
}

/** Catalog-only: the service it streams on in Kenya (e.g. "Netflix"). */
export function ProviderBadge({ name }: { name: string }) {
  return (
    <span
      title={name}
      // Block-level truncation (not BASE's inline-flex) so long names end in "…".
      className="block max-w-full min-w-0 truncate rounded border border-line bg-elevated px-1.5 py-0.5 text-[11px] leading-none font-bold text-fg"
    >
      {name}
    </span>
  );
}

/** Outlined quality chip (HD / SD). */
export function QualityBadge({ quality }: { quality: QualityLabel }) {
  return (
    <span
      className={`${BASE} border border-muted bg-bg/75 text-fg`}
      aria-label={`${quality} quality`}
    >
      {quality}
    </span>
  );
}

/** Red dot + LIVE: the one approved non-error use of red. */
export function LiveBadge() {
  return (
    <span className={`${BASE} bg-bg/80 text-fg uppercase`}>
      <span className="size-2 rounded-full bg-live motion-safe:animate-pulse" aria-hidden />
      Live
    </span>
  );
}

/** Small neutral meta pill (year, age, "New"). */
export function MetaBadge({ children }: { children: React.ReactNode }) {
  return <span className={`${BASE} bg-hover text-fg`}>{children}</span>;
}
