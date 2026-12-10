# BUILD_PLAN.md — Step-by-Step Build Plan

Work through these phases **in order**, following the rules in `CLAUDE.md`. Each phase ends with a **non-blocking checkpoint**: verify, update `PROGRESS.md`, commit, post a short report, then **continue straight into the next phase**. Stop only for decisions that need Maurice (see "Autonomy" in Standing rules), and keep working on independent tasks while waiting for an answer.

Working name: **OkeyoFlix** (Maurice may rename it; keep the name in one config constant so it's easy to change).

> **This file is the single source of truth for scope.** Maurice replaces it in full whenever plans change. On each replacement: re-read it, compare it with the code, keep `[x]` only for work that is actually done (uncheck anything that isn't), and continue from the current phase. `NEXT_STEPS.md` holds the history of decisions; where the two differ, **this file wins**.
>
> **Current position (5 Dec, 11:25):** Phases 0–4 complete, including the Phase 4 extensions. Phase 6b/6c Part A (channel research) done. Work in progress: the Phase 4 open items (hero consistency, RGee update), the media rule, Phase 5 (detail modal) and the Phase 6 player and its fixes. **Keep going through the phases without waiting for "continue"**, per the Autonomy rule.

---

## Standing rules

- **Token economy (7 Dec; Maurice has limited usage left this week, shared with the Claude chat).** Be frugal until the site is live. Don't re-verify the whole plan when it's replaced: trust the ticks in `PROGRESS.md` and read only the sections that changed. Use Playwright for ONE final check per stage, not after every edit (this relaxes the per-change visual-check rule until Stage A is live). Don't re-run builds, Lighthouse or full test sweeps unless a change needs them. Keep reports under ~15 lines. Prefer targeted file reads (offset/limit) over whole-file reads. Don't start long speculative investigations: log the question and move on. If the usage limit is reached, stop cleanly after committing and writing the state to `PROGRESS.md`; work resumes when the limit resets.
- **Autonomy (added 5 Dec):** don't idle waiting for "continue". After each phase: checks, commit, short report, then start the next phase. Stop and ask ONLY for: paid services or anything that costs money; dependencies not named in this plan; data-model changes beyond this plan; deleting files or data; approving content sources (YouTube/live channels, sports where-to-watch data); legal uncertainty or a genuine contradiction in the plan. While waiting on an answer, log it under **"Waiting on Maurice"** at the top of `PROGRESS.md` and keep working on anything that doesn't depend on it. Run long jobs in the background and work in parallel, never touching files a running job writes. If Maurice says "pause" or "stop", finish the current small step, commit, report and wait.
- **Legal content only:** official broadcaster / rights-holder YouTube channels, Internet Archive items with clear licences (or trusted collections), Wikimedia Commons, NASA, Blender open movies. No IPTV aggregator lists, re-upload channels, scrapers or unofficial streams. **This includes pirate-app catalogues such as MovieBox and any unofficial API or scraper for them (decided 5 Dec): never use them.** Copyrighted titles are catalog-only, with "Where to watch in Kenya" links.
- **Database efficiency (Turso free tier at Phase 10, ~500M row reads/month):** every catalog query uses an index or SQLite FTS5; no full-table scans on page load; row pools are pre-computed at ingestion/export; rows read per query are logged in dev.
- **Dev server:** Maurice runs `npm run dev` himself. Never start another dev server. After each phase, tell him which URLs to open.
- **Visual checks:** use the Playwright MCP browser against **http://localhost:3000** (the dev server), screenshot at 1440px and 375px. **Zero console errors and zero Next.js dev "Issues"** is an acceptance criterion for every phase.
- **UI:** all UI work follows `docs/ui-spec.md` (Netflix layout and behaviour, Positivus colours).
- **Sensitive content:** explicit/exploitation titles (`isSensitive`) stay in the catalog, rows, grids and search, but posters and backdrops are **blurred** with a dark overlay, an eye-slash icon and "Sensitive content — tap to reveal" (like Telegram/X). A tap reveals for the session only. Never used as hero or a row's first visible title; no autoplay; Play asks for confirmation. Per-profile "Always show sensitive content" setting (default OFF). Rules live in `src/lib/rules.ts`.
- **Parallel backlog (added 5 Dec):** whenever a background job is running (export, ingest, checks) and the next step depends on it, immediately pick the next unfinished item from this list. These never touch files or databases a running job writes. Work through them in order, commit each separately, and return to the main task when the job finishes:
  0. **Artwork quality pass (reported 5 Dec, 14:26; do first):** many YouTube, Archive and sports cards look "dirty" (low-res, black bars, burned-in text, raw file names).
     - YouTube: use the highest-resolution thumbnail available (`maxresdefault` → `sddefault` → `hqdefault`), and detect and crop letterbox black bars. `hqdefault` has built-in bars and must never be shown uncropped.
     - Prefer the TMDB poster/backdrop whenever the title is matched to TMDB.
     - If the best art is still poor (width < 1280, mostly black, or a raw file name title), render a **designed fallback card**: the channel's or league's official logo + the cleaned title in clean type on a dark gradient tile, plus duration and quality badges.
     - Sports: add the league/promotion logo as a small corner badge.
     - Clean raw file-name titles (e.g. "CMP237_Earth_the_P") from Archive metadata (`title`, `description`); if no clean title exists, hide the item from rows.
     - Compute artwork choices at export (`artUrl`, `artKind: poster | landscape | designed`), with no per-request work.
  1. Phase 8 client code: My List page (including the Remove features), Continue Watching row, "I've watched this" toggle, export/import JSON, `suggest.ts` scoring (reads the current catalog only).
  2. Phase 9 `/about` page (sources, licensing, attributions, contact); error boundaries on every route; SEO metadata, Open Graph images, `robots.txt`, sitemap generator.
  3. Phase 9 accessibility pass on built pages (focus states, aria labels, keyboard row navigation, reduced motion).
  4. Phase 10 prep, without deploying or pushing: `npm run refresh:daily` script, GitHub Actions workflow files for the refresh schedule (disabled until Phase 10), Turso adapter behind `src/lib/catalog.ts` (tested locally against a copy, not the live file).
  5. Research for Maurice to verify: `data/sports-where-to-watch.json` draft (league → Kenyan broadcaster, with source links), kept hidden in the UI.
  6. `docs/qa-checklist.md` draft for Phase 9.
  Never sit idle while a shell is running if anything on this list is unfinished.
- **One video at a time (media rule):** a single global media controller (e.g. `src/lib/media.ts`, React context) owns ALL playback — the hero trailer, hover-preview trailers, modal trailers, the player and live TV. Starting any video pauses every other video first. Closing a trailer, closing the modal, opening a different title, navigating to another page, switching profile, or the hover preview ending must **fully stop and unmount** that video (destroy the YouTube iframe or `<video>` element — not just hide it). The hero trailer pauses when a modal opens or a hover preview plays, and stays paused/muted after the modal closes (it may resume only if it is back in view and nothing else is playing). All media pauses when the browser tab is hidden (`visibilitychange`). No audio may ever continue from a video that is not visible.
- **Reports:** short — a summary table, acceptance results, a one-line visual check, URLs to open, and decisions needed.
- Lighthouse is installed as a dev dependency; run mobile audits yourself.

---

## Viewer profiles and tastes

There are three profiles. Rows are **rule-based** (`RowRule`), resolved from the catalog at export into pools, not stored as fixed lists.

### Profile 1 — Maurice (personal recommender)

Maurice's home **recommends the most captivating titles in his tastes, from any service** (Netflix, Prime, Showmax, free, etc.). Free titles appear when they're good matches but are not prioritised.

| Taste | How to find it (TMDB) | Seed titles (resolve via TMDB search) |
|---|---|---|
| Psychological thrillers | Movies: Thriller + Mystery; TV: Mystery + Crime; keyword "psychological thriller" | Gone Girl, Shutter Island, Prisoners, Mindhunter, You |
| Epic fantasy / political drama ("GOT-type") | TV: Sci-Fi & Fantasy + Drama / War & Politics; keywords "medieval", "political intrigue", "kingdom" | Game of Thrones, House of the Dragon, The Witcher, Vikings, The Last Kingdom |
| Mind-bending sci-fi mysteries ("Dark-type") | TV: Mystery + Sci-Fi & Fantasy; keywords "time travel", "time loop", "parallel world" | Dark, 1899, Severance, Stranger Things, Westworld |
| Documentaries | Documentary genre; plus all playable doc sources | — |

Settings: allowed languages English (+ Kenya-available titles); exclude anime and kids/family animation.

### Profile 2 — RGee (id `rgee`) — personal recommender for a young Kenyan campus audience

RGee is a young Kenyan university student. Her home **recommends captivating titles from any service**, always leaning towards campus life, romance, soapy drama, African stories and reality TV.

| Taste row | How to find it (TMDB) | Seed titles (resolve via TMDB search) |
|---|---|---|
| Soapy Dramas | TV: Soap; Drama + Romance; keywords "family drama", "love triangle", "secret". **Exclude** fantasy/sci-fi and case-of-the-week procedurals (ER, CSI, Law & Order). **Exception:** Grey's Anatomy stays (seed title; a soapy hospital/relationship drama). | Grey's Anatomy, Gossip Girl, Bridgerton, Riverdale, Virgin River |
| Teen Movies & Series | Romance / Comedy / Drama **requiring** keywords "teenager", "high school", "coming of age", "teen drama", "teen romance" | To All the Boys I've Loved Before, The Kissing Booth, Mean Girls, Never Have I Ever, Outer Banks |
| Campus Life & Young Adults | University/college settings, friendships, relationships, coming-of-age | Grown-ish, Ginny & Georgia, Elite, Never Have I Ever, Gossip Girl |
| African Stories | Origin country KE / NG / ZA + drama/romance keywords; Showmax and Netflix African originals | Blood & Water, Shanty Town, Young Famous & African, The Wedding Party |
| Romance & Rom-Coms | Romance + Comedy; feel-good, slow-burn romance | — (resolved from genre + keywords) |
| Reality TV | TV: Reality; relationship, lifestyle and celebrity reality | Young Famous & African, Real Housewives of Nairobi, Love Is Blind |
| K-Dramas | Korean-language romance and campus dramas only | — (originalLanguage `ko` + Romance/Drama) |

Settings for RGee:
- Allowed languages: English, Swahili, Korean (Korean only in the K-Dramas row and mixed into Romance). Anime and kids/family animation are excluded.
- **Boost** African titles (origin KE/NG/ZA) and titles available on Kenyan services (Showmax, Netflix KE, Prime KE).
- Lower quality bar for African and reality titles: vote average ≥ 6.3 and ≥ 50 votes (they have fewer TMDB votes). *(Confirmed by Maurice, 5 Dec.)*
- Infinite-scroll extra rows draw mainly from these themes, e.g. "Campus Love Stories", "Nollywood Romance", "Binge-Worthy African Series", "Feel-Good Rom-Coms", "Drama-Filled Reality".

### Profile 3 — Explore (id `explore`) — everything

A general profile covering **all** genres, free and paid, unchanged by the recommender rules.
- One row per TMDB movie genre (18) and TV genre (14).
- Mixed rows: Critically Acclaimed, Hidden Gems, Short & Sweet (<90 min), Binge-Worthy Series, Classics (pre-1970), New This Year, K-Dramas (`ko`), Anime (`ja` + Animation), Trending This Week, Free to Watch Now, Documentaries.
- Explore's home leads with free content (at least 2 "Free Picks" rows near the top). Its hero uses the shuffle-deck rotation over ALL eligible titles: about 3 free heroes, then 1 paid hero, with no repeats until the whole pool has been shown.

### Recommender rules (Maurice and RGee)

- **Quality bar:** movies vote average ≥ 7.0 with ≥ 300 votes; series ≥ 7.0 with ≥ 200 votes (tunable in `profiles.ts`; RGee's African/reality exception above). Hidden-gem rows may go lower on votes, not on rating.
- **Captivation score:** Bayesian-weighted rating + taste-match strength (genre + keyword overlap with tastes and seeds) + a small boost for trending/recent titles; titles not streaming in Kenya are ranked slightly lower.
- **Row set:** Top Picks for <Name>; one row per taste; "Because you liked <seed>"; Critically Acclaimed in Your Genres; Hidden Gems in Your Genres; New & Trending in Your Genres; Binge-Worthy Series; Continue Watching and My List (stable).
- No generic rows (Trending, Free to Watch, generic genre rows) on these two homes; those live in Explore and Free.
- Hero: a top-scored taste match from any service.
- Per-profile settings in `profiles.ts`: allowed languages, excluded kinds, per-row manual "exclude" lists.

---

## Phase 0 — Environment and project setup ✅

Tasks:
- [x] Node/npm versions checked; Next.js app (TypeScript, Tailwind, App Router, ESLint, `src/`).
- [x] Scripts: `lint`, `typecheck`, `build`, `dev`, `ingest`; Prettier.
- [x] git, `.gitignore` (incl. `.env*.local`), `.env.example` (`TMDB_API_READ_TOKEN`, `YOUTUBE_API_KEY`, `NEXT_PUBLIC_SITE_NAME`, `WATCH_REGION=KE`).
- [x] `PROGRESS.md`; API keys added; `scripts/check-keys.ts` reports OK.

---

## Phase 1 — Data model and architecture ✅

Approved model in `src/lib/types.ts`:
- [x] `Title` with multi-source `sources[]` (youtube / archive / direct / external), `primarySource`, computed `decade`, `lengthBucket`, `qualityLabel`; releaseDate, originalLanguage, `originCountries` (added 5 Dec, approved by Maurice), popularity, voteCount, keywords, `tmdbRecommendationIds`, `trendingRank`, `isSensitive`; Archive licence field.
- [x] `RowRule` (all filters, `any` unions, `similarToSeeds`, sort); `Profile`; `WatchProvider`; `WatchState`; match-review type.
- [x] `LiveChannel` type (extend in Phase 6b: `region`, `liveVideoId`, `lastCheckedAt`, `isOnline`, `blockedInKE`).
- [x] Folder structure in `PROGRESS.md`; `docs/architecture.md` diagrams.

---

## Phase 2 — Content ingestion ✅

Result: 55,169 titles (40,079 playable in-site; 15,090 catalog-only), 0 validation failures.

- [x] SQLite storage behind `src/lib/catalog.ts`; slim export `data/catalog.db` (~56 MB) kept **local and out of git** until Phase 10.
- [x] TMDB, YouTube (approved channels, quota-safe, incremental), Archive (whole collections, best-file selection, licence rules incl. the 1978+ public-domain rejection), Wikimedia/NASA/Blender, local matching, merge, idempotent and resumable.
- Deferred to Phase 9: classic TV episode grouping (12 of 471 grouped); review of 2,218 uncertain matches in `data/match-review.json`; better artwork for unmatched Archive uploads.

---

## Phase 3 — App shell and profile picker ✅

- [x] `/design` route approved; global layout with the Positivus palette.
- [x] Nav: Home, **Free**, Series, Movies, Documentaries, Live TV, Sports, My List, search, avatar menu (switch profile, "Free only" toggle, "Always show sensitive content"). Mobile bottom tab bar (Home, Free, Search, Live TV, My List).
- [x] "Who's watching?" picker (Maurice, RGee, Explore), persisted in localStorage.
- [x] Footer with TMDB/JustWatch attribution and an "About the content" note; skeletons; 404 page.

---

## Phase 4 — Home page rows ✅ (finish open items before Phase 5)

Done:
- [x] Rule-based rows resolved at export; hero with full-bleed backdrop, muted trailer, no layout shift, mute bottom-right.
- [x] Netflix-style rows: chevrons, page dashes, hover preview (Play / Where to watch, + My List, thumbs, expand), Top 10 row; ~7–8 posters per row at 1440px, 6 at 1024px, 3 at 375px.
- [x] Badges: Free, provider logo(s), "Not streaming in Kenya", HD/SD.
- [x] Landscape 16:9 cards for YouTube/Wikimedia documentaries without TMDB art (never cropped to portrait); poster fallback/placeholder fixed.
- [x] Series, Movies and Documentaries pages with genre dropdown and filter chips (genre, decade, length, HD only, Free to watch), deep pagination.
- [x] **Free tab** (`/free`): all playable titles; rows by genre, then a full grid with filter chips and infinite scroll. Global per-profile "Free only" toggle.
- [x] **Fresh on every refresh:** ~200-title pools per row, weighted random sample of ~40, slight row-order shuffle (first 2 rows fixed), no repeats on a page. *(Hero selection is being replaced by the "shuffle deck" rotation; see Open items.)* Continue Watching, My List and Top 10 stay stable.
- [x] **Recommender profiles** for Maurice and RGee (rules above); Explore and Free unchanged.
- [x] **Feedback:** thumbs-up / thumbs-down / "Not for me" per profile; these adjust taste weights, and hidden titles never reappear.
- [x] **Infinite rows:** new taste-relevant rows load in batches of ~5 as you scroll (IntersectionObserver, skeletons), with no repeats, an "end" message linking to Explore and Free, a footer only at the true end, and off-screen row virtualisation.
- [x] Sensitive-content blur (standing rule).

Open (do before Phase 5):
- [ ] Finish the interrupted Lighthouse fixes (content-visibility for off-screen rows, heading order h1 → h2 → h3) and commit.
- [ ] Apply the **RGee profile update** (Profile 2 table and settings above, incl. the Grey's Anatomy exception). Re-run only the row-building/export step.
- [ ] Home rows for Live TV and Sports appear once Phases 6b/6c have approved content (hidden while empty).
- [ ] **Change (reported 5 Dec, 12:01): hero "shuffle deck" rotation, no repeats until the whole pool has been shown.** Currently the hero cycles between a few documentaries (seen in Explore). Replace the "random hero + remember last 3" logic with:
  - **Big hero pools, pre-computed at export:** every eligible title per profile. Eligible = has a good-quality backdrop (≥ 1280px wide), has an overview, is not `isSensitive`, and has a working source or KE provider info. Explore: ALL eligible titles (expect thousands), split into a FREE deck and a PAID deck. Maurice / RGee: all titles passing their taste and quality rules (hundreds each).
  - **Deck per profile:** a deterministic shuffle of the pool from a per-profile seed. Each page load deals the NEXT title in the deck. A title cannot appear again until every title in the deck has been shown; then reshuffle with a new seed, making sure the first title of the new cycle isn't the last one of the old cycle.
  - Explore interleaves its two decks: about 3 free heroes, then 1 paid hero (keeps the earlier 1-in-4 rule).
  - **State:** stored in a small first-party cookie per profile (`seed`, `position`, `poolVersion`) so the SERVER picks the hero (consistent with the hero-consistency fix; no client re-roll). No ID lists in the cookie.
  - When the pool changes after a re-export (`poolVersion` differs), start a new cycle.
  - Lookups are indexed (position → title id), with no full-table scans.
- [ ] **Fix: the Next.js "1 Issue" badge is showing again** (home page, and on `/live` and `/live?c=live-channels-television` on 5 Dec, 14:26). Reproduce on `/live` with Playwright, read the issue through Next's dev MCP endpoint while that page is open, and fix it; zero issues.
- [ ] **Fix (reported 5 Dec): hero shows mismatched content.** The hero text showed *Night Stalker: The Hunt for a Serial Killer* while the backdrop and trailer were from *Severance*. Likely cause: the random hero is picked twice (server and client), or a previous hero's trailer/backdrop is reused. Fix:
  - Pick the hero ONCE per page load (server side), and pass that single title id to the client. The client must never re-roll it. No hydration mismatch warnings.
  - Backdrop, trailer, title, badges and buttons all derive from that one title id. Key the hero component by title id so a new hero fully remounts.
  - The trailer must belong to that title: use TMDB `/videos` for that exact TMDB id (type Trailer, official YouTube) and store `trailerVideoId` on the title at export. If none exists, show the backdrop only (no trailer); never borrow another title's trailer.
  - Add an export-time check that logs any title whose `trailerVideoId` is shared with another title.

Acceptance:
- Maurice's and RGee's homes contain only taste-matched, high-quality titles across services; RGee's home shows campus, romance, African and reality rows near the top, with no anime, kids animation or case-of-the-week procedurals.
- Explore shows every genre row plus the mixed rows; Free shows only playable titles.
- Refreshing 3 times changes the hero and row contents (except stable rows).
- **Hero rotation (Playwright):** for each profile, 100 consecutive refreshes show 100 different hero titles (or, if the pool is smaller, every pool title exactly once before any repeat). Report each profile's hero pool size.
- **Hero consistency (Playwright):** over 20 refreshes, the hero's title, backdrop and trailer always belong to the same title (compare against the catalog), with no hydration warnings in the console.
- Continuous scrolling loads at least 30 batches without slowdown, errors or duplicates.
- Zero console errors / Next.js issues; Lighthouse performance ≥ 85 on mobile (or the gap logged with its cause).

---

## Phase 5 — Title detail page

**Goal:** a "More info" view for every title. Card clicks currently 404 because this phase isn't built yet.

_UI/UX: `docs/ui-spec.md` Title detail — a centred modal over the page with its own URL `/title/[slug]` (a full page on direct load or refresh)._

Tasks:
- [ ] `/title/[slug]`: backdrop or trailer header, poster, year, runtime or seasons, genres, rating, overview, cast (TMDB), official trailer.
- [ ] Playable titles: a big lime **Play** button.
- [ ] Catalog-only titles: a **Where to watch in Kenya** panel with provider logos and links, grouped by subscription / rent / buy / free; "Not streaming in Kenya" when none.
- [ ] Series: "Episodes" section with a season dropdown (where episodes exist).
- [ ] "More like this" (uses `suggest.ts` logic and taste rules for the active profile).
- [ ] + My List, thumbs-up / thumbs-down, "Not for me".
- [ ] Sensitive titles: blurred header until revealed; Play asks for confirmation.
- [ ] Static generation / caching for title pages with sensible revalidation; indexed lookups only.
- [ ] **Fix (reported 5 Dec): trailers keep playing after being stopped or after moving to another title, and the hero trailer keeps running behind the modal.** Implement the "One video at a time" media rule (Standing rules) across hero, hover previews, modal trailers and the player.
- [ ] **Fix:** in the modal's trailer view, the "Close trailer" button and the modal ✕ overlap YouTube's own controls (title bar and settings gear). Place them in a bar ABOVE the video (or outside the iframe area) so nothing covers the player's controls; use a single clear close action for the trailer and a separate ✕ for the modal.

Acceptance:
- **Media test (Playwright):** start the hero trailer → open a title modal → play its trailer → close the trailer → open another title → play its trailer → close the modal → navigate to another page. At every step exactly ONE or ZERO videos are playing; no audio continues from a hidden or closed video (check that the iframe/video element is removed or paused).
- Every title in the catalog opens a working detail view (sample at least 1,000 titles across sources).
- Catalog-only titles never show a Play button for the full content.
- Modal opens over the current page, Esc closes it, and the URL works on refresh.

---

## Phase 6 — Video player

**Goal:** smooth playback from multiple sources, with automatic fallback.

_UI/UX: `docs/ui-spec.md` Player (auto-hiding controls, lime scrubber, next-episode countdown)._

Tasks:
- [ ] `/watch/[slug]`: full-screen-friendly player page.
- [ ] Play `primarySource` first. Archive and direct sources: HTML5 `<video>` (hls.js only for official HLS). YouTube: official IFrame Player API so progress can be tracked. Series with `episodes[]` play per episode with a next-episode control.
- [ ] **Automatic fallback** to the next source on error, with a "Playing backup source" note; error state when all sources fail.
- [ ] Progress saved every ~10 s and on pause/exit; "Resume from 12:34?" prompt; progress is per title.
- [ ] HD/SD badge; keyboard shortcuts (space, ← / →, F) where the source allows.
- [ ] Sensitive titles: confirmation before playback.
- [ ] **Fix (reported 5 Dec): player sizing.** The YouTube player renders as a tiny box in the bottom-left corner (looks like picture-in-picture). The player must fill the viewport: centred 16:9 box, as large as fits (width 100vw or height 100vh minus the top bar), black letterboxing, on desktop and mobile. Never start in picture-in-picture; disable automatic PiP (`disablePictureInPicture` on `<video>`; no PiP-triggering params for YouTube).
- [ ] **Fix (reported 5 Dec, 11:41): player overflows the window.** The player is now full-size but slightly too tall: YouTube's own bottom controls (elapsed time, progress bar) are cut off at the screen edge, the page shows a vertical scrollbar, and YouTube's title overlay sits under our top bar. Fix for ALL source types (YouTube, Archive, direct):
  - The `/watch` page never scrolls (`overflow: hidden`, height `100dvh`, no scrollbar).
  - Compute the player box to FIT inside the area below our top bar: height = `100dvh − top bar`, width = `min(100vw, height × 16/9)`; if the window is narrower, width = `100vw` and height = `width × 9/16`. Centre it with black letterboxing. Use `dvh` so mobile browser bars don't cut it off.
  - Our top bar (back arrow, title, HD badge) must not overlap the video. Either place it above the player box, or overlay it and auto-hide it together with the controls after 3 s of no mouse movement.
  - Recalculate on window resize, orientation change, and entering/leaving fullscreen.
- [ ] **Fix: duplicated words in titles.** The tab title shows "Watch Watch NASA's Perseverance…". Build page titles as `<Title> · OkeyoFlix` (no "Watch" prefix), and clean YouTube video titles at export (strip leading "Watch ", "Official", "FULL DOCUMENTARY |" style noise, keeping the meaningful title).
- [ ] **Fix: false "Every source failed".** Seen on *20 Days in Mariupol* and *Lady Liberty: Secrets of an Icon*. Find the real reason for each:
  - Watchdog timeout too aggressive: allow at least 15 s for the YouTube IFrame API `onReady`/first `PLAYING`, and only fail on a real error or a real timeout. Reset correctly per source.
  - Map YouTube error codes to reasons: 2 (bad id), 5 (HTML5 error), 100 (removed/private), 101/150/153 (embedding not allowed, incl. **age-restricted** videos). Archive/direct: HTTP 404/403, unsupported codec, CORS.
  - Log the reason per source in dev, and show a friendly reason in the error state (e.g. "The owner doesn't allow this video to play outside YouTube" with a "Watch on YouTube" link for embed-blocked videos).
  - Don't swap the catalog under a running dev server mid-test: exports write to a temp file and atomically rename at the end.
- [ ] **Fix: routing.** `/title/[slug]` must always show the detail view (modal or full page), never the player error. Only `/watch/[slug]` renders the player.
- [ ] **Playability check (new script `scripts/check-playable.ts`):**
  - YouTube: `videos.list` (`status.embeddable`, `status.privacyStatus`, `contentDetails.regionRestriction`, `contentDetails.contentRating.ytRating` for age restriction) in batches of 50 ids (1 unit per call; ~32,000 videos ≈ 650 units).
  - Archive/direct: HEAD request on the chosen file URL.
  - Mark each source `playable` / `unplayable` with a reason and `checkedAt`. Titles with no playable source become catalog-only (no "Free" badge, no Play button); if no provider exists either, hide them from rows.
  - Run once now, then on the schedule in Phase 10, within quota.
  - **Memory-safe (5 Dec):** the first run was stopped at ~4,500 of 7,874 files because the PC ran low on memory. Run with low concurrency (e.g. 4 parallel requests), stream results to disk, cap Node memory (`--max-old-space-size=1024`), checkpoint every 500 files, and resume from the checkpoint.

Acceptance:
- Playwright: play 30 random free titles across sources (YouTube, Archive, Wikimedia/NASA). Each either plays full-size within 15 s, or shows a correct, specific reason. No false "Every source failed".
- The player is never shown as a small corner box or in picture-in-picture by default.
- **Fit test (Playwright):** at 1920×1080, 1366×768, 1440×900 and 375×812, the whole video, including YouTube's bottom controls and elapsed time, is visible inside the viewport; no page scrollbar; our top bar never covers the video's own controls.
- The player is registered with the global media controller: opening `/watch` stops all trailers, and leaving it stops playback fully.
- Both source types play on desktop Chrome and mobile Safari/Chrome.
- A deliberately broken primary source falls back to the second and shows the note.
- Progress resumes after a reload.

---

## Phase 6b — Live TV by region

**Goal:** free-to-air live channels from official sources, organised by region.

Part A (research) is done: `data/live-channels.json` drafted and decisions applied. Part B is built here.

**Expanded 5 Dec (12:11): at least 10 live channels per region.**
- Target **≥ 10 verified channels per region**: Kenya, Africa, Europe, China, USA, New York, World.
- **Priority order within each region:** (1) major news channels, (2) sports news (e.g. SuperSport Blitz, but only if it has a free official live stream), (3) business/finance, (4) documentary/science/tech, (5) motoring/outdoor/adventure, (6) general entertainment.
- **Exclude:** lifestyle, fashion, beauty, cooking, home/décor, talk-show/gossip, religious, shopping and kids channels.
- **Streaming platforms:** include official 24/7 live channels on YouTube and similar (e.g. a sports channel such as "Sporty TV" only if verified as an official rights-holder channel); never re-streams.
- **New York:** may include national channels headquartered in New York (e.g. ABC News Live, NBC News NOW, Bloomberg Television, Fox Weather, CBS News 24/7) as well as NY locals (PIX11, ABC7 New York, NBC New York, CBS News New York, News 12/NY1 only if free and official).
- **China:** official English/international feeds (CGTN, CGTN Documentary, CGTN Africa, CGTN Europe/America feeds, CCTV-4 or other official international feeds if freely published).
- **If a region truly has fewer than 10 legitimate free official streams, show what's verified and report the shortfall.** Never pad with unofficial streams.
- **Pre-approval to avoid blocking:** Maurice pre-approves any channel that (a) is verified as the broadcaster's own official channel/stream, (b) fits the categories above, and (c) plays in Kenya. Set `approved: true` for these, and list all newly approved channels (name, region, category, source link) in the report for Maurice to review afterwards. Anything doubtful stays `approved: false` and goes to "Waiting on Maurice".
- **Quota:** check status with `videos.list` in batches of 50 ids (1 unit per call). For channels whose live video id changes, prefer the official channel live embed (`youtube.com/embed/live_stream?channel=<channelId>`), which needs no search call; use `search.list` only as a weekly fallback.
- **Fix (reported 5 Dec, 14:26): clicking a channel must take you to the player.** Clicking a live card plays that channel in the "Now watching" player at the top AND smoothly scrolls to it (`scrollIntoView`, respecting reduced motion), updating the URL (`/live?c=<slug>`). Opening `/live?c=<slug>` directly also starts that channel at the top. On mobile, same behaviour. The previous channel stops (media rule).
- **Fix: official channel artwork, no stream screenshots.** Live cards currently use random stream frames, and the channel name overlaps the LIVE badge and country code. New card design:
  - **Official logo** from the channel's own YouTube profile image (`channels.list` → `snippet.thumbnails.high`, 800×800), or the broadcaster's official logo from Wikimedia Commons where higher quality. Store `logoUrl` on `LiveChannel` at export.
  - Logo centred on a clean dark tile (subtle gradient from the logo's dominant colour); channel name and country flag BELOW the tile, never on top of it; red "LIVE" dot top-left on its own, no overlap.
  - The live frame preview may appear only on hover (desktop), never as the default card image.
- **UI fixes:** hide a region heading when it has no visible channels (no empty headings). Live cards must have explicit 16:9 sizing (the current cards render at 0 height). Order cards within a row by the priority above, then popularity.

Regions (Kenya row first for all profiles); candidates to verify and extend to ≥ 10 each:

| Region | Channels (only those verified as official, live and not blocked in Kenya) |
|---|---|
| Kenya | Citizen TV, NTV Kenya, KTN News, K24, KBC Channel 1, TV47, KTN Home, Inooro TV, Ramogi TV, Kameme TV, Switch TV, Kenya Citizen Digital, Nation/Daily Nation live, sports news channels if official |
| Africa | Africanews, SABC News, eNCA, Newzroom Afrika, Channels TV, Arise News, TVC News, NTV Uganda, Citizen TV Tanzania/Azam (if free/official), Al Jazeera Africa feeds, CGTN Africa, TRT Afrika, Joy News (Ghana), SuperSport Blitz (only if free/official) |
| Europe | DW News, France 24 (English), Euronews, Sky News, TRT World, GB News, BBC News (only if a free official live stream plays in KE), Bloomberg Europe, TalkTV/TalkSport (official only), Euronews/France 24 additional-language feeds, Sky Sports News (only if free/official) |
| China | CGTN, CGTN Documentary, CGTN Africa, CGTN Europe, CGTN America, CCTV-4 / other official international feeds (if freely published) |
| USA | ABC News Live, NBC News NOW, CBS News 24/7, Bloomberg Television, LiveNOW from FOX, Fox Weather, Scripps News, NewsNation (if free), Yahoo Finance, NASA, CNBC/Fox Business (only if free official) |
| New York | ABC News Live, NBC News NOW, CBS News 24/7, Bloomberg Television, Fox Weather (NY-headquartered), PIX11, ABC7 New York, NBC New York, CBS News New York, News 12 / NY1 (only if free and official) |
| World | Al Jazeera English, WION, NDTV 24x7, NHK World-Japan, Arirang, Reuters, India Today, TRT World, France 24, DW News, Sky News Australia, ABC News (Australia), CNA (Channel NewsAsia) |

Tasks:
- [ ] Only `approved: true` channels from `data/live-channels.json`. Sources: the broadcaster's own YouTube live stream, or its own officially published public HLS stream.
- [ ] **Quota-safe status checks:** store each channel's `liveVideoId`; check daily with `videos.list` (1 unit: `liveBroadcastContent`, `regionRestriction`). Re-discover a live ID with `search.list` only when the stored one has ended, at most weekly. HLS channels are checked by fetching the manifest.
- [ ] Hide channels that are offline or blocked in Kenya.
- [ ] `/live` page: regional rows of 16:9 cards (logo, name, country flag, red "LIVE" dot) and a "Now watching" player. Live TV row on Explore's home.
- [ ] Live mode in the player: no progress saving, no seek bar for live HLS.

Acceptance:
- Each region shows ≥ 10 verified channels, or the report states the shortfall and why.
- No lifestyle/fashion/beauty/cooking/talk-show/kids channels; news first in every row.
- No empty region headings; every live card is visible (16:9, non-zero height).
- Every visible channel plays in Maurice's browser in Kenya, or is hidden.
- Each channel is traceable to the broadcaster's own page or channel.
- Zero console errors; Playwright screenshots at 1440 and 375 px.

---

## Phase 6c — Sports (football, basketball, combat, rugby only)

**Goal:** official sports highlights, replays and documentaries for exactly four sports. Part A (channel research) is done; approved channels are in `data/youtube-sources.json`.

| Sport | Official sources (approved list) |
|---|---|
| Football | Premier League, LaLiga, Bundesliga, Serie A, Ligue 1, FIFA, CAF, UEFA (where it publishes highlights), Harambee Stars / FKF if official |
| Basketball | NBA, EuroLeague, FIBA, Basketball Africa League (BAL) |
| Combat | UFC, PFL, ONE Championship, Matchroom Boxing, Top Rank, DAZN Boxing |
| Rugby | World Rugby (incl. HSBC SVNS / Kenya Shujaa), Six Nations, Premiership Rugby, URC, Super Rugby, official national-team channels |

Tasks:
- [ ] Ingest approved sports channels only; all other sports are excluded.
- [ ] Data: `sport` (`football` | `basketball` | `combat` | `rugby`), `league`, `videoKind` (`highlights` | `full-match` | `documentary` | `live`), `publishedAt`.
- [ ] Sports are exempt from the 20-minute minimum; keep ≥ ~2 minutes (skip shorts/teasers).
- [ ] **Geo-blocking:** exclude videos whose `regionRestriction` blocks Kenya.
- [ ] Daily incremental refresh (`playlistItems`), newest first.
- [ ] `/sports` page with a sport switcher (Football · Basketball · Combat · Rugby). Rows per sport: Latest Highlights, Full Matches & Replays, By League/Promotion, Documentaries. Landscape cards with league logo, date and duration.
- [ ] "Watch live in Kenya" panel per league from `data/sports-where-to-watch.json` (hand-curated; Maurice verifies it before it's shown). State clearly that most live matches are not free.
- [ ] Sports stay out of Maurice's and RGee's recommender homes unless they opt in later; they appear on `/sports` and in Explore.

Acceptance:
- Sports rows contain only the four sports; no geo-blocked videos.
- A daily refresh adds new highlights within quota.
- Zero console errors; Playwright screenshots at 1440 and 375 px.

---

## Phase 7 — Search and browse

**Goal:** find anything fast across the full catalog.

Tasks:
- [ ] `/search` with server-side SQLite FTS5 search behind an API route, debounced, results under 100 ms.
- [ ] Filters: kind, genre, topic (incl. sport), decade, length bucket, language, HD only, Free to watch only, provider; respects the "Free only" toggle.
- [ ] Results update as you type; empty state suggests popular titles; "did you mean" for no results.
- [ ] Sensitive titles appear blurred in results.
- [ ] **Smarter search (requested 5 Dec, 14:58).** Search currently matches titles only: "EPL" returns just 7 videos because it can't map EPL to the Premier League, and actors, studios and streaming services find nothing useful. Make it understand:
  - **People:** actors, directors, creators and writers (e.g. "tom hardy", "christopher nolan", "viola davis"). Needs credits data: top ~15 billed cast plus director(s)/creators per title from TMDB (`append_to_response=credits` or `/credits`). Refetch only for titles with a TMDB id; resumable, low concurrency, memory-safe, run as a background job. New tables: `people` (id, name, aliases, popularity, profilePath), `title_people` (title_id, person_id, role, billing_order, character).
  - **Companies and networks:** production companies and TV networks (e.g. "A24", "HBO", "Marvel Studios", "BBC", "Showmax Originals") from TMDB `production_companies` and `networks` (reuse the stored detail payloads if they already hold them; otherwise fetch in the same refetch). New tables `companies`, `title_companies`.
  - **Streaming services:** service names resolve to the Kenya provider filter using the provider data already stored (e.g. "netflix", "prime video", "showmax", "disney+", "apple tv"). Also "free", "youtube", "archive", "nasa".
  - **Channels, leagues and teams (free videos):** index channel name, league and team names (Premier League, LaLiga, NBA, UFC, Six Nations, Harambee Stars, etc.) and match them in titles and descriptions.
  - **Aliases / synonyms table** (hand-curated, easy to extend): EPL → English Premier League; UCL → Champions League; KPL → Kenyan Premier League; AFCON → Africa Cup of Nations; BAL → Basketball Africa League; sci-fi → science fiction; rom-com → romantic comedy; docu → documentary; k-drama → Korean drama; nollywood → Nigerian films; etc.
  - **Query understanding (rule-based, no paid APIs, no LLM calls):** parse a query into entities + filters, e.g. "netflix thrillers", "tom hardy movies", "free documentaries", "90s comedies", "short horror", "a24 horror", "premier league highlights", "movies like dark" (uses `tmdbRecommendationIds` and keyword/genre overlap).
  - **Also index** TMDB keywords and overviews (lower `bm25` weight than titles and names), plus YouTube/Archive descriptions for free videos.
  - **Result layout (grouped):** Top result, Titles, People ("Actor · 42 titles"), Companies & Networks, Services, Channels & Leagues. Clicking a person/company/service/channel opens a filtered grid page (`/person/[slug]`, `/company/[slug]`, `/service/[slug]`, `/channel/[slug]`) using the normal card rules, filter chips and paging.
  - **Ranking:** exact title > exact entity name > prefix > word match > fuzzy. Boosts for popularity, Kenya availability and free-playable titles; a slight taste boost for the active profile, but never hide results.
  - **Autocomplete** dropdown in the nav search box (top ~6 suggestions labelled Title / Person / Company / Service; keyboard navigable; debounced).
  - **Typo tolerance:** "did you mean" and fuzzy matches via a precomputed vocabulary of title/person/company words (edit distance ≤ 2, SymSpell-style delete index in SQLite), staying indexed.
  - **Database rule:** FTS5 plus indexed joins only; no full-table scans; entity counts precomputed at export. Report the increase in `catalog.db` size (expect tens of MB).
  - Search results follow the artwork card rules (landscape 16:9 for landscape art, no black bars); see Parallel backlog item 0.

Acceptance:
- Search returns results in < 100 ms against the full catalog.
- Filters combine correctly, including HD only + Free to watch.
- **Smart-search tests (Playwright, 1440 and 375 px, zero console errors):**
  - "tom hardy" → a Person result plus his titles; "christopher nolan" → Person + films.
  - "a24" and "hbo" → Company/Network results with their titles.
  - "netflix thrillers" → only thrillers available on Netflix in Kenya.
  - "showmax" → the Showmax catalogue grid.
  - "epl" → hundreds of Premier League videos (not 7); "kpl" → Kenyan Premier League; "nba" and "ufc" likewise.
  - "nollywood" → Nigerian films and series; "k-drama" → Korean dramas.
  - "movies like dark" → Dark's recommendations; "free documentaries" → free documentaries only.
  - Typos: "christofer nolan" and "free documentries" both suggest the right query.
  - p95 latency < 100 ms on the dev server; autocomplete responds in < 80 ms.

---

## Phase 8 — My List, Continue Watching and suggestions

**Goal:** personal history per profile, feeding the recommenders.

Tasks:
- [ ] Watchlist and watch progress in localStorage, namespaced per profile.
- [ ] Continue Watching row (most recent first; hides items > 95% watched) and My List page.
- [ ] Manual "I've watched this" toggle for catalog-only titles.
- [ ] **Remove (reported 5 Dec, 14:26):**
  - **Saved / My List:** the + button toggles to ✓ ("In My List"); clicking it again removes the title (cards, hover preview, detail modal, hero). Each card on the My List page has a remove (×) button on hover/focus (always visible on mobile).
  - **Watched / Continue Watching:** each card has "Remove from history", which clears its progress; it disappears from Continue Watching and Watched.
  - A "Clear all" for each section, with a confirmation dialog.
  - "Undo" toast for 5 s after any removal.
  - All per profile; removals also feed `suggest.ts` (a removed title no longer counts as a positive signal).
- [ ] **Fix: My List / Watched cards** show YouTube thumbnails inside portrait frames with black bars. Use the card rules (landscape 16:9 cards for landscape art; portrait only for real posters).
- [ ] Export/import lists as JSON.
- [ ] `src/lib/suggest.ts` (per profile): "Because you watched X" from `tmdbRecommendationIds`; Top Picks scored by genre/keyword overlap with watched, watchlisted and thumbs-up titles (weighted by rating and popularity, penalised by thumbs-down / "Not for me"); "More like this"; falls back to the profile's taste rows when there's no history. Must respect each profile's language/kind settings.

Acceptance:
- The three profiles' lists, progress and suggestions are completely separate.
- Data survives reloads and browser restarts.
- Rating titles visibly changes that profile's Top Picks.

---

## Phase 9 — Polish, QA and legal page

Tasks:
- [ ] Accessibility pass (focus states, alt text, aria labels, WCAG AA contrast, keyboard row navigation, reduced motion).
- [ ] SEO basics: metadata per page, Open Graph images, `robots.txt`, sitemap.
- [ ] `/about` page: what the site is, content sources and licensing, attributions, contact.
- [ ] Performance: image sizes, lazy rows, bundle check.
- [ ] Error boundaries on every route.
- [ ] Deferred items: classic TV episode grouping; review uncertain matches; better artwork for unmatched Archive uploads.
- [ ] **Rights audit (gate for Phase 10, added 5 Dec).** Archive licences are uploader-asserted, so audit every playable title before the site goes public:
  1. Count Archive/direct items per collection and licence type, including how many rely on a trusted collection with no licence URL.
  2. Flag Archive items that match a well-known TMDB title (high popularity or vote count) or were made by a major studio, and Archive items dated 1978 or later.
  3. Flag YouTube items that look like full copyrighted films but come from a channel that is not the studio or distributor.
  4. Write everything to `data/rights-audit.json`, report counts per category, and list the 50 most suspicious items with reasons.
  5. **Hide flagged items** from rows, search, heroes and playback until Maurice reviews them. Never delete; keep a `rights_status` field (`ok` | `flagged` | `reviewed-ok`) on each source so reviewed items stay visible.
  6. Re-run it as part of the weekly rebuild so new uploads are checked too.
- [ ] Full QA checklist in `docs/qa-checklist.md`; run it and report.

Acceptance:
- Lighthouse ≥ 90 for accessibility and best practices; ≥ 85 for performance on mobile.
- Every QA item passes or is logged as an open issue.

---

## Phase 10 — Deploy to watch.mauriceokeyo.com

Tasks:
- [ ] **LAUNCH ORDER (decided 7 Dec: limited usage left this week, so reach a live site with the fewest steps, then automate).**
  - **Stage A: launch (do this first, nothing else):** (1) rights-review bulk approval and the catalog export with the audit applied; (2) passcode gate plus noindex; (3) load the catalog into Turso and point the site at it (the adapter already exists); (4) push to the private GitHub repo; (5) Vercel import and environment variables; (6) DNS CNAME and HTTPS; (7) one smoke test on the live URL.
  - **Until Stage B, refreshes are manual from Maurice's PC:** add `npm run publish`, which runs the incremental ingest, the export, verification, pushes the new catalog to Turso and calls `/api/revalidate`; together with `npm run refresh:daily` this gives the same updates as the scheduled jobs. Document both commands in `PROGRESS.md`.
  - **Stage B: automation (decided 7 Dec: the refresh must run in the cloud so Maurice can start it from any browser, because he is often away from his PC).** Build in this order and stop at each checkpoint:
    1. **Light live job (build first; needs no big state).** Every 6 hours (cron) plus a manual **Run workflow** button. It checks every approved live channel (`videos.list` in batches of 50; HLS manifests), writes only a small `live_status` table in Turso (about 80 rows) and never rebuilds the catalog. The site reads `live_status` (cache of 5 minutes or less) instead of the status baked into `live-channels.json`. Under 3 Actions minutes per run.
    2. **Measure the Turso upload cost.** Maurice reports account-level Usage → Rows written after the 7 Dec upload (the per-database page showed 0). If an upload costs about 0, build design A; if it costs millions, build design B.
    3. **Design A (uploads don't count): full-file refresh in CI.** A `refresh` workflow with a manual **Run workflow** button plus a daily cron: restore CI state → `refresh:daily` → rights audit → export → verify → `push-turso` (staging, verify, live) → `/api/revalidate` → save state. Target 30 minutes or less per run. Sports and new uploads are covered by the daily run.
    4. **Design B (uploads count): delta publishing.** Same workflow, but write only new or changed rows (titles, facets, search rows, pools) to Turso; the full rebuild runs weekly at most. Report the measured write cost per run before enabling the daily cron.
    5. **CI state.** The gitignored working databases (API caches, raw TMDB, YouTube cache, credits; about 400 MB) are seeded once from Maurice's PC into a private GitHub Release asset (or the Actions cache) and refreshed after each successful run. If the state is missing or corrupt, the job stops and reports; it never silently falls back to a full re-ingest.
    6. **Secrets.** When needed, post ONE checklist of the exact GitHub secret names (repo → Settings → Secrets and variables → Actions). Use the narrowest Turso credential that works; never ask for tokens in chat.
    7. **Budget and visibility.** Keep Actions usage under about 1,500 minutes a month (measure the first week). Failed runs email Maurice. The `/status` page shows each job's last success, duration and catalog age.
    8. **Rollback.** The previous catalog stays live if any step fails.
  - Maurice starts a refresh by opening github.com → his repo → Actions → the workflow → Run workflow.
  - **Deferred until after launch:** the Phase 9 mobile performance pass, the full QA checklist run, applying the classic TV grouping, artwork improvements, extra accessibility polish, and any new features. Don't start them before Stage A is live unless one blocks it.
- [x] **Branding: OkeyoFlix favicon** (10 Dec): `src/app/icon.svg`, `icon.png` (512), `apple-icon.png` (180, square, solid #191A23), `favicon.ico` (16/32/48); default Next.js icons removed.
- [x] **Favourite YouTube channels** (asked 10 Dec; built 10 Dec, goes live with the next publish; open decisions in PROGRESS.md). Channels: Sports: Sporty TV (official), Manchester United (official), UEFA Champions League (official highlights), Premier League (official highlights). Docs: Veritasium, Dr Insanity, Docureal. Sporty TV also goes into Live TV (Kenya), because it sometimes shows live football.
  1. `data/channels.json`: `name`, `section` (`docs` or `sports`), `profiles`, optional `live: true`. Adding a channel later is a one-line edit.
  2. Resolve each name to the official channel ID with the YouTube API. Ingest from the channel's uploads playlist (`playlistItems`, about 1 unit per 50 videos), not search. Stay within the daily quota.
  3. Legal gate, as always: only official or creator-owned channels. Check Docureal and any channel that may re-upload other people's films. Keep a video only if the channel is the rights holder or the content is clearly its own; if doubtful, hide the item and list it for Maurice. Never add MovieBox-type or pirate sources.
  4. Keep only embeddable videos and run the existing playability check.
  5. Show them in the matching rows: Sports > Football for highlights, the free YouTube docs rows for Veritasium, Dr Insanity and Docureal. Each channel also gets its own row, "More from <channel>".
  6. Sporty TV live: a Kenya Live TV channel with its official logo, status through the `live_status` job. If its live stream is not embeddable, show a "Watch on YouTube" fallback, never a broken player.
  7. Add the channel uploads to the daily refresh workflow so new videos appear on their own.
  8. Report in under 15 lines: videos kept, videos hidden (with reasons), and any channel Maurice must decide on.
- [ ] **Gate: do not deploy until the Phase 9 rights audit has run and every flagged item is hidden or reviewed.** Also deploy with search engines kept out: `robots.txt` disallow-all and `noindex` meta (personal site).
- [ ] **When you reach this phase, post ONE short checklist of exactly what you need from Maurice** (GitHub repo name and visibility, Vercel account, Turso account and token, DNS access for mauriceokeyo.com), and keep working on everything that doesn't depend on those.
- [ ] Push to a GitHub repo (ask Maurice for the name and visibility). `data/catalog.db` stays out of git.
- [ ] Catalog hosting: Turso free tier (SQLite-compatible). Confirm current free-tier limits and Maurice's approval first; verify all queries are indexed. **Write budget (7 Dec): the free plan allows about 10M row writes a month and the first full load may cost up to ~7M, so until delta publishing exists only ONE full publish per month is safe (the publish script stops at 90%). Lock the catalog (rights decisions included) BEFORE the first upload. Daily and 6-hourly refreshes must write only changed rows (deltas) so they fit: build that in Stage B and measure the real cost in the Turso dashboard after the first load.** *(Turso was acquired by Supabase on 2 Oct 2026; its pricing page still lists a free plan with 100 databases and 5 GB, and both companies say nothing changes. Keep the catalog a plain SQLite file and the catalog adapter swappable, so moving provider is a config change, not a rewrite.)*
- [ ] Walk Maurice through importing the repo into Vercel and adding environment variables.
- [ ] **Access gate (decided 7 Dec; Maurice can opt out):** a simple passcode page in front of the whole site (`SITE_PASSCODE` environment variable, httpOnly secure cookie lasting a year), so only Maurice and RGee can use it. Exempt: static assets and `/api/revalidate` (which uses its own secret). Plus `robots.txt` disallow-all and `noindex`.
- [ ] **Deployment runbook.** Do everything that needs nothing from Maurice first (workflows, CI state, swap with rollback, revalidate endpoint, status page, passcode gate, `vercel.json`, environment variable inventory), then post ONE checklist of what Maurice must do, and keep working while he does it. Order:
  1. Rights review finished and the catalog re-exported with the audit applied (the gate above).
  2. GitHub: private repo `okeyoflix`; Maurice signs in when `git push` opens the browser. Never ask for tokens in chat.
  3. Turso: free account; load the catalog (tell Maurice whether the Windows route needs WSL); create a read/write token for the jobs and a read-only token for the website.
  4. Vercel (Hobby, free, non-commercial personal use): import the repo; Maurice enters the environment variables in the Vercel dashboard himself (TMDB, YouTube, Turso URL and token, `SITE_PASSCODE`, revalidate secret). Secrets never go in chat or in git.
  5. GitHub repo secrets for the Actions jobs (same keys, job-side).
  6. DNS: a CNAME for `watch` on mauriceokeyo.com to the target Vercel shows; verify HTTPS.
  7. Smoke test on the live URL, then enable the schedules and trigger each job once by hand.
- [ ] **Scheduled refreshes (approved 5 Dec; scheduler decided 7 Dec).** Use **GitHub Actions cron, NOT Vercel Cron**: on Vercel Hobby a cron job may run only once a day, can fire anywhere inside the scheduled hour, and a more frequent expression fails the deployment. All jobs are incremental and stay within the free YouTube, TMDB, Turso and GitHub limits:

  | Job | Frequency | Notes |
  |---|---|---|
  | Sports highlights (approved sports channels, `playlistItems` incremental) + `regionRestriction` check | Every 6 hours | ~40 units per run |
  | Live TV status check (`videos.list`, batches of 50; HLS manifest checks) | Every 6 hours | Hide offline channels |
  | New uploads from approved documentary/free channels; Archive new items | Daily | ~150 units per day |
  | TMDB trending, new releases, KE watch providers for recently changed titles | Daily | Keeps recommender rows current |
  | Playability re-check (YouTube `videos.list` batches; Archive HEAD) | Weekly | Low concurrency |
  | Full catalog rebuild + export + atomic swap | Weekly | Must finish well within the 6-hour GitHub Actions job limit; incremental where possible |

  - Every job logs quota used and fails safely (the previous catalog stays live if a job fails).
  - Turso: write only changed rows (row-write budget); never full-table rewrites on daily jobs. The weekly full rebuild builds a new catalog off-line, verifies it (row counts, sample queries, no unreviewed rights flags), then swaps it in atomically and keeps the previous version for rollback. Before choosing the swap method, confirm how Turso counts row writes for a bulk import of the whole file.
  - **Freshness targets:** sports highlights and Live TV status visible on the site within 6 hours of the source; new uploads, TMDB trending/new releases and Kenya providers within 24 hours; playability, rights audit and full rebuild weekly.
  - **Live status is cheap and separate:** the 6-hourly live check writes only a small `live_status` table (about 80 rows), read with a cache of 5 minutes or less. It never triggers a catalog rebuild.
  - **CI working state:** the working databases (API caches, raw TMDB, YouTube cache, credits) are gitignored and too large for git. Persist them between runs with the GitHub Actions cache (or a private release asset); the job restores, runs incrementally, saves. If restore fails, the job stops and reports (it never silently does a full re-ingest that would burn API quota).
  - **Actions minutes budget:** keep total use under about 1,500 minutes a month (a free account's private repos get a monthly quota of about 2,000; confirm in GitHub Settings → Billing). Measure each job's runtime in the first week and adjust cadence to fit. If it doesn't fit: keep the light jobs light, run the heavy rebuild only weekly, and as a last resort either run the weekly rebuild from Maurice's PC or make the repo public (unlimited free minutes; code visible, secrets stay secret; add a keep-alive, because scheduled workflows in public repos are disabled after 60 days without repository activity).
  - **Cache refresh after an update:** the job calls a protected `/api/revalidate` (secret header, exempt from the passcode gate) so cached pages pick up the new catalog; hero decks and row pools follow the catalog version (`poolVersion`). The footer shows "Catalog updated <time>".
  - **Visibility:** a `/status` page (behind the passcode) shows the last successful run and duration per job, catalog version and age, YouTube units used today and Actions minutes used this month. Failed workflow runs email Maurice (GitHub default) and are shown on `/status`.
- [ ] Until deployment, Maurice can run `npm run refresh:daily` locally to get the same daily update (add this script).
- [ ] Give Maurice the exact DNS record for the subdomain (CNAME → Vercel); verify HTTPS.
- [ ] Post-deploy smoke test on the live URL (home for each profile, Free, a detail page, both player types, Live TV, Sports, search).

Acceptance:
- The site loads over HTTPS at the chosen subdomain.
- Scheduled refreshes have run once successfully (visible in the Actions history and on `/status`).
- **Freshness test after deploy:** trigger each job by hand once; new sports highlights and Live TV status show on the site within the targets above; a deliberately failed job leaves the previous catalog live and appears on `/status`.
- Without the passcode, no page or API (except static assets and `/api/revalidate`) is reachable; search engines are told to stay away.

---

## Phase 11 (optional, later) — Accounts and sync

Only if Maurice asks:
- Supabase (free tier): magic-link auth; move watchlist, progress and feedback from localStorage to the database so they sync across devices.
- Optional "Request a title" form.
- Optional PWA install so it feels like an app on phones and TVs.
