# PROGRESS.md

## Current phase

Phase 2 — Ingestion: FULL RUN done and reported (2026-12-04). Decisions received; waiting for Maurice's UI/UX spec before Phase 3.

## Completed

- Phase 0: complete. `npm run check-keys` reports OK for TMDB and YouTube (verified).
- Phase 1: data model + three profiles APPROVED by Maurice. Revision 3 (scope expansion) complete; waiting on channel approvals.
- Phase 2: pilot approved; full ingestion complete.

### Phase 2 — full ingestion (2026-12-04)

- **Result:** 55,169 titles (40,079 playable in-site, 15,090 catalog-only with KE provider links where TMDB has them). 49,385 movies/videos, 5,784 series. 23,996 playable documentaries. Quality: 31,474 HD, 8,605 SD, 0 Low. 2,644 titles have Kenya providers. 0 validation failures.
- **Primary source:** YouTube 32,343 · Archive 7,393 · Wikimedia 343 · external 15,090. 83 titles have more than one source (YouTube + Archive fallback now proven on real data).
- **Inputs:** YouTube read 162,900 uploads from 100 approved channels and kept 35,721 (20 min or longer, embeddable, public). Archive accepted 8,256 (feature_films 3,276, prelinger 2,199, nasa 2,207, classic_tv 471, others 103). Wikimedia accepted 317 of 1,928 examined. TMDB holds 12,581 detail records.
- **Matching:** 40,182 candidates; 2,249 auto-accepted, 2,218 sent to review (`data/match-review.json`), 35,715 standalone (mostly YouTube documentaries with no TMDB entry, as expected). Duplicates dropped: YouTube 3,378, Archive 702, direct 4.
- **Cost:** about 6,500 YouTube units (estimated from 162,900 uploads at 50 per call, two calls per page; within one day's 8,500 budget; the YouTube stage now logs its own unit count per run), about 64,000 TMDB requests in total, about 30,000 Archive requests. Wall time about 4 h across stages.
- **Idempotent/resumable:** each stage stops at `--max-minutes` and resumes from SQLite state. A repeat merge took 14 s (40,182/40,182 match-cache hits, 0 API calls).
- **New files:** `scripts/ingest-tmdb.ts`, `ingest-direct.ts` (Wikimedia), `group-series.ts`, `export-catalog.ts` (`npm run export-catalog`), `status.ts`, `inspect.ts`, `reset-tmdb-queries.ts`, `src/lib/rules.ts`, `src/lib/catalog.ts` (browse/search/paginate over the full catalog).
- **Fixes during the run:** Archive advancedsearch fails past 10,000 results (HTTP 507), so it now uses the cursor-based scrape API. Wikimedia rate limits (HTTP 429) are handled with pacing and backoff. Trusted collections skip the licenseurl search filter (NASA went from 199 to 2,207). Playable titles take runtime from the file, not TMDB. A match cache was added. The CC0/PD-mark year safeguard (described under Decisions) was added.
- **Storage:** the working DB `data/catalog.sqlite` (330 MB, all API caches) stays gitignored. The site reads a slim export `data/catalog.db` (titles only, brotli-compressed JSON, 56 MB), which is gitignored until the hosting decision (see Open issues).

### Phase 1 — revision 3 (scope expansion: catalog size, Live TV, Sports)

- **Maurice's decisions:** approved the 17 recommended YouTube channels plus Journeyman Pictures, Timeline, Real Stories, Popcornflix and The Film Detective (22 approved); Kino Lorber dropped; Free Documentary left unapproved pending the finding (Quintus Studios GmbH, Berlin; mostly licensed factual content, plus some own productions).
- data/youtube-sources.json: 147 channels (22 approved, 125 proposed with pproved: false and a one-line justification, grouped: documentary, studio-film, classic-film, archive, africa, science, sports). Ids verified through the YouTube API; the API has no verified-badge, so 'official' rests on name, country, size and the justification.
- data/live-channels.json: 28 draft live channels (all pproved: false).
- Types: LiveChannel, LiveCategory, Episode, Title.episodes/topics/collections, direct playback source (Wikimedia/NASA/Blender), RowRule.topics/collections, live row type, YouTubeChannelSource.group/approvedBy.
- Config: src/config/ingest.ts now holds YouTube quota settings, the Archive collection list and licence policy, SQLite threshold. Shared rows added: Live TV, Sports: Replays & Highlights, Sports Documentaries.
- BUILD_PLAN: Phase 2 rewritten (SQLite, collections, direct sources, series grouping, incremental quota-budgeted YouTube), new **Phase 6b Live TV**, Phase 7 rewritten for full-catalog search, notes added to Phases 4, 5, 6.
- One-off research spent about 1,100 YouTube quota units (channel lookups, 8 channel searches, 297 units sampling upload lengths).

### Phase 2 — pilot (done; full run NOT started)

- Maurice approved 78 more channels (documentary, science, africa, archive, studio-film, classic-film) plus Free Documentary: 100 approved, 47 sports deferred (`approved: false`), 0 other unapproved.
- Added `better-sqlite3` (approved) and `@types/better-sqlite3`. Catalog + caches live in SQLite (`data/pilot.sqlite`, gitignored). The YouTube cache is a SQLite table (`yt_videos`, `yt_cursor`) instead of `data/youtube-cache.json`.
- Scripts: `scripts/ingest.ts` (orchestrator, `npm run ingest -- --pilot`), `ingest-youtube.ts`, `ingest-archive.ts`, `scripts/lib/{util,db,tmdb}.ts`. Run on Node's native TypeScript; `tsconfig` gained `allowImportingTsExtensions`.
- Pilot: 10 approved YouTube channels (newest 100 uploads each) + Archive `feature_films` and `fadimandocumentaries`, capped at about 500 candidates. Output: `data/pilot-report.json`, `data/match-review.json`.
- Bugs found and fixed by auditing the pilot: noise filter stripped "free" from titles, mid-title years like `| 2022 |` were ignored (caused a wrong match), multi-part uploads were deduped as copies, TMDB runtime 0 overrode the real runtime.
- Matching rules: title similarity (bigram Dice, >= 0.8), year (exact 1.0, +-1 0.9, +-2 0.75, else 0.4; unknown year 0.85, or 0.95 if the upload is within a year of the TMDB release), runtime within 10% (1.0), 25% (0.85), else 0.5. Accept >= 0.9, review 0.6-0.9, below 0.6 stays a standalone title. Multi-part uploads are never auto-merged.
- Archive collection ids: `Film_Noir` (not `film_noir`) is the real id; `bbs_documentary` and `fadimandocumentaries` are the licensed documentary collections; `naraweb` still has 0 licensed movies.
- Not yet exercised by real data: the YouTube-primary + Archive-fallback merge (the pilot found 0 titles present on both).
- Not in the pilot: TMDB discover/genre ingestion, catalog-only titles, KE watch providers, series grouping, Wikimedia/NASA/Blender direct sources.

### Phase 1 — what was done (revision 2, after Maurice's review)

- `src/lib/types.ts`: revised model. `Title` gained releaseDate, originalLanguage, popularity, voteCount, keywords, tmdbRecommendationIds, trendingRank, and computed decade, lengthBucket, qualityLabel; `sources: PlaybackSource[]` + computed `primarySource` replace `playback`. `RowRule`, `Row` (rule / personal / suggestion), `ResolvedRow`, `YouTubeChannelSource`, `MatchReviewEntry` added; `DiscoverQuery`/`Taste` removed.
- `src/lib/derive.ts`: pure helpers for decade, length bucket, quality label, source ordering.
- `src/config/profiles.ts`: three profiles (Maurice 4 rows, RGee 2 rows, Explore 8 mixed + 18 movie-genre + 14 TV-genre rows) and shared rows.
- `src/config/ingest.ts`: quality/matching thresholds (include-Low flag, 20-min minimum, ±10% runtime, match confidence).
- `data/youtube-sources.json`: draft list of 24 channels, ids verified against the YouTube API, **all `approved: false`**.
- `docs/architecture.md` and `BUILD_PLAN.md` (profiles section, Phases 2, 3, 4, 6, 7, 8) updated.

### Phase 0 — what was done

- Node v24.20.0, npm 11.19.0, git 2.53.0 confirmed.
- Next.js 16.5.0 app (TypeScript strict, Tailwind 4, App Router, ESLint, `src/`).
- Scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `format`, `format:check`, `ingest` (stub until Phase 2), `check-keys`.
- Prettier added (`.prettierrc.json`, `.prettierignore`).
- `.gitignore` ignores `.env` and `.env*.local`; `.env.example` is committed (placeholders only).
- `src/config/site.ts` holds the site name constant (`SITE_NAME`, default "OkeyoFlix").
- `scripts/check-keys.ts` calls TMDB and YouTube once each and prints OK/FAIL.

### Files changed

`package.json`, `.gitignore`, `.env.example`, `.prettierrc.json`, `.prettierignore`, `PROGRESS.md`,
`src/config/site.ts`, `src/app/layout.tsx`, `scripts/check-keys.ts`, `scripts/ingest.ts` (stub),
plus the create-next-app scaffold.

## Decisions

- Package name is `okeyoflix` (the folder name "Personal Netflix" is not a valid npm name). The scaffold was generated in a temp folder and copied in.
- Scripts under `scripts/` run with Node's built-in TypeScript support (Node 24), reading `.env.local` via `--env-file-if-exists`. No `tsx`/`dotenv` dependency added.
- Only new dependency beyond the scaffold: `prettier` (dev), which is in the plan.

### Phase 1 decisions

- **Folder structure:**
  ```
  src/app/            routes: / (profile picker + home), /series, /movies, /documentaries, /genres/[genre],
                      /my-list, /search, /title/[slug], /watch/[slug], /about
  src/components/     UI: nav, hero, row, card, player, skeletons
  src/config/         site.ts, profiles.ts, ingest.ts
  src/lib/            types.ts, derive.ts, catalog.ts (loads JSON, resolves RowRules), suggest.ts, storage
  scripts/            ingest.ts, ingest-tmdb.ts, ingest-youtube.ts, ingest-archive.ts, match.ts, check-keys.ts
  data/               titles.json, providers.json, youtube-sources.json, youtube-cache.json, match-review.json
  docs/               architecture.md, qa-checklist.md
  ```
- Profiles: `maurice`, `rgee` (display name "RGee"), `explore` (all genres). The "Partner" placeholder is gone.
- Rows are rule-based (`RowRule`, with `any` unions and `similarToSeeds`); there is no `rows.json`. Row rules also drive ingestion (genre names → TMDB ids at ingest time), so there is a single source of truth.
- Playback: `sources[]` ordered YouTube (approved) → Archive → `external`; `primarySource = sources[0]`; the player falls back automatically (Phase 6).
- Archive sources record a `license` string (required) in addition to the fields Maurice listed, to enforce "skip unclear licence".
- `trendingRank` added to `Title` so the Trending row is a normal rule. `minYear: "current"` supports "New This Year".
- YouTube quota plan: uploads playlists only (no `search.list`), cached in `data/youtube-cache.json`; local matching; uncertain matches to `data/match-review.json`.
- "Hidden gems" `maxPopularity: 30` is a guess on TMDB's popularity scale; tune after the first ingest.
- Shared row order: Continue Watching, Top Picks, Because You Watched, My List, Trending, Free to Watch, Documentaries (hidden when empty; duplicates by id shown once). Profile rows come first.

### Phase 2 decisions

- Archive licence policy (b) applied: CC BY-family, CC0 or PD-mark accepted; the old `licenses/publicdomain/` URL alone is rejected; `prelinger` and `nasa` are trusted collections. **Extra safeguard:** CC0/PD-mark items dated 1978 or later are rejected, because works from that year onward are automatically copyrighted.
- Uncertain matches are left unmerged (standalone titles) and logged for review.
- Hidden Gems cutoff left at 30 for now (no row fell short).
- Blender open movies are all under 20 min, so they yield 0 under the feature-length rule.

## Open issues

- **Catalog hosting (Maurice, 2026-12-04):** `data/catalog.db` (56 MB) stays LOCAL and out of git. Hosting is decided at Phase 10; Maurice is leaning towards a hosted SQLite-compatible DB such as Turso. Until then the site runs locally against the file.
- **Series grouping is weak (deferred to Phase 9, per Maurice):** classic_tv produced only 12 series / 67 episodes; most of the 471 items lack episode markers and remain standalone titles. Improve with title-based grouping.
- **2,218 uncertain matches** in `data/match-review.json`: left unmerged (Maurice's decision); review in Phase 9.
- **Content mix:** the "documentary" count includes long news/talk uploads from broadcaster channels (e.g. Al Jazeera, K24, US National Archives lectures). Rows sort by popularity, so impact is limited; per-channel topic tags could refine this.
- **Sports rows are empty** (sports deferred by decision): `sports` and `sports-documentaries` show 0 in all three profiles. Every other row of every profile has at least 30 titles.

- **Maurice to approve channels** in `data/youtube-sources.json` (125 proposed) and `data/live-channels.json` (28 draft).
- **YouTube quota:** all 147 channels hold about 4.4M videos; a full scan would take weeks of quota. Plan: cap 2,000 newest uploads per channel plus a daily budget (see the estimate in the revision-3 report). A free quota-increase request may be wanted later.
- **Archive licence policy:** only items with a licenseurl are accepted unless Maurice adds trusted collections (e.g. prelinger, nasa) in `ARCHIVE_CONFIG.trustedCollections`. Collection ids `film_noir`, `documentaries`, `us_national_archives`, `blendermovies` returned 0 hits and must be confirmed.
- **Sports where-to-watch:** TMDB has no league data; needs a hand-curated, Maurice-verified `data/sports-where-to-watch.json`.
- **Live TV:** no official HLS URLs added yet (none verified); the Entertainment category is empty until sourced. A YouTube live lookup costs 100 units per channel.
- **State-run broadcasters** (CGTN, TRT, KBC, VOA, Al Jazeera Documentary) are proposed; Maurice to include or exclude.
- **Archive licences are uploader-asserted.** Pilot accepted items include famous studio films flagged public domain (e.g. Royal Wedding 1951, Till the Clouds Roll By 1946, The Snows of Kilimanjaro 1952). Needs a policy decision before the full run.

- Maurice to confirm the rewritten Phase 2, 6b and 7 plan and the size estimate.
- `AGENTS.md` was generated by create-next-app/Next 16; kept as-is.
