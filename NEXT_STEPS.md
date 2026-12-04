# NEXT_STEPS.md — Instructions from Maurice (read fully before continuing)

> **Claude Code:** after acting on any section, mark it **"✅ Done (commit <hash>)"** so completed instructions are never re-applied. Always re-read this file at the start of each phase.
>
> **Status at this version (5 Dec, 00:45):**
> - Sections 1–6: ✅ applied. Do not redo them; just keep them in effect.
> - Section 7: **in progress.** Finish it without stopping.
> - Section 8: **next.** Start it right after Section 7.
> - Section 9: **after Section 8**, do ONLY step 9.4 Part A (research and draft lists for approval). The build (Part B) happens after Phase 6.
> - Phase 5 must not start until Maurice says "continue".

**Standing actions:**
1. Keep `docs/ui-spec.md` in sync with Section 4 and any UI changes in later sections.
2. `CLAUDE.md` must contain under "How we work": *"All UI work must follow docs/ui-spec.md."*
3. Record decisions in `PROGRESS.md` (Decisions / Open issues).
4. Commit after each section is complete.

---

## 1. Phase 2 checkpoint decisions — ✅ applied

| Topic | Decision |
|---|---|
| Catalog file (`data/catalog.db`, 56 MB) | Keep it **local and out of git** for now. Hosting is decided at Phase 10 (leaning towards Turso free tier, see Section 2). |
| Classic TV episode grouping (12 of 471 grouped) | **Defer to Phase 9** (polish). Logged as an open issue. |
| Uncertain matches (2,218 in `data/match-review.json`) | Leave unmerged. Review in Phase 9. |
| Sports channels | Still deferred. Sports rows may stay empty; hide empty rows in the UI. |
| Archive artwork for unmatched uploads | Phase 9. |

## 2. Standing rule — database efficiency (for Phase 10, Turso free tier) — ✅ in effect

The free tier allows about 500M row reads per month, and a full-table scan reads all ~55,000 rows. Always:
- Every catalog query must use an index, or SQLite FTS5 for search. **No full-table scans on page load.**
- Pre-compute home-page rows and row pools at ingestion time rather than computing them per request.
- In development, log rows read per query so heavy queries are visible.

## 3. Working setup — ✅ in effect

- Maurice runs `npm run dev` himself in a separate terminal. **Do not start another dev server.** After each phase, tell him which URLs to open.
- **All visual checks use the Playwright MCP browser against http://localhost:3000** (the dev server), never a separate production build. Screenshot at 1440px and 375px.
- Zero console errors and **zero Next.js dev "Issues"** is an acceptance criterion for every section and phase.
- Keep checkpoint reports short: a summary table, the acceptance results, a visual-check line, and any decisions needed.
- Lighthouse is approved as a dev dependency; run mobile audits yourself.

---

## 4. UI/UX SPEC (mirrored in docs/ui-spec.md) — ✅ in effect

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
- Top nav transparent over the hero, fading to solid `--bg` after scrolling about 80px, with a dark top gradient scrim so links stay readable.
- Links: Home, Free, Series, Movies, Documentaries, Live TV, Sports, My List. Search icon expands into an input. Profile avatar dropdown: switch profile, manage profiles, "Free only" toggle, "Always show sensitive content".
- Mobile: bottom tab bar (Home, Free, Search, Live TV, My List).

**Profile picker ("Who's watching?")**
- Centred grid of large square avatars: Maurice, RGee, Explore. Hover: lime border and slight scale.

**Hero / billboard**
- Full-bleed backdrop (100% width, ~56.25vw tall, capped ~85vh, object-fit: cover) with a bottom fade into `--bg`.
- Content in the lower-left third, below the nav: title (2 lines max), 2–3 line synopsis, badges (HD, year, rating, Free or provider).
- Buttons: **Play** (lime) for free titles or **Where to watch** for paid titles, plus **More info** (grey).
- Trailer autoplays muted after ~3 s, cross-fading over the backdrop, scaled to cover with no black bars and pointer-events: none. Mute toggle at the bottom-right beside a rating chip. Pause when scrolled out of view.
- No layout shift: reserve the hero height before media loads.

**Rows**
- Portrait posters (2:3) for movies and series. **Landscape 16:9 cards** for YouTube/Wikimedia documentaries without TMDB art, Continue Watching and Live TV. **Never crop a landscape thumbnail into a portrait frame.**
- Size: about 7–8 posters per row at 1440px, 6 at 1024px, 3 at 375px.
- Desktop: rows page left/right with chevrons on hover, plus page-indicator dashes. Leave a partly visible edge card as a scroll hint.
- Mobile: native swipe with scroll-snap.
- Hover (desktop, ~400 ms delay): card enlarges (~1.4x) into a preview with backdrop, primary action (Play or Where to watch), **+ My List**, **thumbs-up / thumbs-down**, **"Not for me"**, expand (opens the modal), and meta (match %, length, quality, genres). Edge cards expand inwards.
- "Top 10 today" row with large outlined numbers.
- Continue Watching: thin lime progress bar.
- Badges: "Free" (lime); provider logo(s); "Not streaming in Kenya"; "LIVE" with a red dot; "HD" chip.
- Posters must always fill their frame (proper placeholder if no art exists).
- Hide any row that has no titles.

**Title detail**
- Large centred **modal** over the page, with its own URL (`/title/[slug]`).
- Contents: backdrop or trailer header; Play or Where to watch; + My List; thumbs; synopsis; cast; genres; "Episodes" with a season dropdown for series; "More like this"; "About"; full Kenya Where-to-watch panel (subscription / rent / buy / free).

**Player**
- Full-screen black player; controls auto-hide after 3 s; lime scrubber; back arrow; title; next episode; quality badge; a "Playing backup source" note when falling back. "Next episode" countdown for series.

**Browse and search**
- Genre pages with a genre dropdown header. Filter chips: decade, length, HD only, Free to watch.
- Search results update as you type; the empty state suggests popular titles.

**Motion and loading**
- Card hover 200–300 ms ease-out; modal fade and scale.
- Skeleton shimmer while loading; lazy-load rows; blur placeholders for images. CLS about 0.

**Accessibility**
- Full keyboard navigation (arrows within rows, Enter to open, Esc to close); visible lime focus ring; reduced-motion support (no autoplay, no scaling).

### 4.4 Responsive targets
375px, 768px, 1024px and 1440px.

### 4.5 Out of scope for now
Sports content (deferred), accounts/sync (Phase 11), classic TV grouping and Archive artwork (Phase 9).

---

## 5. Phase 3 feedback (4 Dec) — ✅ applied

- **5.1** Visual self-checking with Playwright (now via Section 3 rules).
- **5.2** "Free" tab at `/free` with all ~40,000 playable titles: genre rows, then a full grid with filter chips and infinite scroll. A global per-profile "Free only" toggle. *(The "homes lead with free content" rule now applies to **Explore only**; see Section 7.)*
- **5.3** Fresh home screen on every refresh: ~200-title pools per row, a weighted random sample of ~40, a slight row-order shuffle (first 2 rows fixed), a random hero from a hero pool, no repeats on a page, and the last ~3 heroes remembered per profile. Continue Watching, My List and Top 10 stay stable.
- **5.4** Poster sizing; RGee taste accuracy (Teen row requires teen keywords; Soapy Dramas excludes fantasy/sci-fi); English or Kenya-available titles preferred in profile rows.
- **5.5** Hero banner fixes (now part of Section 4.3).

## 6. Fixes (5 Dec) — ✅ applied

- **6.1** Posters now render on the dev server.
- **6.2 Sensitive content (standing rule):** explicit/exploitation titles stay in rows, grids, search and title pages, but posters and backdrops are **blurred** with a dark overlay, an eye-slash icon and "Sensitive content — tap to reveal" (like Telegram/X). A tap reveals for the session only. Never used as hero or a row's first visible title; no autoplay; Play asks for confirmation. Per-profile "Always show sensitive content" setting (default OFF). Flag `isSensitive`; rules in `src/lib/rules.ts`.
- **6.3** Medical, police and crime procedurals are hard-excluded from Soapy Dramas (ER must not appear), and there's a per-row manual "exclude" list in `profiles.ts`.

---

## 7. Personal recommender profiles — ✅ Done (commit c5b225a)

### 7.1 Scope
- EXPLORE profile, the /free page and the "Free only" toggle: **unchanged.**
- MAURICE and RGEE profiles become personal **recommenders**: their homes suggest the most captivating titles in each person's tastes, **regardless of streaming service** (Netflix, Prime, Showmax, free, etc.). Free titles appear when they're good matches but are not prioritised.

### 7.2 Recommendation quality (Maurice and RGee rows)
- Quality bar for taste rows: movies with vote average >= 7.0 and >= 300 votes; series with >= 7.0 and >= 200 votes (tunable in `profiles.ts`). Hidden-gem rows may go lower on votes but not on rating.
- Rank by a **captivation score**: Bayesian-weighted rating, plus taste-match strength (genre + keyword overlap with the profile's tastes and seed titles), plus a small boost for trending or recent titles. Shuffle within the top pool on each refresh.
- Row set:
  1. Top Picks for <Name>
  2. One row per taste (Maurice: Psychological Thrillers, Epic Fantasy & Political Drama, Mind-Bending Mysteries, Documentaries; RGee: Soapy Dramas, Teen Movies & Series)
  3. "Because you liked <Seed title>" rows
  4. Critically Acclaimed in Your Genres
  5. Hidden Gems in Your Genres
  6. New & Trending in Your Genres
  7. Binge-Worthy Series (multi-season, high-rated, in their genres)
  8. Continue Watching and My List (stable)
- No generic rows (Trending, Free to Watch, generic genre rows) on these two homes; those live in Explore and Free.
- Hero: a top-scored taste match, from any service.

### 7.3 Availability display
- Every card and the hero show where to watch: "Free" (plays here), Kenya provider logo(s), or "Not streaming in Kenya".
- Titles not streaming in Kenya are allowed but ranked slightly lower.

### 7.4 Feedback to improve suggestions
- Thumbs-up / thumbs-down and "Not for me" (hide) on cards and in the modal, stored per profile.
- These and My List adjust that profile's genre/keyword weights and feed the suggestions engine (Phase 8). Hidden titles never reappear for that profile.

### 7.5 Fixes from screenshots
- Fix the Next.js dev "Issues" (3 were showing). Zero is required.
- YouTube/Wikimedia documentaries: use 16:9 landscape cards, or TMDB poster art when matched. Never crop into portrait.
- "The Man with the Golden Arm" shows an empty purple block: fix image fallback and aspect handling.

### 7.6 Acceptance
- Maurice's and RGee's homes contain only taste-matched, high-quality titles across services; no generic rows.
- Explore and Free unchanged.
- Every card shows availability.
- No cropped landscape thumbnails; no broken poster blocks.
- Zero Next.js issues; Playwright screenshots at 1440 and 375 px on localhost:3000.

---

## 8. Infinite scrolling rows + language fix — ✅ Done (commit 0a91cc3)

### 8.1 Endless rows (all profiles, and on the Free, Series, Movies and Documentaries pages)
- As the user scrolls down, keep loading NEW rows so the page never runs out, like a feed.
- Load rows in batches of about 5 when the user is ~1.5 screens from the bottom (IntersectionObserver), with skeleton rows while loading.
- Extra rows come from the profile's tastes. For Maurice and RGee, all extra rows must stay taste-matched and pass the 7.2 quality bar. Examples:
  - "Because you liked <title>" with a different seed or high-rated title each time
  - Sub-genre and keyword rows (e.g. "Twisty Time-Travel Stories", "Royal Courts & Power Struggles", "Slow-Burn Romance", "High-School Drama")
  - Decade rows within their genres ("90s Thrillers", "2010s Teen Romances")
  - "More from <director/creator>" and "Starring <actor>" rows for liked titles
  - Country/language rows only where the profile allows them
- Explore and Free: cycle through all genres, decades, kinds, languages and mixed rows.
- No title repeats across rows on the same page during a session (track shown IDs).
- When a profile genuinely runs out of qualifying titles, show "You've reached the end — explore more" with links to Explore and Free, then the footer.
- The footer appears only at the true end; it must not block the feed.
- Performance: virtualise rows far off-screen (unmount their images) so memory stays low after hundreds of rows. Each batch uses indexed queries (Section 2).
- Batches also follow the "fresh on refresh" behaviour (5.3).

### 8.2 Fix: language/kind leakage into Maurice and RGee rows
- Anime and Japanese-language titles (e.g. Tokyo Revengers, Kamisama Kiss, Given, Horimiya) are appearing in RGee's "Hidden Gems in Your Genres". Anime and K-drama belong in Explore only unless a profile opts in.
- Exclude kids/family animation (e.g. GOAT) from Maurice and RGee taste rows.
- Add per-profile "allowed languages" and "exclude kinds" settings in `profiles.ts` (defaults: English plus Kenya-available; exclude anime and kids animation).

### 8.3 Acceptance
- Continuous scrolling loads new relevant rows for at least 30 batches without slowdown, console errors or duplicate titles.
- No anime or kids animation in Maurice's or RGee's rows.
- Playwright check on localhost:3000 at 1440 and 375 px, including a long-scroll test.

**Report back** briefly after Section 8 (summary table, acceptance results, visual-check line, URLs to open), then do Section 9.4 Part A. Do not start Phase 5.

---

## 9. Live TV by region + Sports (football, basketball, combat, rugby) — Part A ✅ Done (commit 4dce4f0), approved by Maurice (5 Dec); Part B after Phase 6

Legal rule (unchanged): only official broadcaster or rights-holder streams and channels. No IPTV aggregator lists, no re-upload channels, no unofficial match streams.

### 9.1 Live TV — regions and candidate channels
Organise Live TV into these regional rows (plus a "Kenya" row first for all profiles). The candidates below must each be **verified** as the broadcaster's own official channel and currently live. Drop any that aren't, and suggest replacements.

| Region | Candidates to verify |
|---|---|
| Kenya | Citizen TV, NTV Kenya, KTN News, K24, KBC Channel 1, TV47 |
| Africa | Africanews, SABC News, eNCA, Channels TV, Arise News, TVC News |
| Europe | DW News, France 24 (English), Euronews, Sky News, TRT World, GB News |
| China | CGTN (and any other official English-language CGTN/CCTV live feed) |
| USA | ABC News Live, NBC News NOW, CBS News 24/7, Bloomberg Television, LiveNOW from FOX, NASA (live) |
| New York | PIX11, ABC7 New York, NBC New York, CBS News New York (only if they publish official free live streams; many NY locals are app-only, so verify) |
| World | Al Jazeera English, WION, NDTV 24x7, NHK World-Japan, Arirang, Reuters |

- Sources: official YouTube live embeds, or the broadcaster's own public HLS stream where it publishes one for public use.
- **Quota-safe status checks:** don't call YouTube search per channel per day (100 units each). Store each channel's known live video ID; check it daily with `videos.list` (1 unit, `liveBroadcastContent` + `regionRestriction`). Only re-discover a channel's live ID with search when its stored ID has ended, and at most weekly.
- Hide channels that are offline or blocked in Kenya (`regionRestriction` for KE).
- UI: Live TV page with regional rows of 16:9 cards (logo, channel name, country flag, red "LIVE" dot), plus a "Now watching" player. Live mode: no progress saving, no seek bar for live HLS.

### 9.2 Sports — ONLY these four
**Football (soccer), basketball, combat sports, rugby.** Nothing else. The earlier 47-channel sports list must be filtered to these four, and other sports dropped.

| Sport | Official channels to verify (examples) |
|---|---|
| Football | Premier League, LaLiga, Bundesliga, Serie A, Ligue 1, FIFA, CAF, UEFA (where it publishes highlights), Harambee Stars / FKF if official |
| Basketball | NBA, EuroLeague, FIBA, Basketball Africa League (BAL) |
| Combat | UFC, PFL, ONE Championship, Matchroom Boxing, Top Rank, Bellator (if still active), DAZN Boxing |
| Rugby | World Rugby (incl. HSBC SVNS / Kenya Shujaa), Six Nations, Premiership Rugby, URC, Super Rugby, Springboks/All Blacks official channels |

- Content: official **highlights**, full-match replays where the league publishes them free, sports documentaries, and official free live streams (rare; include only if official).
- Sports are **exempt from the 20-minute minimum** (highlights are short). Keep a minimum of ~2 minutes to skip shorts and teasers.
- **Geo-blocking:** many league highlights are blocked in Kenya. Check `regionRestriction` and exclude videos that can't play in KE.
- Freshness: sports channels refresh **daily** (incremental `playlistItems`, cheap). Newest first.
- UI: a Sports page with a sport switcher (Football · Basketball · Combat · Rugby). Rows per sport: Latest Highlights, Full Matches & Replays, By League/Promotion (e.g. Premier League, NBA, UFC, SVNS), Documentaries. Landscape 16:9 cards with league logo, date and duration.
- Live matches: show a small info panel "Watch live in Kenya" per league listing the official Kenyan broadcaster(s). Research these, mark them unverified, and get Maurice's approval before showing them.
- Sports stay out of Maurice's and RGee's recommender homes unless they later opt in; they live on the Sports page and in Explore.

### 9.3 Data model
- Use the existing `LiveChannel` type (add `region`, `liveVideoId`, `lastCheckedAt`, `isOnline`, `blockedInKE`).
- Add `sport` (`football` | `basketball` | `combat` | `rugby`), `league`, `videoKind` (`highlights` | `full-match` | `documentary` | `live`) and `publishedAt` to sports titles.

### 9.4 Order of work
**Part A — do now (after Section 8), no UI build:**
1. Verify the Live TV candidates (9.1) and the sports channels (9.2). Produce `data/live-channels.json` and update `data/youtube-sources.json`, with every new entry `approved: false` plus a one-line justification, grouped by region or sport.
2. Report a short table: verified, dropped (with reason), suggested replacements, and estimated daily YouTube quota use.
3. Wait for Maurice's approval.

**Part B — after Phase 6 (player) is complete:**
4. Ingest the approved sports channels, build the Live TV and Sports pages, health checks and daily refresh.
5. Acceptance: every approved live channel plays in Maurice's browser (Kenya) or is hidden; sports rows only contain the four sports; no geo-blocked videos; zero console errors; Playwright screenshots at 1440 and 375 px.
