import { PosterCard } from "@/components/cards/PosterCard";
import { Top10Card } from "@/components/cards/Top10Card";
import { getRowCards, type RowInfo } from "@/lib/catalog";
import { scopeToParam } from "@/lib/home";
import { LazyRow } from "./LazyRow";
import { Row } from "./Row";

/** How many rows are server-rendered; the rest load as they scroll into view. */
const EAGER_ROWS = 4;

/**
 * Renders a scope's rows: the first few on the server, the rest lazily. Optionally inserts a
 * "Top 10" row (outlined numbers) built from another row's first ten titles.
 */
export function RowList({
  scope,
  rows,
  top10,
}: {
  scope: string;
  rows: RowInfo[];
  top10?: { label: string; fromRowId: string; position: number };
}) {
  const seeAll = (r: RowInfo) => `/rows/${scopeToParam(scope)}/${encodeURIComponent(r.id)}`;
  const items: React.ReactNode[] = rows.map((r, i) => {
    if (i >= EAGER_ROWS) {
      return (
        <LazyRow key={r.id} scope={scope} rowId={r.id} title={r.label} seeAllHref={seeAll(r)} />
      );
    }
    const cards = getRowCards(scope, r.id, 0, 40);
    return (
      <Row key={r.id} title={r.label} seeAllHref={seeAll(r)}>
        {cards.map((c, j) => (
          <PosterCard key={c.id} card={c} priority={i === 0 && j < 6} />
        ))}
      </Row>
    );
  });
  if (top10) {
    const cards = getRowCards(scope, top10.fromRowId, 0, 10);
    if (cards.length === 10) {
      items.splice(
        Math.min(top10.position, items.length),
        0,
        <Row key="top-10" title={top10.label}>
          {cards.map((c, i) => (
            <Top10Card key={c.id} card={c} rank={i + 1} />
          ))}
        </Row>,
      );
    }
  }
  return <div className="relative z-10 space-y-6 md:space-y-8">{items}</div>;
}
