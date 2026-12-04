import type { CardTitle } from "@/lib/card";
import { PosterCard } from "./PosterCard";

/** "Top 10" card: a large outlined rank number beside the poster (docs/ui-spec.md §3 Rows). */
export function Top10Card({ card, rank }: { card: CardTitle; rank: number }) {
  return (
    <div
      className="flex shrink-0 snap-start items-end"
      aria-label={`Number ${rank}: ${card.title}`}
    >
      <span
        aria-hidden
        className={`relative z-0 -mr-[0.12em] font-black leading-[0.8] text-bg select-none [paint-order:stroke] [-webkit-text-stroke:3px_var(--text-muted)] text-[clamp(5rem,13vw,11rem)] ${
          rank === 10 ? "tracking-[-0.12em]" : ""
        }`}
      >
        {rank}
      </span>
      {/* Poster a little narrower than normal so number + poster ≈ one card width. */}
      <div className="relative z-10 [--n:4.6] md:[--n:6] lg:[--n:7.5] xl:[--n:9]">
        <PosterCard card={card} />
      </div>
    </div>
  );
}
