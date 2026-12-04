"use client";

import { useRouter } from "next/navigation";

/** Netflix-style "Genres" dropdown next to the page title. */
export function GenreSelect({
  genres,
  value,
  hrefFor,
}: {
  genres: string[];
  value?: string;
  /** Pre-built URL per genre ("" = all genres). */
  hrefFor: Record<string, string>;
}) {
  const router = useRouter();
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">Genre</span>
      <select
        value={value ?? ""}
        onChange={(e) => router.push(hrefFor[e.target.value] ?? hrefFor[""])}
        className="appearance-none border border-fg bg-bg py-1.5 pr-9 pl-3 text-sm font-semibold text-fg hover:bg-hover"
      >
        <option value="">Genres</option>
        {genres.map((g) => (
          <option key={g} value={g}>
            {g}
          </option>
        ))}
      </select>
      <span aria-hidden className="pointer-events-none absolute right-3 text-xs text-fg">
        ▼
      </span>
    </label>
  );
}
