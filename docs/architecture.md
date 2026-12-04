# Architecture (revision 2)

## Data flow

```mermaid
flowchart LR
  subgraph Sources
    TMDB[TMDB API<br/>genres, keywords, recommendations,<br/>trending, watch providers KE]
    YT[YouTube Data API<br/>uploads playlists of approved channels]
    IA[Internet Archive<br/>search + item metadata]
  end

  subgraph Config["Hand-edited config"]
    YS[data/youtube-sources.json<br/>approved channels only]
    PR[src/config/profiles.ts<br/>rule-based rows]
    IC[src/config/ingest.ts<br/>quality + match thresholds]
  end

  subgraph Ingestion["scripts/ (npm run ingest)"]
    ITM[ingest-tmdb.ts<br/>catalog pool from row rules + seeds]
    IYT[ingest-youtube.ts<br/>playlistItems, about 1 unit / 50 videos]
    IIA[ingest-archive.ts<br/>best MP4, licence + quality rules]
    MATCH[match.ts<br/>normalised title + year + runtime ±10%]
    ALL[ingest.ts<br/>merge, derive fields, order sources, validate]
  end

  subgraph Data["data/ (committed JSON)"]
    T[titles.json]
    P[providers.json]
    YC[youtube-cache.json]
    MR[match-review.json<br/>uncertain matches for Maurice]
  end

  subgraph Next["Next.js server components"]
    LIB[src/lib/catalog.ts<br/>loads JSON, resolves RowRules]
    PAGES[pages: home, browse, title, search]
  end

  subgraph Browser["Browser (client components)"]
    SUG[src/lib/suggest.ts<br/>top picks, because you watched]
    PLAYER[Player: primary source,<br/>auto-fallback to next source]
    LS[(localStorage<br/>profile, My List, progress)]
  end

  TMDB --> ITM
  YS --> IYT
  YT --> IYT --> YC
  IA --> IIA
  PR --> ITM
  IC --> IIA & MATCH
  ITM & YC & IIA --> MATCH
  MATCH --> ALL
  MATCH -.uncertain.-> MR
  ALL --> T & P
  T & P --> LIB --> PAGES
  PAGES --> PLAYER
  PAGES --> SUG
  LS <--> SUG
  LS <--> PLAYER
```

## Source selection per title

```mermaid
flowchart TD
  A[Title in catalog] --> B{Approved YouTube<br/>video matched?}
  B -- yes --> C[sources = youtube, then archive if any]
  B -- no --> D{Archive item passes<br/>quality + licence rules?}
  D -- yes --> E[sources = archive]
  D -- no --> F[sources = external<br/>catalog-only + Where to watch KE]
```

Player (Phase 6): play `primarySource`; on error (removed, embedding disabled, file missing)
switch to the next source and show "Playing backup source".

## Rule-based rows

Rows are definitions (`Row.source`), not stored lists:

- `rule`: a `RowRule` (kind, genres, keywords, decade, lengthBucket, originalLanguage,
  qualityLabel, playable, year/rating/popularity bounds, `similarToSeeds`, `any` unions,
  sort, limit) evaluated against `titles.json` by `src/lib/catalog.ts`.
- `personal`: Continue Watching / My List, computed in the browser.
- `suggestion`: Top Picks / Because You Watched, computed in the browser by `suggest.ts`.

Ingestion derives its TMDB queries from the same rules (genre names to ids via `/genre/list`,
keywords via `/search/keyword`, seeds via `/search`), so adding a row only needs a rule.

## Entity relationships

```mermaid
erDiagram
  PROFILE ||--o{ ROW : "rows (profiles.ts)"
  ROW ||--|| ROW_SOURCE : "rule / personal / suggestion"
  ROW_SOURCE }o--o{ TITLE : "resolved at request time"
  TITLE ||--|{ PLAYBACK_SOURCE : "sources, ordered"
  TITLE ||--o{ WATCH_PROVIDER : "providers.json (KE)"
  TITLE }o--o{ TITLE : tmdbRecommendationIds
  PROFILE ||--o{ WATCH_STATE : "localStorage"
  PROFILE ||--o{ WATCHLIST_ENTRY : "localStorage"
  WATCH_STATE }o--|| TITLE : titleId
  WATCHLIST_ENTRY }o--|| TITLE : titleId
```

## Key rules

- Ingestion is the only code that calls external APIs; the running site reads local JSON.
- YouTube is never searched per title (100 units each). Approved channels' uploads playlists
  are read once, cached in `data/youtube-cache.json`, and matched locally.
- A `youtube` source may only come from a channel with `approved: true`.
- Uncertain matches go to `data/match-review.json`; they are never guessed.
- Personal state stays in `localStorage`, namespaced per profile.
