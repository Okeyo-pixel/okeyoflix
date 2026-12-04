# BUILD_PLAN.md — Step-by-Step Build Plan

Work through these phases **in order**, one at a time, following the rules in `CLAUDE.md`. Each phase ends with a checkpoint: verify, update `PROGRESS.md`, commit, report, and wait for "continue".

Working name: **OkeyoFlix** (Maurice may rename it; keep the name in one config constant so it's easy to change).

---

## Viewer profiles and tastes

There are two profiles. Each gets its own home-page rows.

### Profile 1 — Maurice

| Taste                                       | How to find it (TMDB)                                                                                                                                                   | Seed titles to resolve via TMDB search                                       |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Psychological thrillers                     | Movies: Thriller (53) + Mystery (9648); TV: Mystery (9648) + Crime (80) / Drama (18); plus TMDB keyword "psychological thriller" (look up its ID via `/search/keyword`) | Gone Girl, Shutter Island, Prisoners, Mindhunter, You                        |
| Epic fantasy / political drama ("GOT-type") | TV: Sci-Fi & Fantasy (10765) + Drama (18) / War & Politics (10768); keywords like "medieval", "political intrigue", "kingdom"                                           | Game of Thrones, House of the Dragon, The Witcher, Vikings, The Last Kingdom |
| Mind-bending sci-fi mysteries ("Dark-type") | TV: Mystery (9648) + Sci-Fi & Fantasy (10765); keywords like "time travel", "time loop", "parallel world"                                                               | Dark, 1899, Severance, Stranger Things, Westworld                            |
| Documentaries                               | Movies/TV: Documentary (99); plus all playable doc sources below                                                                                                        | —                                                                            |

### Profile 2 — Girlfriend (display name set in config; Maurice will supply it)

| Taste                | How to find it (TMDB)                                                                                              | Seed titles to resolve via TMDB search                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Soapy dramas         | TV: Soap (10766), Drama (18) + Romance (10749 for movies); keywords like "family drama", "love triangle", "secret" | Grey's Anatomy, Gossip Girl, Bridgerton, Riverdale, Virgin River                                 |
| Teen movies & series | Movies: Romance (10749) / Comedy (35) / Drama (18) with keywords "teenager", "high school", "coming of age"        | To All the Boys I've Loved Before, The Kissing Booth, Mean Girls, Never Have I Ever, Outer Banks |

Use TMDB `/discover`, plus `/recommendations` and `/similar` from the seed titles, to fill each row. Seed-title IDs must be resolved by search at ingestion time — do not hard-code guessed IDs.

### Shared rows (both profiles)

Trending this week, Free to watch now, Documentaries, Continue watching, My list.

---

## Phase 0 — Environment and project setup

**Goal:** a clean, running Next.js project with tooling and secrets in place.

Tasks:

- [ ] Check Node (LTS, ≥ 20) and npm versions; report them.
- [ ] Create the Next.js app (TypeScript, Tailwind, App Router, ESLint, `src/` dir).
- [ ] Add scripts: `lint`, `typecheck` (`tsc --noEmit`), `build`, `dev`, `ingest`.
- [ ] Add Prettier and format the codebase.
- [ ] `git init`, `.gitignore` (including `.env*.local`), first commit.
- [ ] Create `.env.example` with: `TMDB_API_READ_TOKEN`, `YOUTUBE_API_KEY`, `NEXT_PUBLIC_SITE_NAME`, `WATCH_REGION=KE`.
- [ ] Create `PROGRESS.md` with sections: Current phase, Completed, Decisions, Open issues.
- [ ] Tell Maurice exactly how to get a free TMDB API read token (themoviedb.org → Settings → API) and a free YouTube Data API v3 key (Google Cloud Console), and wait for him to add them to `.env.local`.
- [ ] Write a tiny `scripts/check-keys.ts` that calls each API once and reports OK/FAIL.

Acceptance:

- `npm run dev` serves the default page; lint, typecheck and build pass.
- `npm run check-keys` reports OK for TMDB and YouTube.

---

## Phase 1 — Data model and architecture

**Goal:** agree on types and folder structure before writing features.

Tasks:

- [ ] Define TypeScript types in `src/lib/types.ts`:
  - `Title` — id, slug, kind (`movie` | `series`), title, year, overview, posterUrl, backdropUrl, genres, runtime / seasons, rating, tmdbId?, source.
  - `PlaybackSource` — `{ type: 'archive', identifier, fileUrl }` | `{ type: 'youtube', videoId }` | `{ type: 'external' }` (catalog-only).
  - `WatchProvider` — name, logoUrl, link, kind (`flatrate` | `rent` | `buy` | `free` | `ads`).
  - `Row` — id, label, profile (`maurice` | `partner` | `shared`), titleIds.
  - `Profile` — id, displayName, avatar, tastes.
  - `WatchState` — titleId, positionSeconds, durationSeconds, updatedAt; plus watchlist entries.
- [ ] Propose the folder structure (pages, components, lib, scripts, data) and write it into `PROGRESS.md` under Decisions.
- [ ] Put profile and taste definitions (the tables above) in `src/config/profiles.ts`.
- [ ] Write a short architecture diagram (Mermaid) in `docs/architecture.md`: ingestion scripts → `/data/*.json` → Next.js server components → client player.

Acceptance:

- Types compile; `profiles.ts` contains both profiles and all taste rows.
- Maurice has reviewed and approved the data model (**stop and ask before proceeding**).

---

## Phase 2 — Content ingestion scripts

**Goal:** build the catalog as local JSON from legal sources.

Tasks:

- [ ] `scripts/ingest-archive.ts` — Internet Archive Advanced Search API (`mediatype:movies`), with queries for: documentaries, nature, science, history, space, public-domain feature films, film noir, classic thrillers/suspense, classic romance/melodrama. For each item, fetch metadata to find a playable MP4 file; skip items with no playable file or unclear licensing.
- [ ] `scripts/ingest-youtube.ts` — read `data/youtube-sources.json` (a curated list of official channels/playlists that publish full documentaries and allow embedding, e.g. DW Documentary). Pull videos ≥ 20 minutes via the YouTube Data API; store videoId, title, description, duration, thumbnail. Respect API quota and cache results.
- [ ] `scripts/ingest-tmdb.ts` — for each taste row in `profiles.ts`: run `/discover` with the listed genres and keywords, add `/recommendations` + `/similar` from the resolved seed titles, de-duplicate, and keep the top ~40 per row. Fetch watch providers for region `KE` for every catalog-only title.
- [ ] Match Archive titles to TMDB where possible (title + year) to enrich posters and metadata.
- [ ] `scripts/ingest.ts` runs all three in order and writes `data/titles.json`, `data/rows.json`, `data/providers.json`.
- [ ] Log a summary: counts per source, per row, items skipped and why.
- [ ] Draft the initial `data/youtube-sources.json` with ~15 official documentary channels and playlists, and ask Maurice to approve or edit the list.

Acceptance:

- `npm run ingest` completes without crashing and is safe to re-run (idempotent).
- At least 200 playable documentaries and at least 30 titles in every taste row.
- No item with `PlaybackSource.type` of `archive` or `youtube` comes from a non-approved source.

---

## Phase 3 — App shell and profile picker

**Goal:** the Netflix feel, with no content yet.

Tasks:

- [ ] Global layout: dark theme, top nav (logo, Home, Series, Movies, Documentaries, My List, Search, profile avatar).
- [ ] `/` shows a "Who's watching?" profile picker with two profiles; the choice is saved in localStorage, and the avatar menu allows switching.
- [ ] Responsive nav (hamburger menu on mobile).
- [ ] Footer with TMDB and JustWatch attribution and a short "About the content" note explaining what plays in-site vs. what links out.
- [ ] Loading skeletons and a friendly 404 page.

Acceptance:

- Profile choice persists across reloads; switching works.
- Layout works at 375px, 768px and 1440px.

---

## Phase 4 — Home page rows

**Goal:** personalised home pages.

Tasks:

- [ ] Hero banner: a featured title for the active profile (backdrop, title, overview, Play or Where-to-watch button, More info).
- [ ] Horizontal scrolling rows with poster cards (hover/focus enlarge; keyboard and touch-swipe friendly).
- [ ] Row order per profile: that profile's taste rows first, then shared rows.
- [ ] Badge on each card: **Free** (plays here) or the provider logo (e.g. Netflix).
- [ ] Separate Series / Movies / Documentaries pages that reuse the row components.

Acceptance:

- Maurice's home leads with Psychological Thrillers, Epic Fantasy, Mind-Bending Mysteries, Documentaries.
- The partner's home leads with Soapy Dramas and Teen Movies & Series.
- No layout shift as images load; Lighthouse performance ≥ 85 on mobile.

---

## Phase 5 — Title detail page

**Goal:** a "More info" page for every title.

Tasks:

- [ ] `/title/[slug]`: backdrop, poster, year, runtime or seasons, genres, rating, overview, cast (TMDB), trailer (official YouTube trailer if TMDB has one).
- [ ] If playable: a big **Play** button.
- [ ] If catalog-only: a **Where to watch in Kenya** panel with provider logos and links, grouped by subscription / rent / buy / free.
- [ ] "More like this" row.
- [ ] Add to / remove from My List.
- [ ] Static generation for catalog pages with sensible revalidation.

Acceptance:

- Every title in `titles.json` has a working detail page.
- Catalog-only titles never show a Play button for the full content.

---

## Phase 6 — Video player

**Goal:** smooth playback for both playable sources.

Tasks:

- [ ] `/watch/[slug]`: full-screen-friendly player page.
- [ ] Archive source: HTML5 `<video>` with the direct MP4 (or hls.js if an HLS stream is available).
- [ ] YouTube source: official iframe embed via the IFrame Player API so progress can be tracked.
- [ ] Save progress every ~10 s and on pause or exit; resume prompt ("Resume from 12:34?").
- [ ] Graceful error state if a source fails ("This video is unavailable — back to title").
- [ ] Keyboard shortcuts: space (play/pause), ← / → (seek), F (fullscreen).

Acceptance:

- Both source types play on desktop Chrome and mobile Safari/Chrome.
- Progress resumes correctly after a reload.

---

## Phase 7 — Search and browse

**Goal:** find anything fast.

Tasks:

- [ ] `/search` with instant results (client-side index over `titles.json`, e.g. Fuse.js).
- [ ] Filters: kind (movie / series / documentary), genre, decade, **Free to watch only**, provider.
- [ ] Browse-by-genre pages.
- [ ] Empty states and "did you mean" for no results.

Acceptance:

- Search returns results in < 100 ms locally for the full catalog.
- Filters combine correctly.

---

## Phase 8 — My List and Continue Watching

**Goal:** a personal watch history per profile.

Tasks:

- [ ] Watchlist and watch progress stored in localStorage, namespaced per profile.
- [ ] "Continue watching" row (sorted by most recent, hides items > 95% watched).
- [ ] "My List" page.
- [ ] Manual "I've watched this" toggle for catalog-only titles (watched on Netflix, etc.).
- [ ] Export/import list as JSON (simple backup).

Acceptance:

- The two profiles' lists and progress are completely separate.
- Data survives reloads and browser restarts.

---

## Phase 9 — Polish, QA and legal page

**Goal:** production quality.

Tasks:

- [ ] Accessibility pass: focus states, alt text, aria labels on controls, colour contrast.
- [ ] SEO basics: metadata per page, Open Graph images, `robots.txt`, sitemap.
- [ ] `/about` page: what the site is, content sources and licensing, attributions, contact.
- [ ] Performance: image sizes, lazy rows, bundle check.
- [ ] Error boundaries on every route.
- [ ] Full manual QA checklist in `docs/qa-checklist.md`; run it and report results.

Acceptance:

- Lighthouse ≥ 90 for accessibility and best practices; ≥ 85 for performance on mobile.
- Every QA checklist item passes, or is logged as an open issue.

---

## Phase 10 — Deploy to watch.mauriceokeyo.com

**Goal:** live on the internet.

Tasks:

- [ ] Push to a GitHub repo (ask Maurice for the name and whether it should be private).
- [ ] Walk Maurice through importing the repo into Vercel and adding the environment variables.
- [ ] Set up scheduled re-ingestion (Vercel Cron or a GitHub Action, weekly) so the catalog stays fresh.
- [ ] Give Maurice the exact DNS record to add at his domain registrar for the subdomain (CNAME → Vercel), then verify HTTPS works.
- [ ] Post-deploy smoke test on the live URL (home, a detail page, both player types, search).

Acceptance:

- The site loads over HTTPS at the chosen subdomain.
- Weekly catalog refresh is scheduled and has run once successfully.

---

## Phase 11 (optional, later) — Accounts and sync

Only if Maurice asks:

- Supabase (free tier): auth (magic link), and move watchlist and progress from localStorage to the database so they sync across devices.
- Optional "Request a title" form.
- Optional PWA install so it feels like an app on phones and TVs.
