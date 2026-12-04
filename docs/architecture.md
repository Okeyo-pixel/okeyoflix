# Architecture

## Data flow

```mermaid
flowchart LR
  subgraph Sources
    IA[Internet Archive<br/>Advanced Search + metadata]
    YT[YouTube Data API<br/>official channels]
    TMDB[TMDB API<br/>discover, similar, providers KE]
  end

  subgraph Ingestion["scripts/ (npm run ingest)"]
    IIA[ingest-archive.ts]
    IYT[ingest-youtube.ts]
    ITM[ingest-tmdb.ts]
    ALL[ingest.ts<br/>merge, de-dupe, validate]
  end

  subgraph Data["data/ (committed JSON)"]
    T[titles.json]
    R[rows.json]
    P[providers.json]
    YS[youtube-sources.json<br/>curated, hand-edited]
  end

  subgraph Next["Next.js (server components)"]
    LIB[src/lib/catalog.ts<br/>typed data access]
    PAGES[src/app pages<br/>home, title, search]
  end

  subgraph Browser["Browser (client components)"]
    PLAYER[Player: archive MP4 / YouTube embed]
    LS[(localStorage<br/>profile, My List, progress)]
  end

  IA --> IIA --> ALL
  YT --> IYT --> ALL
  YS --> IYT
  TMDB --> ITM --> ALL
  ALL --> T & R & P
  T & R & P --> LIB --> PAGES
  PAGES --> PLAYER
  PLAYER <--> LS
  PAGES <--> LS
```

## Key rules

- Ingestion is the only code that talks to external APIs; the running site reads local JSON.
- `PlaybackSource.type` of `archive` or `youtube` is only ever set by the Archive / YouTube
  ingesters from approved sources. TMDB-only titles are always `external` (catalog-only).
- Personal state (profile choice, My List, watch progress) lives in `localStorage`, namespaced
  per profile. Phase 11 (optional) would move it to Supabase.

## Entity relationships

```mermaid
erDiagram
  PROFILE ||--o{ TASTE : has
  ROW }o--o{ TITLE : "titleIds"
  TITLE ||--o| PLAYBACK_SOURCE : "plays via"
  TITLE ||--o{ WATCH_PROVIDER : "providers.json (KE)"
  PROFILE ||--o{ WATCH_STATE : "localStorage"
  PROFILE ||--o{ WATCHLIST_ENTRY : "localStorage"
  WATCH_STATE }o--|| TITLE : titleId
  WATCHLIST_ENTRY }o--|| TITLE : titleId
```
