# NEXT_STEPS.md — Instructions from Maurice (read fully before continuing)

> **Claude Code:** after acting on any section, mark it **"✅ Done (commit <hash>)"** so completed instructions are never re-applied. Always re-read this file at the start of each phase.
>
> **Status at this version (4 Dec):** Sections 1–4 have already been applied, and Phase 3 is in progress. Do not redo them; just confirm they are still in effect and mark them ✅ if not already marked. **Act on Section 5 now.**

**First actions (for any new section):**
1. Read this whole file.
2. Keep `docs/ui-spec.md` in sync with Section 4 and any UI changes in later sections.
3. `CLAUDE.md` must contain under "How we work": *"All UI work must follow docs/ui-spec.md."*
4. Record decisions in `PROGRESS.md` (Decisions / Open issues).
5. Commit after each section is complete.

---

## 1. Phase 2 checkpoint decisions — ✅ Done (in effect; recorded in PROGRESS.md, commit c6e86d8)

| Topic | Decision |
|---|---|
| Catalog file (`data/catalog.db`, 56 MB) | Keep it **local and out of git** for now. Hosting is decided at Phase 10 (leaning towards Turso free tier, see Section 2). |
| Classic TV episode grouping (12 of 471 grouped) | **Defer to Phase 9** (polish). Log it as an open issue. |
| Uncertain matches (2,218 in `data/match-review.json`) | Leave unmerged. Review in Phase 9. |
| Your third question (cut off in your Phase 2 report) | Repeat it briefly in your next report. |
| Sports channels | Still deferred. Sports rows may stay empty; hide empty rows in the UI. |

## 2. Standing rule — database efficiency (for Phase 10, Turso free tier) — ✅ Done (commit 239f821; standing rule, still in effect)

The free tier allows about 500M row reads per month, and a full-table scan reads all ~55,000 rows. From now on:
- Every catalog query must use an index, or SQLite FTS5 for search. **No full-table scans on page load.**
- Pre-compute home-page rows and row pools at ingestion time rather than computing them per request.
- In development, log rows read per query so heavy queries are visible.

## 3. Working setup — ✅ In effect (CLAUDE.md rule 9, commit 239f821)

- Maurice runs `npm run dev` himself in a separate terminal. **Do not start another dev server.** After each phase, tell him which URLs to open.
- Keep checkpoint reports short: a summary table, the acceptance results, a visual-check line, and any decisions needed.

---

## 4. UI/UX SPEC (mirrored in docs/ui-spec.md) — ✅ Done (docs/ui-spec.md synced, commit f51679a)

**Principle:** the interface must look and behave like Netflix (layout, scrolling, posters, interactions, motion). **Only the colour palette changes**, taken from the "Positivus" design. Do not use Netflix's logo, name or proprietary font.

### 4.1 Colour tokens (Tailwind theme + CSS variables)
| Token | Value | Use |
|---|---|---|
| `--bg` | `#191A23` | Page background (replaces Netflix black) |
| `--bg-elevated` | `#22232E` | Cards, modals, menus |
| `--bg-hover` | `#2F3040` | Hovered cards and rows |
| `--border` | `#3A3B47` | Dividers, outlines |
| `--text` | `#F3F3F3` | Primary text |
| `--text-muted` | `#9A9BA3` | Secondary text, inactive nav |
| `--accent` | `#B9FF66` | Replaces Netflix red: logo, Play button, progress bars, active nav, focus rings, "Free" badge, selected states |
| `--accent-hover` | `#A6EB52` | Hover state for accent |
| `--on-accent` | `#191A23` | **Always dark text on lime — never white on lime** |
| `--danger` | `#FF5C5C` | Errors only; also the "LIVE" dot |

Rules: lime is for emphasis only, never large background areas. Every text/background pair must meet WCAG AA contrast.

### 4.2 Typography
- Inter (via `next/font`).
- Netflix-like hierarchy: hero title 40–56px bold (clamped to 2 lines); row titles 18–20px semibold; card meta 12–13px.
- Logo wordmark "OKEYOFLIX" in `--accent`, uppercase, letter-spaced.

### 4.3 Netflix behaviours to replicate

**Navigation**
- Top nav transparent over the hero, fading to solid `--bg` after scrolling about 80px, with a dark top gradient scrim so links stay readable over images.
- Links: Home, **Free**, Series, Movies, Documentaries, Live TV, Sports, My List. A search icon expands into an input. The profile avatar has a dropdown (switch profile, manage profiles, "Free only" toggle).
- Mobile: bottom tab bar (Home, Free, Search, Live TV, My List).

**Profile picker ("Who's watching?")**
- Centred grid of large square avatars: Maurice, RGee, Explore. Hover: lime border and slight scale.

**Hero / billboard**
- Full-bleed backdrop with a bottom fade into `--bg`; title, 2–3 line synopsis, badges (HD, year, rating, Free or provider).
- Buttons: **Play** (lime, dark text) for free titles or **Where to watch** for paid titles, plus **More info** (grey).
- After about 3 s, autoplay the trailer **muted** if one is available, with a mute toggle at the bottom-right of the hero. Pause when scrolled out of view.
- Full layout details: Section 5.5.

**Rows**
- Horizontal rows of posters (2:3) for movies and series; 16:9 thumbnails for Continue Watching and Live TV.
- Size: about 7–8 posters per row at 1440px, 6 at 1024px, 3 at 375px.
- Desktop: rows page left/right with chevrons that appear on hover, plus page-indicator dashes top-right. Leave a partly visible card at the edge as a scroll hint.
- Mobile: native swipe with scroll-snap.
- Hover (desktop, about 400 ms delay): the card enlarges (about 1.4x) into a preview panel with backdrop, primary action (Play or Where to watch), **+ My List**, **thumbs-up**, expand (opens the modal), and meta (match %, length, quality, genres). The first and last visible cards expand inwards so they don't overflow the screen.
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
- No layout shift (CLS about 0): reserve space for images, the hero and rows before they load.

**Accessibility**
- Full keyboard navigation: arrow keys within rows, Enter to open, Esc to close modals.
- Visible lime focus ring.
- Reduced-motion support: no autoplay, no scaling.

### 4.4 Responsive targets
Must work at 375px, 768px and 1440px widths.

### 4.5 Out of scope for now
Sports content (deferred), accounts/sync (Phase 11), classic TV grouping fixes (Phase 9).

### 4.6 Phase 3 deliverable order
1. A dev-only `/design` route showing all colour tokens, buttons, badges, a poster card in its default / hover / focus states, and one sample row using real catalog data.
2. Maurice approves the look at `http://localhost:3000/design`.
3. Then the rest of Phase 3 (app shell, nav, profile picker, footer, 404, skeletons) using these tokens.

---

## 5. Update — 4 Dec (Phase 3 feedback) — ✅ Done (commit f51679a)

> 5.1 note: Playwright MCP wasn't available in Claude's session, so visual checks used headless Chrome via the DevTools protocol (same screenshots: 375/768/1024/1440, plus a trailer shot ~8 s after load). Open items are logged in PROGRESS.md.

### 5.1 Visual self-checking (Playwright MCP is installed)
- After every UI change, use the Playwright MCP browser to open http://localhost:3000 (Maurice's dev server is already running; do not start another), take screenshots at 1440px and 375px widths, and check them against `docs/ui-spec.md` before reporting.
- Check the browser console and the Next.js error overlay. The "1 Issue" badge shown in dev must be fixed. **Zero console errors** is an acceptance criterion for every phase.
- Include a one-line visual check result in each report ("Checked at 1440/375: OK" or the issues).

### 5.2 New "Free" tab — everything playable in-site
- Add **Free** to the main nav, right after Home (and to the mobile bottom bar).
- `/free` shows ALL titles with a youtube or archive source (about 40,000), any genre or kind.
- Layout: Netflix-style rows by genre at the top (Free Documentaries, Free Movies, Free Series, Free Classics, Free Thrillers, Free Romance, Free Comedy, Free Sci-Fi, Free Nature, Free History, etc.), then a full browsable grid with filter chips (genre, kind, decade, length, HD only) and infinite scroll.
- Add a global **"Free only"** toggle in the profile menu. When ON, every page and row shows only playable titles. Remember it per profile (localStorage).
- Home pages: each profile's home must lead with FREE content. Put at least 2 free rows near the top matching that profile's tastes:
  - Maurice: Free Thrillers & Mysteries, Free Documentaries
  - RGee: Free Romance & Drama, Free Teen & Coming-of-age
  - Explore: Free Picks
  Catalog-only (paid) rows come after.

### 5.3 Fresh home screen on every refresh
- The hero title and the titles inside every row must change on each page load or refresh.
- How: at ingestion, pre-compute a POOL of about 200 high-quality titles per row (stored and indexed). On each request, randomly sample about 40 from the pool, weighted towards higher rating, popularity and HD. Shuffle the row ORDER slightly too (keep each profile's first 2 rows fixed).
- Hero: pick a random title from a "hero pool" (good backdrop, preferably free and HD, with a trailer).
- Keep STABLE (no shuffling): Continue Watching, My List, Top 10.
- Avoid repeats: don't show the same title in more than one row on the same page, and keep the last ~3 hero picks per profile in localStorage so they don't repeat immediately.
- Must respect the database rule in Section 2 (indexed pool lookups, no full-table scans).

### 5.4 Fixes from screenshots — layout, sizing and taste accuracy
- Poster size: currently far too large (about 6 per row at 1440px). Use about 7–8 per row at 1440px, 6 at 1024px, 3 at 375px.
- Taste accuracy (RGee):
  - **Teen Movies & Series** must actually be teen/high-school/coming-of-age titles. Require teen keywords (teenager, high school, coming of age, teen drama, teen romance) and exclude titles without them. *ER*, *Lost* and *Hawaii Five-0* must not appear there.
  - **Soapy Dramas:** prioritise soap / romance-drama / family-drama keywords; exclude fantasy and sci-fi (*The Magicians* must not appear).
- Language: by default prefer English-language titles, or titles with a Kenya provider, in profile taste rows. Obscure foreign soaps (e.g. *Goede Tijden*) should only appear in Explore's language rows (K-Dramas, Anime, etc.).
- Re-run only the row-building step of ingestion (not the full ~4-hour ingest) to apply these changes.

### 5.5 Hero banner fixes
- **Full-bleed:** the trailer/backdrop currently renders as a small box (~375x170) in the top-left. It must be 100% width, about 56.25vw tall (capped at ~85vh), object-fit: cover, behind the hero text. The YouTube trailer iframe must be scaled to cover the area, with no black bars and pointer-events: none.
- **No overlap with nav:** the hero title currently prints over the logo and nav links. Hero content must sit below the nav, positioned in the lower-left third, like Netflix. Clamp the title to 2 lines, using a smaller font for long titles.
- **Scrims:** a top gradient (dark to transparent, ~120px) under the nav, plus left and bottom gradients behind the hero text so text stays readable over any image.
- **No layout shift:** reserve the hero's height before the backdrop or trailer loads. The backdrop image shows first, then the trailer cross-fades in over it. (Content currently jumps ~15px when the trailer loads.)
- **Mute/unmute button:** bottom-right of the hero, beside an age/rating chip, like Netflix (currently top-left, overlapping the logo).
- **Hero choice:** prefer FREE and HD titles (per 5.2); a catalog-only title may appear at most 1 in 4 loads.
- **Hover preview card:** add the missing **+ My List** and **thumbs-up** buttons. Primary action = **Play** (lime) for free titles, **Where to watch** for paid ones.

### 5.6 Acceptance for Section 5
- Playwright screenshots at 1440px and 375px, plus one taken ~5 s after load (trailer playing), all matching the spec.
- Zero console errors; no Next.js error badge.
- Refreshing the home page 3 times shows a different hero and different row contents each time (except stable rows).
- `/free` loads, filters work, and infinite scroll reaches beyond 1,000 titles without slowing down.
- RGee's Teen row contains no adult procedurals; Soapy Dramas contains no fantasy/sci-fi.

**Report back** with a short summary table, the acceptance results, a visual-check line, and the URLs to open. Then wait.
