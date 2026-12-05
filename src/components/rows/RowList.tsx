import { PosterCard } from "@/components/cards/PosterCard";
import { Top10Card } from "@/components/cards/Top10Card";
import { isLandscapeRow } from "@/lib/card";
import { getCardsByIds } from "@/lib/catalog";
import { Fragment, type ReactNode } from "react";
import type { FeedRow } from "@/lib/feed";
import { scopeToParam } from "@/lib/home";
import { ROW_HEAD } from "@/config/rows";
import { LazyRow } from "./LazyRow";
import { Row } from "./Row";
import { RowTail } from "./RowTail";

/** How many rows are server-rendered; the rest load as they scroll into view. */
const EAGER_ROWS = 4;

/**
 * Renders a page's rows (already sampled for this request by buildFeed): the first few on the
 * server, the rest lazily from their chosen ids, so de-duplication holds across the page.
 */
export async function RowList({
  scope,
  feed,
  extra,
}: {
  scope: string;
  feed: FeedRow[];
  /** A non-catalog row (e.g. Live TV) shown before feed row `at`. */
  extra?: { at: number; node: ReactNode };
}) {
  const seeAll = (id: string) => `/rows/${scopeToParam(scope)}/${encodeURIComponent(id)}`;
  // Cards for the server-rendered rows (Top 10 and the first few), fetched in parallel.
  const eager = await Promise.all(
    feed.map((r, i) =>
      r.top10
        ? getCardsByIds(r.ids)
        : i < EAGER_ROWS
          ? getCardsByIds(r.ids.slice(0, ROW_HEAD))
          : null,
    ),
  );
  return (
    <div className="relative z-10 space-y-6 md:space-y-8">
      {feed.map((r, i) => {
        return (
          <Fragment key={r.info.id}>
            {extra?.at === i && extra.node}
            {renderRow(r, i)}
          </Fragment>
        );
      })}
      {extra && extra.at >= feed.length && extra.node}
    </div>
  );

  function renderRow(r: FeedRow, i: number): ReactNode {
    if (r.top10) {
      return (
        <Row key={r.info.id} title={r.info.label}>
          {(eager[i] ?? []).map((c, j) => (
            <Top10Card key={c.id} card={c} rank={j + 1} />
          ))}
        </Row>
      );
    }
    if (i >= EAGER_ROWS) {
      return (
        <LazyRow key={r.info.id} ids={r.ids} title={r.info.label} seeAllHref={seeAll(r.info.id)} />
      );
    }
    const cards = eager[i] ?? [];
    const wide = isLandscapeRow(cards);
    return (
      <Row key={r.info.id} title={r.info.label} seeAllHref={seeAll(r.info.id)}>
        {cards.map((c, j) => (
          <PosterCard key={c.id} card={c} wide={wide} priority={i < 2 && j < (i === 0 ? 6 : 3)} />
        ))}
        <RowTail ids={r.ids.slice(ROW_HEAD)} wide={wide} />
      </Row>
    );
  }
}
