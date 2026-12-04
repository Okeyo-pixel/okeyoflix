# BUILD_PLAN.md — Step-by-Step Build Plan

Work through these phases **in order**, one at a time, following the rules in `CLAUDE.md`. Each phase ends with a checkpoint: verify, update `PROGRESS.md`, commit, report, and wait for "continue".

Working name: **OkeyoFlix** (Maurice may rename it; keep the name in one config constant so it's easy to change).

---

## Viewer profiles and tastes

There are three profiles. Each gets its own home-page rows. Rows are **rule-based** (see Phase 1 / `RowRule`): they are generated from the catalog by filters, not stored as fixed lists.

### Profile 1 — Maurice

| Taste                                       | How to find it (TMDB)                                                                               | Seed titles to resolve via TMDB search                                       |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Psychological thrillers                     | Movies: Thriller + Mystery; TV: Mystery + Crime; keyword "psychological thriller"                   | Gone Girl, Shutter Island, Prisoners, Mindhunter, You                        |
| Epic fantasy / political drama ("GOT-type") | TV: Sci-Fi & Fantasy + Drama / War & Politics; keywords "medieval", "political intrigue", "kingdom" | Game of Thrones, House of the Dragon, The Witcher, Vikings, The Last Kingdom |
| Mind-bending sci-fi mysteries ("Dark-type") | TV: Mystery + Sci-Fi & Fantasy; keywords "time travel", "time loop", "parallel world"               | Dark, 1899, Severance, Stranger Things, Westworld                            |
| Documentaries                               | Documentary genre; plus all playable doc sources                                                    | —                                                                            |

### Profile 2 — RGee (id `rgee`)

| Taste                | How to find it (TMDB)                                                                 | Seed titles to resolve via TMDB search                                                           |
| -------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Soapy dramas         | TV: Soap; keywords "family drama", "love triangle", "secret"; Movies: Drama + Romance | Grey's Anatomy, Gossip Girl, Bridgerton, Riverdale, Virgin River                                 |
| Teen movies & series | Romance / Comedy / Drama with keywords "teenager", "high school", "coming of age"     | To All the Boys I've Loved Before, The Kissing Booth, Mean Girls, Never Have I Ever, Outer Banks |

### Profile 3 — Explore (id `explore`)

A general profile covering all genres.

- One row per TMDB movie genre (18) and per TMDB TV genre (14).
- Mixed rows: Critically Acclaimed, Hidden Gems, Short & Sweet (<90 min), Binge-Worthy Series, Classics (pre-1970), New This Year, K-Dramas (`originalLanguage` ko), Anime (`ja` + Animation).

### Shared rows (all profiles, after the profile's own rows)

Continue Watching, Top Picks for You, Because You Watched, My List, Trending This Week, Free to Watch Now, Documentaries. Personal and suggestion rows hide when empty; Top Picks falls back to Trending when a profile has no history.

~40 titles per row. If TMDB or YouTube quotas become a problem, tell Maurice before reducing scope.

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

_(Revised after review: see `src/lib/types.ts` for the approved model — multi-source playback, computed fields, rule-based rows, three profiles.)_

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

**Goal:** build the largest legal catalog we can from TMDB, YouTube (approved channels), the Internet Archive and other approved public sources. Ingestion is batched, shows progress, and resumes after failure.

Tasks:

- [ ] **Storage:** start on SQLite (`better-sqlite3`, **new dependency, approved by Maurice with the >5,000-title rule; expected size is far above that**) behind a storage-agnostic `src/lib/catalog.ts` interface. Tell Maurice when the switch happens. Export a JSON snapshot is optional.
- [ ] `scripts/ingest-tmdb.ts` — derive the catalog pool from the row rules in `profiles.ts` (genre names → ids via `/genre/list`, keywords via `/search/keyword`, seeds via `/search`; never hard-coded ids). For each of the 18 movie and 14 TV genres run `/discover` sorted by popularity and by rating over many pages, plus `/recommendations`, `/similar` for seeds and `/trending`. Store keywords, `tmdbRecommendationIds`, `trendingRank`, popularity, vote count, language, release date. Fetch KE watch providers for every catalog-only title. Respect TMDB rate limits; resumable per query/page.
- [ ] `scripts/ingest-youtube.ts` — read `data/youtube-sources.json`, **only `approved: true`** channels. Per channel read the uploads playlist (`playlistItems`) and `videos.list` with `contentDetails,status` (duration, definition, `embeddable`). **Never `search.list`.** Keep videos ≥ 20 min and `embeddable`. **Incremental:** `data/youtube-cache.json` stores the newest video id per channel; refreshes read only newer uploads. First run capped at `maxVideosPerChannel` newest uploads and a `dailyQuotaBudget`; it stops at the budget and resumes next day. Log quota used.
- [ ] `scripts/ingest-archive.ts` — ingest **whole collections** listed in `ARCHIVE_COLLECTIONS` (feature_films, classic_tv, prelinger, silent_films, SciFi_Horror, animationandcartoons, sports, nasa, plus film_noir / documentaries / national-archives once their real ids are confirmed). Per item choose the best file: **original h.264 MP4 > highest resolution > highest bitrate**; avoid "512Kb MPEG4" derivatives unless they are the only option. Apply the rules: skip `Low` unless `includeLowQuality`; skip < 20 min for film/documentary rows; skip missing/unclear licence (needs `licenseurl`, or a collection Maurice has put in `trustedCollections`); keep only the best copy of duplicates. Page through collections in batches with a progress line and a cursor file, so a crash resumes.
- [ ] `scripts/ingest-direct.ts` — Wikimedia Commons long-form video (≥ 20 min, per-file licence recorded, attribution URL kept), NASA video (images-api, public domain), Blender open movies (CC-BY). Stored as `direct` sources.
- [ ] `scripts/group-series.ts` — group classic TV episodes into series with seasons/episodes (title/identifier patterns, `S01E02`, dates), producing `Title.episodes`. Unclear groupings stay as single titles and are logged.
- [ ] `scripts/match.ts` — match YouTube/Archive/direct items to TMDB titles **locally** by normalised title + year (+ runtime within ±10%). Accept at confidence ≥ 0.9; write 0.6–0.9 to `data/match-review.json`. YouTube-only titles (modern documentaries, sports) remain their own titles with `topics` from the channel group.
- [ ] Merge: build each `Title`, compute `decade`, `lengthBucket`, `qualityLabel`, order `sources` (approved YouTube first, Archive/direct fallback, else `external`), set `primarySource`.
- [ ] `scripts/ingest.ts` runs everything in order, with per-stage progress and a final summary (counts per source, per row, per group, skipped and why, quota used).
- [ ] Live channels: `scripts/check-live.ts` (see Phase 6b).

Acceptance:

- `npm run ingest` completes without crashing, is safe to re-run (idempotent), and can be interrupted and resumed.
- At least 200 playable documentaries and at least 30 titles in every row of every profile.
- No `youtube` source from an unapproved channel; no `archive`/`direct` source without licence info (or trusted collection); no non-embeddable YouTube video.
- Browse/search data layer returns the full catalog (not just the ~40 shown per row).
- Quota used per run is logged and stays under the daily budget.

---

## Phase 3 — App shell and profile picker

**Goal:** the Netflix feel, with no content yet.

_UI/UX: follow [`docs/ui-spec.md`](docs/ui-spec.md) (tokens, typography, nav, profile picker). **First deliverable:** a dev-only `/design` route showing all tokens, buttons, badges, a poster card in default/hover/focus states and a sample row, for Maurice's approval before other pages are built. Nav links: Home, Series, Movies, Documentaries, Live TV, Sports, My List, search, avatar menu; mobile uses a bottom tab bar (Home, Search, Live TV, My List, Profile) instead of a hamburger menu._

Tasks:

- [x] Global layout: dark theme, top nav (logo, Home, Series, Movies, Documentaries, My List, Search, profile avatar).
- [x] `/` shows a "Who's watching?" profile picker with three profiles (Maurice, RGee, Explore); the choice is saved in localStorage, and the avatar menu allows switching.
- [x] Responsive nav (bottom tab bar on mobile, per the UI spec).
- [x] Footer with TMDB and JustWatch attribution and a short "About the content" note explaining what plays in-site vs. what links out.
- [x] Loading skeletons and a friendly 404 page.

Acceptance:

- Profile choice persists across reloads; switching works.
- Layout works at 375px, 768px and 1440px.

---

## Phase 4 — Home page rows

**Goal:** personalised, rule-based home pages for three profiles, plus Netflix-style browsing.

_UI/UX: follow [`docs/ui-spec.md`](docs/ui-spec.md) §3 Hero and Rows (page-scrolling rows with chevrons and page dashes, delayed hover preview that expands inward at the edges, Top 10 row, badges, lazy rows, skeletons)._

Tasks:

- [x] `src/lib/catalog.ts` + `scripts/export-catalog.ts`: `RowRule`s (all filters, `any` unions, `similarToSeeds`, sort) are resolved once at export into ordered title ids (SQLite catalog, not JSON); pages read them directly.
- [x] Hero banner: a featured title for the active profile (backdrop, title, overview, Play or Where-to-watch button, More info), plus the muted trailer from the UI spec.
- [x] Horizontal scrolling rows with poster cards (hover/focus enlarge; keyboard and touch-swipe friendly).
- [x] Row order per profile: the profile's own rows first, then shared rows; de-duplicate rows by id (e.g. "documentaries"); hide empty rows. A "Top 10 This Week" row is inserted third.
- [x] Badge on each card: **Free** (plays here) or the provider name, plus an **HD/SD** quality badge for playable titles.
- [x] Series, Movies and Documentaries pages reusing the row components, each filterable by genre, decade, length, quality (HD only) and "Free to watch".
- [x] Genres: per the UI spec, a **genre dropdown** in the Series / Movies / Documentaries page header (Netflix-style) instead of a nav menu; each genre opens a paginated grid over the full catalog.
- [ ] Home rows for **Live TV** (links to `/live`, Phase 6b) and **Sports** (replays, highlights, sports documentaries). _Not shown yet: no live channels are approved (Phase 6b) and sports is deferred (0 titles), so both rows are hidden as empty._ Rows show ~40 titles; each has a "See all" page (up to 1,000 titles per row), and genre/filter grids cover the full catalog.

Acceptance:

- Maurice's home leads with Psychological Thrillers, Epic Fantasy, Mind-Bending Mysteries, Documentaries.
- RGee's home leads with Soapy Dramas and Teen Movies & Series.
- Explore's home shows a row for every movie genre and every TV genre plus the mixed rows (Critically Acclaimed, Hidden Gems, Short & Sweet, Binge-Worthy, Classics, New This Year, K-Dramas, Anime).
- No layout shift as images load; Lighthouse performance ≥ 85 on mobile.

---

## Phase 5 — Title detail page

**Goal:** a "More info" page for every title.

_UI/UX: follow [`docs/ui-spec.md`](docs/ui-spec.md) §3 Title detail: the detail view is a centred modal over the page with its own URL `/title/[slug]` (a full page on direct load/refresh)._

Tasks:

- [ ] `/title/[slug]`: backdrop, poster, year, runtime or seasons, genres, rating, overview, cast (TMDB), trailer (official YouTube trailer if TMDB has one).
- [ ] If playable: a big **Play** button.
- [ ] If catalog-only: a **Where to watch in Kenya** panel with provider logos and links, grouped by subscription / rent / buy / free.
- [ ] "More like this" row.
- [ ] Sports: for major leagues show "Where to watch in Kenya" and state clearly that most live matches are **not** free. TMDB has no league/provider data for sports, so this uses a small hand-curated `data/sports-where-to-watch.json` that Maurice must verify (open issue until then).
- [ ] Add to / remove from My List.
- [ ] Static generation for catalog pages with sensible revalidation.

Acceptance:

- Every title in `titles.json` has a working detail page.
- Catalog-only titles never show a Play button for the full content.

---

## Phase 6 — Video player

**Goal:** smooth playback from multiple sources, with automatic fallback.

_UI/UX: follow [`docs/ui-spec.md`](docs/ui-spec.md) §3 Player (auto-hiding controls, lime scrubber, next-episode countdown)._

Tasks:

- [ ] `/watch/[slug]`: full-screen-friendly player page.
- [ ] Play `primarySource` first. Archive and `direct` (Wikimedia/NASA/Blender) sources: HTML5 `<video>` with the MP4/WebM (hls.js only if an HLS stream is available). Series with `episodes[]` play per episode with a next-episode control. YouTube: official iframe embed via the IFrame Player API so progress can be tracked.
- [ ] **Automatic fallback:** if the current source errors (video removed, embedding disabled, file missing, timeout), switch to the next entry in `sources` and show a small "Playing backup source" note. If all sources fail, show the error state.
- [ ] Save progress every ~10 s and on pause or exit; resume prompt ("Resume from 12:34?"). Progress is per title, regardless of which source played.
- [ ] Graceful error state ("This video is unavailable — back to title").
- [ ] HD/SD badge on the player page and detail page.
- [ ] Keyboard shortcuts: space (play/pause), ← / → (seek), F (fullscreen) where the source allows it.

Acceptance:

- Both source types play on desktop Chrome and mobile Safari/Chrome.
- Breaking the primary source on purpose (bad video id) falls back to the second source and shows the note.
- Progress resumes correctly after a reload.

---

## Phase 6b — Live TV

**Goal:** a Live TV section with free-to-air channels from legal sources only.

_UI/UX: follow [`docs/ui-spec.md`](docs/ui-spec.md) (16:9 thumbnails, LIVE badge)._

Tasks:

- [ ] `data/live-channels.json` with `LiveChannel` entries, only `approved: true` shown. Sources: broadcasters' own official YouTube live streams (embed via `live_stream?channel=<channelId>`), and broadcasters' own officially published public HLS streams (URL plus the broadcaster page that publishes it). **Never** third-party IPTV aggregator lists or any stream not published by the broadcaster.
- [ ] Categories: News, Documentary/Science, Sports, Kenya & Africa, Entertainment.
- [ ] `scripts/check-live.ts` health check: marks `isOnline` and `lastCheckedAt`; offline channels are hidden. Budget: a YouTube live lookup (`search.list eventType=live`) costs 100 units, so the check runs at most once or twice a day within the quota budget; HLS channels are checked by fetching the manifest.
- [ ] `/live` page (grid by category) and a "Live TV" home row; channel logos from the channel's own thumbnail.
- [ ] Player live mode: no progress saving, no seek bar for live HLS (hls.js, only where the stream is officially published); YouTube live uses the embed.
- [ ] Sports note on `/live` and sports pages: most live matches are **not** free; link to the "Where to watch in Kenya" panel.

Acceptance:

- Every visible channel passes the health check; an offline channel disappears from the grid.
- Live playback saves no progress and shows no seek bar for HLS.
- Each channel is traceable to the broadcaster's own page or channel.

---

## Phase 7 — Search and browse

**Goal:** find anything fast across the FULL catalog (tens of thousands of titles).

_UI/UX: follow [`docs/ui-spec.md`](docs/ui-spec.md) §3 Browse and search (genre dropdown, filter chips, as-you-type grid, popular-titles empty state)._

Tasks:

- [ ] `/search` with instant results. At this scale an in-browser index is too large: use server-side search over the catalog DB (SQLite FTS5) behind an API route, with client-side debouncing; keep results under 100 ms.
- [ ] Filters: kind (movie / series / documentary), genre, topic (e.g. Sports), decade, length bucket, language, **quality (HD only)**, **Free to watch only**, provider.
- [ ] Browse and genre pages cover the whole catalog with pagination or virtualised lists (no unbounded lists).
- [ ] Netflix-style Genres menu, Movies page, Series page, Sports page and Documentaries page using the same filters.
- [ ] Empty states and "did you mean" for no results.

Acceptance:

- Search returns results in < 100 ms against the full catalog.
- Filters combine correctly, including HD only + Free to watch.
- Deep pages of any genre are reachable (not limited to ~40).

---

## Phase 8 — My List, Continue Watching and suggestions

**Goal:** a personal watch history per profile, and suggestions built from it.

_UI/UX: follow [`docs/ui-spec.md`](docs/ui-spec.md) (Continue Watching lime progress bar; match % in card previews comes from `suggest.ts`)._

Tasks:

- [ ] Watchlist and watch progress stored in localStorage, namespaced per profile.
- [ ] "Continue watching" row (sorted by most recent, hides items > 95% watched).
- [ ] "My List" page.
- [ ] Manual "I've watched this" toggle for catalog-only titles (watched on Netflix, etc.).
- [ ] Export/import list as JSON (simple backup).
- [ ] `src/lib/suggest.ts` (client-side, per profile):
  - "Because you watched X" rows from `tmdbRecommendationIds` of titles in that profile's history.
  - "Top picks for you": score unwatched titles by genre/keyword overlap with the profile's watched + watchlisted titles, weighted by rating and popularity.
  - "More like this" on every title detail page (also used by Phase 5).
  - Fall back to Trending when the profile has no history yet.

Acceptance:

- The three profiles' lists, progress and suggestions are completely separate.
- Data survives reloads and browser restarts.
- A profile with no history shows Trending instead of empty suggestion rows.

---

## Phase 9 — Polish, QA and legal page

**Goal:** production quality.

_UI/UX: follow [`docs/ui-spec.md`](docs/ui-spec.md) §3 Accessibility and Motion (keyboard row navigation, Esc closes modals, lime focus ring, reduced motion, WCAG AA for every token pair)._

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
