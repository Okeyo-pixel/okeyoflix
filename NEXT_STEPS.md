# NEXT_STEPS.md — Instructions from Maurice (read fully before continuing)

Claude Code: after acting on any section, mark it "? Done (commit <hash>)" so completed
instructions are never re-applied. Always re-read this file at the start of each phase.

This file contains Maurice's answers to the Phase 2 checkpoint, standing rules for later phases, and the UI/UX spec for Phase 3 onwards.

**First actions:**

1. Read this whole file.
2. Copy Section 4 (UI/UX spec) into `docs/ui-spec.md`.
3. Add a line to `CLAUDE.md` under "How we work": _"All UI work must follow docs/ui-spec.md."_
4. Record the decisions in Sections 1–3 in `PROGRESS.md` (Decisions / Open issues).
5. Commit, then begin **Phase 3** following the deliverable order in Section 4.6.

---

## 1. Phase 2 checkpoint decisions

| Topic                                                 | Decision                                                                                                                   |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Catalog file (`data/catalog.db`, 56 MB)               | Keep it **local and out of git** for now. Hosting is decided at Phase 10 (leaning towards Turso free tier, see Section 2). |
| Classic TV episode grouping (12 of 471 grouped)       | **Defer to Phase 9** (polish). Log it as an open issue.                                                                    |
| Uncertain matches (2,218 in `data/match-review.json`) | Leave unmerged. Review in Phase 9.                                                                                         |
| Your third question (cut off in your last report)     | Repeat it briefly in your next report.                                                                                     |
| Sports channels                                       | Still deferred. Sports rows may stay empty; hide empty rows in the UI.                                                     |

## 2. Standing rule — database efficiency (for Phase 10, Turso free tier)

The free tier allows about 500M row reads per month, and a full-table scan reads all ~55,000 rows. From now on:

- Every catalog query must use an index, or SQLite FTS5 for search. **No full-table scans on page load.**
- Pre-compute home-page rows at ingestion time rather than computing them per request.
- In development, log rows read per query so heavy queries are visible.

## 3. Working setup

- Maurice runs `npm run dev` himself in a separate terminal. **Do not start another dev server.** After each phase, tell him which URLs to open (e.g. `http://localhost:3000/design`).
- Keep checkpoint reports short: a summary table, the acceptance results, and any decisions needed.

---

## 4. UI/UX SPEC (copy into docs/ui-spec.md)

**Principle:** the interface must look and behave like Netflix (layout, scrolling, posters, interactions, motion). **Only the colour palette changes**, taken from the "Positivus" design. Do not use Netflix's logo, name or proprietary font.

### 4.1 Colour tokens (Tailwind theme + CSS variables)

| Token            | Value     | Use                                                                                                            |
| ---------------- | --------- | -------------------------------------------------------------------------------------------------------------- |
| `--bg`           | `#191A23` | Page background (replaces Netflix black)                                                                       |
| `--bg-elevated`  | `#22232E` | Cards, modals, menus                                                                                           |
| `--bg-hover`     | `#2F3040` | Hovered cards and rows                                                                                         |
| `--border`       | `#3A3B47` | Dividers, outlines                                                                                             |
| `--text`         | `#F3F3F3` | Primary text                                                                                                   |
| `--text-muted`   | `#9A9BA3` | Secondary text, inactive nav                                                                                   |
| `--accent`       | `#B9FF66` | Replaces Netflix red: logo, Play button, progress bars, active nav, focus rings, "Free" badge, selected states |
| `--accent-hover` | `#A6EB52` | Hover state for accent                                                                                         |
| `--on-accent`    | `#191A23` | **Always dark text on lime — never white on lime**                                                             |
| `--danger`       | `#FF5C5C` | Errors only; also the "LIVE" dot                                                                               |

Rules: lime is for emphasis only, never large background areas. Every text/background pair must meet WCAG AA contrast.

### 4.2 Typography

- Inter (via `next/font`).
- Netflix-like hierarchy: hero title 40–56px bold; row titles 18–20px semibold; card meta 12–13px.
- Logo wordmark "OKEYOFLIX" in `--accent`, uppercase, letter-spaced.

### 4.3 Netflix behaviours to replicate

**Navigation**

- Top nav transparent over the hero, fading to solid `--bg` after scrolling about 80px.
- Links: Home, Series, Movies, Documentaries, Live TV, Sports, My List. A search icon expands into an input. The profile avatar has a dropdown (switch profile, manage profiles).
- Mobile: bottom tab bar (Home, Search, Live TV, My List, Profile).

**Profile picker ("Who's watching?")**

- Centred grid of large square avatars: Maurice, RGee, Explore. Hover: lime border and slight scale.

**Hero / billboard**

- Full-bleed backdrop with a bottom fade into `--bg`; title, 2–3 line synopsis, badges (HD, year, rating, Free or provider).
- Buttons: **Play** (lime, dark text) and **More info** (grey).
- After about 3 s, autoplay the trailer **muted** if one is available, with a mute toggle. Pause when scrolled out of view.

**Rows**

- Horizontal rows of posters (2:3) for movies and series; 16:9 thumbnails for Continue Watching and Live TV.
- Desktop: rows page left/right with chevrons that appear on hover, plus page-indicator dashes top-right. Leave a partly visible card at the edge as a scroll hint.
- Mobile: native swipe with scroll-snap.
- Hover (desktop, about 400 ms delay): the card enlarges (about 1.4x) into a preview panel with backdrop, Play, + My List, thumbs-up, expand (opens the modal), and meta (match %, length, quality, genres). The first and last visible cards expand inwards so they don't overflow the screen.
- A "Top 10 today" row with large outlined numbers beside posters.
- Continue Watching: thin lime progress bar under each thumbnail.
- Badges: "Free" (lime) for playable titles; provider name (e.g. Netflix) for catalog-only; "LIVE" with a red dot for live channels; "HD" chip.
- Hide any row that has no titles.

**Title detail**

- Opens as a large centred **modal** over the page (like Netflix), with its own URL (`/title/[slug]`) so links and refresh work.
- Contents: backdrop or trailer header; Play or Where to watch; + My List; synopsis; cast; genres; "Episodes" with a season dropdown for series; "More like this" grid; "About" section.

**Player**

- Full-screen black player; controls auto-hide after 3 s; lime scrubber; back arrow; title; next episode; quality badge; a "Playing backup source" note when falling back.
- "Next episode" countdown at the end of series episodes. "Skip intro" is not required.

**Browse and search**

- Genre pages with a genre dropdown in the header, like Netflix. Filter chips: decade, length, HD only, Free to watch.
- Search: the results grid updates as you type; the empty state suggests popular titles.

**Motion and loading**

- Card hover 200–300 ms ease-out; modal fade and scale.
- Skeleton shimmer posters while loading; lazy-load rows as they scroll into view; images with blur placeholders.

**Accessibility**

- Full keyboard navigation: arrow keys within rows, Enter to open, Esc to close modals.
- Visible lime focus ring.
- Reduced-motion support: no autoplay, no scaling.

### 4.4 Responsive targets

Must work at 375px, 768px and 1440px widths.

### 4.5 Out of scope for now

Sports content (deferred), accounts/sync (Phase 11), classic TV grouping fixes (Phase 9).

### 4.6 Phase 3 deliverable order

1. **First**, build a dev-only `/design` route showing all colour tokens, buttons, badges, a poster card in its default / hover / focus states, and one sample row using real catalog data.
2. **Stop** and tell Maurice to open `http://localhost:3000/design`. Wait for his approval of the look.
3. Only after approval, build the rest of Phase 3 (app shell, nav, profile picker, footer, 404, skeletons) using these tokens.
