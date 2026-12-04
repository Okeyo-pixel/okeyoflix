import Link from "next/link";
import { PosterCard } from "@/components/cards/PosterCard";
import type { Paged } from "@/lib/catalog";
import type { CardTitle } from "@/lib/card";

/** Responsive poster grid with numbered pagination (covers the full result set). */
export function CardGrid({
  result,
  pageHref,
  empty,
}: {
  result: Paged<CardTitle>;
  pageHref: (page: number) => string;
  empty?: React.ReactNode;
}) {
  if (result.total === 0) {
    return (
      <div className="py-16 text-center text-muted">
        {empty ?? "Nothing matches these filters. Try removing one."}
      </div>
    );
  }
  const first = (result.page - 1) * result.pageSize + 1;
  const last = first + result.items.length - 1;
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        {first.toLocaleString()}–{last.toLocaleString()} of {result.total.toLocaleString()} titles
      </p>
      <ul className="grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
        {result.items.map((c, i) => (
          <li key={c.id}>
            <PosterCard card={c} fluid priority={result.page === 1 && i < 8} />
          </li>
        ))}
      </ul>
      <Pagination page={result.page} pageCount={result.pageCount} href={pageHref} />
    </div>
  );
}

function Pagination({
  page,
  pageCount,
  href,
}: {
  page: number;
  pageCount: number;
  href: (p: number) => string;
}) {
  if (pageCount <= 1) return null;
  const pages = [...new Set([1, page - 2, page - 1, page, page + 1, page + 2, pageCount])]
    .filter((p) => p >= 1 && p <= pageCount)
    .sort((a, b) => a - b);
  const btn = "grid h-9 min-w-9 place-items-center rounded-md px-2 text-sm font-semibold";
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-center gap-1 pt-4">
      {page > 1 && (
        <Link href={href(page - 1)} className={`${btn} text-fg hover:bg-hover`} rel="prev">
          ‹ Prev
        </Link>
      )}
      {pages.map((p, i) => (
        <span key={p} className="flex items-center gap-1">
          {i > 0 && p - pages[i - 1] > 1 && <span className="px-1 text-muted">…</span>}
          {p === page ? (
            <span aria-current="page" className={`${btn} bg-accent text-on-accent`}>
              {p}
            </span>
          ) : (
            <Link href={href(p)} className={`${btn} text-fg hover:bg-hover`}>
              {p}
            </Link>
          )}
        </span>
      ))}
      {page < pageCount && (
        <Link href={href(page + 1)} className={`${btn} text-fg hover:bg-hover`} rel="next">
          Next ›
        </Link>
      )}
    </nav>
  );
}
