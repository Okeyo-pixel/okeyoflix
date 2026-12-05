"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";

/**
 * Netflix row: horizontal list that pages with hover chevrons and shows page dashes on
 * desktop; native swipe with scroll-snap on touch. Arrow keys move between cards.
 * Card widths come from CSS vars set here (a partial card at the edge hints at more).
 */
export function Row({
  title,
  seeAllHref,
  children,
}: {
  title: string;
  seeAllHref?: string;
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const total = Math.max(1, Math.ceil((el.scrollWidth - 1) / el.clientWidth));
    setPages(total);
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setPage(atEnd ? total - 1 : Math.round(el.scrollLeft / el.clientWidth));
  }, []);

  useEffect(() => {
    measure();
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const go = (dir: 1 | -1) => {
    const el = scroller.current;
    if (!el) return;
    // Page by the fully visible width (keeps the partially visible card as the next first card).
    const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
    el.scrollBy({ left: dir * (el.clientWidth - 2 * pad), behavior: "smooth" });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const cards = Array.from(scroller.current?.querySelectorAll<HTMLElement>("[data-card]") ?? []);
    const i = cards.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const next = cards[i + (e.key === "ArrowRight" ? 1 : -1)];
    if (next) {
      e.preventDefault();
      next.focus();
      next.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    }
  };

  const chevron =
    "absolute inset-y-0 z-10 hidden w-[var(--pad)] items-center justify-center bg-bg/60 text-fg opacity-0 transition-opacity duration-200 group-hover/row:opacity-100 hover:bg-bg/80 focus-visible:opacity-100 md:flex [&_svg]:size-8 hover:[&_svg]:scale-125 [&_svg]:transition-transform";

  return (
    <section
      data-row
      aria-label={title}
      className="group/row relative py-2 [contain-intrinsic-size:auto_320px] [content-visibility:auto] [--n-wide:1.6] [--n:3.2] [--pad:1rem] md:[--n-wide:2.6] md:[--n:4.6] md:[--pad:3rem] lg:[--n-wide:3.6] lg:[--n:6.2] xl:[--n-wide:4.6] xl:[--n:7.5]"
    >
      <div className="mb-2 flex items-end justify-between px-[var(--pad)]">
        <h2 className="text-lg font-semibold text-fg md:text-xl">
          {seeAllHref ? (
            <Link href={seeAllHref} className="group/title inline-flex items-baseline gap-2">
              {title}
              <span className="text-xs font-semibold text-accent opacity-0 transition-opacity group-hover/title:opacity-100 group-focus-visible/title:opacity-100">
                Explore all ›
              </span>
            </Link>
          ) : (
            title
          )}
        </h2>
        {pages > 1 && (
          <div
            className="hidden gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100 md:flex"
            aria-hidden
          >
            {Array.from({ length: pages }, (_, i) => (
              <span key={i} className={`h-0.5 w-3 ${i === page ? "bg-fg" : "bg-line"}`} />
            ))}
          </div>
        )}
      </div>
      <div className="relative">
        {page > 0 && (
          <button
            type="button"
            aria-label={`Previous ${title}`}
            onClick={() => go(-1)}
            className={`${chevron} left-0 rounded-r-md`}
          >
            <ChevronLeftIcon />
          </button>
        )}
        <div
          ref={scroller}
          data-row-scroller
          onScroll={measure}
          onKeyDown={onKeyDown}
          className="no-scrollbar flex snap-x snap-mandatory scroll-px-[var(--pad)] gap-2 overflow-x-auto px-[var(--pad)] md:snap-none"
        >
          {children}
        </div>
        {page < pages - 1 && (
          <button
            type="button"
            aria-label={`Next ${title}`}
            onClick={() => go(1)}
            className={`${chevron} right-0 rounded-l-md`}
          >
            <ChevronRightIcon />
          </button>
        )}
      </div>
    </section>
  );
}
