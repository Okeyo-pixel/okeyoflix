import Link from "next/link";
import { DECADES, filterHref, lengthOptions, type Filters } from "@/lib/filters";
import type { TitleKind } from "@/lib/types";

const CHIP =
  "inline-flex shrink-0 items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors md:text-sm";
const ON = "border-accent bg-accent text-on-accent";
const OFF = "border-line text-fg hover:border-fg";

/** Filter chips: decade, length, HD only, Free to watch (docs/ui-spec.md §3 Browse). */
export function FilterChips({
  path,
  filters,
  kind,
  compact = false,
  freePage = false,
}: {
  path: string;
  filters: Filters;
  kind: TitleKind | null;
  /** Free page: everything is free already, so offer Movies / Series instead. */
  freePage?: boolean;
  /** Over a hero: hide the decade row. */
  compact?: boolean;
}) {
  const chip = (label: string, active: boolean, href: string) => (
    <Link
      key={label}
      href={href}
      // Links can't be "pressed": the active filter is the current view (WCAG / ARIA).
      aria-current={active ? "page" : undefined}
      scroll={false}
      className={`${CHIP} ${active ? ON : OFF}`}
    >
      {label}
    </Link>
  );
  return (
    <div className="space-y-2">
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {freePage
          ? (["movie", "series"] as const).map((k) =>
              chip(
                k === "movie" ? "Movies" : "Series",
                filters.kind === k,
                filterHref(path, filters, { kind: filters.kind === k ? undefined : k }),
              ),
            )
          : chip(
              "Free to watch",
              !!filters.free,
              filterHref(path, filters, { free: !filters.free }),
            )}
        {chip("HD only", !!filters.hd, filterHref(path, filters, { hd: !filters.hd }))}
        {lengthOptions(filters.kind ?? kind).map((o) =>
          chip(
            o.label,
            filters.length === o.value,
            filterHref(path, filters, { length: filters.length === o.value ? undefined : o.value }),
          ),
        )}
      </div>
      {!compact && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {DECADES.map((d) =>
            chip(
              d,
              filters.decade === d,
              filterHref(path, filters, { decade: filters.decade === d ? undefined : d }),
            ),
          )}
          {(filters.genre ||
            filters.kind ||
            filters.decade ||
            filters.length ||
            filters.hd ||
            filters.free) && (
            <Link
              href={path}
              scroll={false}
              className={`${CHIP} border-transparent text-muted underline hover:text-fg`}
            >
              Clear all
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
