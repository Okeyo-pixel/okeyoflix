# PROGRESS.md

## Current phase

Phase 1 — Data model approved; scope expansion (revision 3) done. Waiting for Maurice's channel approvals before Phase 2.

## Completed

- Phase 0: complete. `npm run check-keys` reports OK for TMDB and YouTube (verified).
- Phase 1: data model + three profiles APPROVED by Maurice. Revision 3 (scope expansion) complete; waiting on channel approvals.

### Phase 1 — revision 3 (scope expansion: catalog size, Live TV, Sports)

- **Maurice's decisions:** approved the 17 recommended YouTube channels plus Journeyman Pictures, Timeline, Real Stories, Popcornflix and The Film Detective (22 approved); Kino Lorber dropped; Free Documentary left unapproved pending the finding (Quintus Studios GmbH, Berlin; mostly licensed factual content, plus some own productions).
- data/youtube-sources.json: 147 channels (22 approved, 125 proposed with pproved: false and a one-line justification, grouped: documentary, studio-film, classic-film, archive, africa, science, sports). Ids verified through the YouTube API; the API has no verified-badge, so 'official' rests on name, country, size and the justification.
- data/live-channels.json: 28 draft live channels (all pproved: false).
- Types: LiveChannel, LiveCategory, Episode, Title.episodes/topics/collections, direct playback source (Wikimedia/NASA/Blender), RowRule.topics/collections, live row type, YouTubeChannelSource.group/approvedBy.
- Config: src/config/ingest.ts now holds YouTube quota settings, the Archive collection list and licence policy, SQLite threshold. Shared rows added: Live TV, Sports: Replays & Highlights, Sports Documentaries.
- BUILD_PLAN: Phase 2 rewritten (SQLite, collections, direct sources, series grouping, incremental quota-budgeted YouTube), new **Phase 6b Live TV**, Phase 7 rewritten for full-catalog search, notes added to Phases 4, 5, 6.
- One-off research spent about 1,100 YouTube quota units (channel lookups, 8 channel searches, 297 units sampling upload lengths).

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

## Open issues

- **Maurice to approve channels** in `data/youtube-sources.json` (125 proposed) and `data/live-channels.json` (28 draft).
- **YouTube quota:** all 147 channels hold about 4.4M videos; a full scan would take weeks of quota. Plan: cap 2,000 newest uploads per channel plus a daily budget (see the estimate in the revision-3 report). A free quota-increase request may be wanted later.
- **Archive licence policy:** only items with a licenseurl are accepted unless Maurice adds trusted collections (e.g. prelinger, nasa) in `ARCHIVE_CONFIG.trustedCollections`. Collection ids `film_noir`, `documentaries`, `us_national_archives`, `blendermovies` returned 0 hits and must be confirmed.
- **Sports where-to-watch:** TMDB has no league data; needs a hand-curated, Maurice-verified `data/sports-where-to-watch.json`.
- **Live TV:** no official HLS URLs added yet (none verified); the Entertainment category is empty until sourced. A YouTube live lookup costs 100 units per channel.
- **State-run broadcasters** (CGTN, TRT, KBC, VOA, Al Jazeera Documentary) are proposed; Maurice to include or exclude.
- **New dependency:** `better-sqlite3` will be added in Phase 2 (approved in principle by the >5,000 rule).

- Maurice to confirm the rewritten Phase 2, 6b and 7 plan and the size estimate.
- `AGENTS.md` was generated by create-next-app/Next 16; kept as-is.
