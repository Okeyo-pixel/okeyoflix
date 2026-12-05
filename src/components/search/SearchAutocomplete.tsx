"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import type { Suggestion } from "@/lib/smart-search";

const DEBOUNCE_MS = 90;

/**
 * Nav search box with autocomplete (BUILD_PLAN Phase 7): ~6 suggestions (titles, people,
 * companies, services, channels, leagues) as you type. ARIA combobox: ↑/↓ move, Enter opens
 * the highlighted suggestion (or the full results page), Escape closes.
 */
export function SearchAutocomplete({
  q,
  setQ,
  onClose,
  inputRef,
  className,
}: {
  q: string;
  setQ: (q: string) => void;
  onClose: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  className?: string;
}) {
  const router = useRouter();
  const listId = useId();
  const [items, setItems] = useState<Suggestion[]>([]);
  const [shownFor, setShownFor] = useState("");
  const [active, setActive] = useState(-1);
  const [focused, setFocused] = useState(true);

  useEffect(() => {
    const query = q.trim();
    if (!query) return;
    const ctl = new AbortController();
    const t = window.setTimeout(async () => {
      try {
        const r = await fetch(`/api/autocomplete?q=${encodeURIComponent(query)}`, {
          signal: ctl.signal,
        });
        if (!r.ok) return;
        const data = (await r.json()) as { items: Suggestion[] };
        setItems(data.items);
        setShownFor(query);
        setActive(-1);
      } catch {
        // Aborted by the next keystroke, or offline: keep the last list.
      }
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(t);
      ctl.abort();
    };
  }, [q]);

  const open = focused && q.trim().length > 0 && shownFor.length > 0 && items.length > 0;
  const go = (href: string) => {
    setFocused(false);
    onClose();
    router.push(href);
  };
  const submit = () => {
    const query = q.trim();
    if (!query) return;
    if (open && active >= 0 && items[active]) go(items[active].href);
    else go(`/search?q=${encodeURIComponent(query)}`);
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-label="Search titles, people, services"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setFocused(true);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          // Let a click on a suggestion land first.
          window.setTimeout(() => setFocused(false), 150);
          if (!q) onClose();
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && open) {
            e.preventDefault();
            setActive((a) => (a + 1) % items.length);
          } else if (e.key === "ArrowUp" && open) {
            e.preventDefault();
            setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape") {
            if (open) setFocused(false);
            else onClose();
          }
        }}
        placeholder="Titles, people, services"
        className={className}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Suggestions"
          className="absolute top-full right-0 z-50 mt-2 w-80 overflow-hidden rounded-md border border-line bg-elevated py-1 shadow-2xl"
        >
          {items.map((s, i) => (
            <li
              key={s.href}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(s.href)}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-3 px-3 py-2 ${
                i === active ? "bg-hover" : ""
              }`}
            >
              <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-hover text-xs font-bold text-muted">
                {s.image ? (
                  <Image
                    src={s.image}
                    alt=""
                    width={36}
                    height={36}
                    className={
                      s.label === "Person"
                        ? "size-full object-cover"
                        : "size-full bg-white object-contain p-0.5"
                    }
                  />
                ) : (
                  <span aria-hidden>{s.label === "Title" ? "▶" : s.name.slice(0, 1)}</span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-fg">{s.name}</span>
                <span className="block truncate text-xs text-muted">
                  {s.label}
                  {s.sub ? ` · ${s.sub}` : ""}
                </span>
              </span>
            </li>
          ))}
          <li
            id={`${listId}-all`}
            role="option"
            aria-selected={false}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => go(`/search?q=${encodeURIComponent(q.trim())}`)}
            className="cursor-pointer border-t border-line px-3 py-2 text-sm text-accent hover:bg-hover"
          >
            All results for &ldquo;{q.trim()}&rdquo;
          </li>
        </ul>
      )}
    </div>
  );
}
