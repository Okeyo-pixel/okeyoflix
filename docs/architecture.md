# Architecture (revision 3)

## Data flow

```mermaid
flowchart LR
  subgraph Sources
    TMDB[TMDB API<br/>genres, keywords, recommendations,<br/>trending, watch providers KE]
    YT[YouTube Data API<br/>uploads playlists of approved channels]
    IA[Internet Archive<br/>whole collections + item metadata]
    DIR[Wikimedia Commons, NASA video,<br/>Blender open movies]
  end

  subgraph Config["Hand-edited config"]
    YS[data/youtube-sources.json<br/>approved channels only]
    LC[data/live-channels.json<br/>approved live channels only]
    PR[src/config/profiles.ts<br/>rule-based rows]
    IC[src/config/ingest.ts<br/>quality, quota, collections]
  end

  subgraph Ingestion["scripts/ (npm run ingest) - batched, resumable"]
    ITM[ingest-tmdb.ts]
    IYT[ingest-youtube.ts<br/>incremental, quota-budgeted]
    IIA[ingest-archive.ts<br/>per collection, best MP4]
    IDR[ingest-direct.ts<br/>commons / nasa / blender]
    MATCH[match.ts<br/>title + year + runtime ±10%]
    GRP[group-series.ts<br/>classic TV to series/seasons/episodes]
    ALL[ingest.ts<br/>merge, derive, order sources, validate]
    HC[check-live.ts<br/>live health check]
  end

  subgraph Data["data/"]
    T[(catalog: titles.json<br/>or catalog.sqlite above 5,000 titles)]
    P[providers.json]
    YC[youtube-cache.json<br/>per-channel cursor]
    MR[match-review.json]
    LV[live-channels.json<br/>isOnline, lastCheckedAt]
  end

  subgraph Next["Next.js server components"]
    LIB[src/lib/catalog.ts<br/>storage-agnostic interface:<br/>resolveRule, page, search]
    PAGES[home, browse, genres, search, title, live]
  end

  subgraph Browser["Browser"]
    SUG[suggest.ts]
    PLAYER[Player: VOD with fallback,<br/>live mode]
    LS[(localStorage)]
  end

  TMDB --> ITM
  PR --> ITM
  YS --> IYT
  YT --> IYT --> YC
  IA --> IIA
  DIR --> IDR
  IC --> IIA & IYT & MATCH
  ITM & YC & IIA & IDR --> MATCH
  IIA --> GRP --> ALL
  MATCH --> ALL
  MATCH -.uncertain.-> MR
  ALL --> T & P
  LC --> HC --> LV
  T & P & LV --> LIB --> PAGES --> PLAYER
  PAGES --> SUG
  LS <--> SUG
  LS <--> PLAYER
```

## Source selection per title

```mermaid
flowchart TD
  A[Title] --> B{Approved YouTube<br/>video matched?}
  B -- yes --> C[youtube first, then archive/direct fallback]
  B -- no --> D{Archive or direct file passes<br/>quality + licence rules?}
  D -- yes --> E[archive / direct]
  D -- no --> F[external: catalog-only + Where to watch KE]
```

Player: play `primarySource`; on error (removed, embedding disabled, file missing) switch to the next
source and show "Playing backup source". Series with `episodes[]` play per episode.

## Live TV

- `LiveChannel` (types.ts): `youtube-live` (broadcaster's own channel, embedded through
  `youtube.com/embed/live_stream?channel=<id>`, no per-title quota) or `official-hls` (only a URL the
  broadcaster publishes on its own site). No third-party IPTV lists.
- `check-live.ts` marks `isOnline` / `lastCheckedAt`; offline channels are hidden. Event-driven channels
  (NASA, Olympics) are flagged `expectedAlwaysOn: false`.
- Player live mode: no progress saving, no seek bar for live HLS.

## Rule-based rows

Rows are definitions (`Row.source`): `rule` (evaluated against the catalog), `personal`
(Continue Watching, My List), `suggestion` (Top Picks, Because You Watched) and `live` (Live TV).
`RowRule` also filters by `topics` (e.g. sports) and Archive `collections`.

## Catalog storage and scale

- Expected size is tens of thousands of titles (see PROGRESS.md estimate), well past the 5,000-title
  threshold, so Phase 2 starts on SQLite (better-sqlite3) behind the storage-agnostic `catalog.ts` interface.
- Rows show ~40 titles; Browse, Search and Genre pages page through the full catalog (server-side
  pagination; search via an index built from the DB, not a giant client bundle).

## YouTube quota and policy

- No `search.list` per title. Per channel: `playlistItems` (50 per unit) + `videos.list` with
  `contentDetails,status` (50 per unit, includes `embeddable`).
- Incremental: `youtube-cache.json` keeps the newest video id per channel; refresh reads only newer uploads.
  First run is capped at `maxVideosPerChannel` and a daily budget, and resumes the next day.
- YouTube's API policy requires stored API data to be refreshed within 30 days: weekly re-ingestion covers it.

## Entities

```mermaid
erDiagram
  PROFILE ||--o{ ROW : rows
  ROW ||--|| ROW_SOURCE : "rule / personal / suggestion / live"
  ROW_SOURCE }o--o{ TITLE : resolved
  ROW_SOURCE }o--o{ LIVE_CHANNEL : "live rows"
  TITLE ||--|{ PLAYBACK_SOURCE : "sources, ordered"
  TITLE ||--o{ EPISODE : "series that play in-site"
  EPISODE ||--|{ PLAYBACK_SOURCE : sources
  TITLE ||--o{ WATCH_PROVIDER : "providers.json (KE)"
  TITLE }o--o{ TITLE : tmdbRecommendationIds
  PROFILE ||--o{ WATCH_STATE : localStorage
  PROFILE ||--o{ WATCHLIST_ENTRY : localStorage
```

## Key rules

- Ingestion is the only code that calls external APIs; the running site reads local data.
- A `youtube` source may only come from a channel with `approved: true`; a live channel is shown only if `approved: true`.
- Archive items need licence info (or a collection Maurice has explicitly trusted).
- Uncertain matches go to `data/match-review.json`; they are never guessed.
- Personal state stays in `localStorage`, namespaced per profile.
