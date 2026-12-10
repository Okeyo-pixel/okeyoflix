# PROGRESS.md

## Waiting on Maurice

0. **At the PC / on GitHub (10 Dec; `gh` and `vercel` CLIs are not installed here, so Claude can't do these):** (a) GitHub Actions secrets: `YOUTUBE_API_KEY`, `TURSO_LIVE_DATABASE_URL`, `TURSO_LIVE_AUTH_TOKEN` (live job), plus for the refresh job `TMDB_API_READ_TOKEN`, `TURSO_ORG`, `TURSO_PLATFORM_TOKEN`, `REVALIDATE_SECRET`; (b) Vercel: `REVALIDATE_SECRET` must equal the `.env.local` one (revalidate gave 401), `TURSO_AUTH_TOKEN` = `VERCEL_TURSO_AUTH_TOKEN` from `.env.local`, then redeploy and confirm; (c) seed CI state: upload `ci-state/catalog.sqlite.gz` and `credits.sqlite.gz` to a new private-repo release tagged `ci-state` (pre-release); (d) after (b) works, say so and the old read-write Turso token gets invalidated.

1. **Stage A checklist:** GitHub done. **Turso done (7 Dec, 08:10):** `okeyoflix-catalog` loaded from `catalog-20261207050009.db` (2,585,467 rows, 328 MB; group `default` in Frankfurt), staging and live verified (21 tables, FTS), read-only website token checked (reads work, writes refused); `VERCEL_TURSO_DATABASE_URL` / `VERCEL_TURSO_AUTH_TOKEN` are in `.env.local`. Row-write cost not visible yet (the usage API still shows 0 for everything right after the push); Maurice to read Usage → Rows written on the dashboard later. Ledger charged the worst case (6,886,362), so no second push this month. Next: Vercel import + env vars, then DNS.

**Turso free tier: only ONE full publish per month is safe** until delta publishing exists. A full push may cost about 6.9M of the 10M monthly row writes (2.58M rows plus index entries, uploaded to staging and copied to live; Turso's docs don't say whether uploads count). `push-turso` charges each push to `data/turso-ledger.json` before uploading and refuses a second push in the same month. A failed push is never retried automatically. **Stage B must write only changed rows** (BUILD_PLAN.md Phase 10). After the first push, check Usage → Rows written on the Turso dashboard; if uploads turn out not to count, set `TURSO_UPLOAD_ROW_COST=0` in `.env.local`.

**Rights review (decided 7 Dec):** Maurice approved `group:archive-pre-1931` (80 films, US public domain). All other groups stay hidden: archive-1931-1963-studio 420, archive-1931-1963-other 34, archive-1964-1977 56, archive-1978-plus 292, youtube-full-match 21 (823 in total). Review entries live in `data/rights-review.json` (`"group:<id>"` or a single source key; a single item's own entry beats its group's).

## Current phase

**Phase 10 Stage A (launch), 7 Dec.** Per the token-economy rule, the Phase 9 performance pass, QA run, applying the TV grouping and artwork wait until after launch. Stage B (Actions jobs, CI state, versioned swap + rollback, `/status`, `live_status` table) comes after launch.

- **Branding (10 Dec):** OkeyoFlix favicon and app icons added in `src/app` (file convention; the default Next.js icons are gone). Checked on a production build: `/icon.svg`, `/favicon.ico`, `/icon.png`, `/apple-icon.png` all 200 and the icon links render on `/`, `/unlock` and a title page.

- **Stage B step 3 (design A) built, not yet run:** `.github/workflows/refresh-daily.yml` (manual button; the daily cron is commented out until the first run passes and is timed) restores CI state, ingests, checks live, audits, exports, pushes to Turso, saves state, commits changed `data/*.json` (providers.json is read by the site at runtime, so a push redeploys) and revalidates. `scripts/ci-state.ts` (`pack` / `restore` / `save`) keeps `catalog.sqlite` + `credits.sqlite` as gzipped assets (112 MB) on release `ci-state`; missing or corrupt state stops the job. `refresh-6h.yml` and `refresh-weekly.yml` are old disabled stubs, now superseded; Maurice to approve deleting them. Needs a Turso platform token in Actions (it creates and deletes databases; Turso has no narrower token for that).

- **Favourite YouTube channels (10 Dec, built; reaches the site with the next publish or cloud refresh):** `data/channels.json` (one line per channel) -> `npm run sync-channels` (also first step of `refresh:daily` and the cloud workflow) resolves the handle and adds it to `youtube-sources.json`; the normal ingest reads the uploads playlist. Optional `keepOnly` / `hide` regexes are the legal gate; `sync-channels -- --report` writes `data/channels-report.json`. Kept: Sporty TV 135 (44 league-footage videos hidden), Manchester United 148, Veritasium 242 (>= 8 min), Dr Insanity 104, Docureal 32 (71 hidden). "More from <channel>" rows: docs on Maurice and Explore, sports on Sports > Football. Premier League and UEFA were already approved. Sporty TV is in Live TV (Kenya) with its channel logo; `live_status` now has an `embeddable` column and a non-embeddable live stream shows "Watch on YouTube". Decisions for Maurice: (1) Sporty TV = `@sportytvafrica` (`@sportytvofficial` is a 59-subscriber junk channel), confirm; (2) no separate official "UEFA Champions League" channel exists (the one found has 16 subscribers); UCL highlights come from the approved `@uefa` row; (3) Docureal: only its own "Minute by Minute" series is shown; the other 71 films need your yes (remove `keepOnly` in channels.json) once you're satisfied it owns or licenses them.

- **/status page (10 Dec):** `src/app/status/page.tsx` shows when the live job last wrote `live_status` (falls back to the baked file time) and the served catalog's export time (the daily refresh), cached 5 min. Old stubs `refresh-6h.yml` and `refresh-weekly.yml` removed (approved). New `REVALIDATE_SECRET` generated in `.env.local`; Vercel and the GitHub secret must get the same new value.

### Phase 10 Stage B step 1 (2026-12-10)

- **Upload cost measured:** account-level Turso `rows_written` is 0 after two full pushes (7 and 10 Dec), so uploads don't count. `TURSO_UPLOAD_ROW_COST=0` in `.env.local`, ledger reset. **Stage B design A** (full-file refresh in CI). `npm run publish` took 29 min on 10 Dec (push verified, Turso still 0 rows written). **Open issue:** its last step `revalidate` got HTTP 401, so `REVALIDATE_SECRET` in Vercel differs from `.env.local`; Maurice to align them.
- **Live job:** the `live_status` table lives in its own small database `okeyoflix-live` (the catalog database is re-created on every push, which would wipe it). `npm run setup-live-db` creates it (one-off); `npm run live-status` (check-live `--turso --write`) writes about 80 rows. Workflow `.github/workflows/live-status.yml`: every 6 h plus Run workflow, 5-minute timeout. The site (`src/lib/live.ts`) reads `live_status` through `"use cache"` (5 min), uses the newer of table and baked file, and falls back to the file on any error. The site derives the live URL from `TURSO_DATABASE_URL` (or `TURSO_LIVE_DATABASE_URL`) and reuses `TURSO_AUTH_TOKEN` (a group token covers both databases).
- **Token tidy-up:** new read-only group token in `.env.local` as `VERCEL_TURSO_AUTH_TOKEN` (reads both databases, writes refused). The old read-write token is NOT invalidated yet.

### Phase 10 Stage A (2026-12-07)

- **Rights audit groups:** `npm run rights-audit` now gives every flagged item a review group, and `data/rights-review.json` accepts `"group:<id>"` (see Waiting on Maurice 1). It also runs in `refresh:daily` before the export.
- **Passcode gate + noindex:** `src/proxy.ts` (Next 16 "proxy"), `/unlock` page, `POST /api/unlock`. The cookie `okf_gate` is an HMAC of `SITE_PASSCODE` (httpOnly, secure in production, one year); changing the passcode signs everyone out. Open without it: static files, `robots.txt`, `/unlock`, `/api/unlock`, `/api/revalidate`. Pages redirect to `/unlock?next=…`; APIs answer 401. No passcode locally = no gate; on Vercel without one, nothing is served (fails closed). Every response sends `X-Robots-Tag: noindex, nofollow`; the sitemap is behind the gate.
- **`/api/revalidate`:** `POST` with header `x-revalidate-secret: $REVALIDATE_SECRET`; revalidates the `catalog` cache tag and every path.
- **Turso loading (`npm run push-turso`, `scripts/push-turso.ts`):** checks the export meets Turso's upload rules (WAL, 4096-byte pages, no auto-vacuum, UTF-8) → checks row-write usage (refuses a push that could pass 90% of the free 10M; the free plan blocks rather than bills; creates the group in Frankfurt if missing) → uploads to `okeyoflix-catalog-staging` and verifies every table's row count and an FTS query → only then replaces `okeyoflix-catalog` with a server-side copy of staging and verifies again. A failed upload leaves the live catalog untouched. `--website-token` writes a read-only group token for Vercel to `.env.local` (never printed). Turso's docs don't say whether an uploaded file counts as rows written; the script prints what this push cost so the first run answers it.
- **Commands (manual refreshes until Stage B):**
  - `npm run refresh:daily`: incremental ingest (TMDB, YouTube, sports, Archive, direct) → live check → rights audit → export. Local only.
  - `npm run publish`: `refresh:daily`, then `push-turso`, then `revalidate` (needs the `.env.local` values listed in `.env.example`). Live TV status lives in `data/live-channels.json`, which is built into the site, so live changes need a `git push` until Stage B adds the `live_status` table.
- **Vercel prep:** `vercel.json` (region `fra1`, closest to Nairobi with a matching Turso region); `providers.json` and `sports-where-to-watch.json` are pinned in the build output; local databases are excluded. `.env.example` lists every variable and where it goes (Vercel / `.env.local` / GitHub).

## Completed

### Phase 9 deferred: classic TV episode grouping (2026-12-07, code done; applies at the next ingest merge)

- `scripts/group-series.ts` now also reads the series from the **display title** when the Archive identifier has no episode marker: "Lock Up: The Drop", "Dragnet; The Big Dance", "The Governess (Schlitz Playhouse)", "Fireball XL5 - 1x02 - …". A marker in the title beats the identifier ("FireballXL51x02" used to read as season 51). Series keys ignore case, a leading "The", a trailing "'s" and punctuation, so "Lock Up", "Lock-up" and "Lockup" merge. DVD rip names (`VTS_01_1`) no longer form a "series" (it mixed I Love Lucy with The Millionaire). Episodes with no number are ordered by year, then title; episode titles drop the series name ("Episode 1" when nothing is left). A group still needs 2 or more distinct episodes.
- **Dry run on the current 471 classic_tv items** (read-only): **40 series / 301 episodes** (was 12 / 67); 170 items stay standalone. Largest: Lock Up 60, Madame Chao's 18, Ozzie & Harriet 18, Climax! 17, Mr. and Mrs. North 14, Racket Squad 13, Dragnet 10, Sir Lancelot 10.
- **Not live yet:** grouping runs in the ingest `merge` stage, and that plus the export need the memory that is short right now (Waiting on Maurice 3). Lint and typecheck pass; I skipped `npm run build` because only a script changed and the app doesn't import it.

### Phase 9 rights audit (2026-12-05)

- **Script:** `npm run rights-audit` (`scripts/rights-audit.ts`, read-only on the working DB) → `data/rights-audit.json`. The export holds back every source with status `flagged` or `reviewed-remove` (same path as unplayable sources: reason "rights-review"; a title with a Kenyan provider stays as catalog-only, one without is hidden from rows, search and heroes). Nothing is deleted. Kept sources carry `rightsStatus` (`ok` | `reviewed-ok`). Reviews go in `data/rights-review.json` (`{"<key>": "reviewed-ok" | "reviewed-remove"}`) and survive re-runs. Added to the weekly workflow before the export.
- **Archive per collection:** feature_films 3008, prelinger 1810, silent_films 36, classic_tv 464, SciFi_Horror 2, animationandcartoons 22, Film_Noir 5, fadimandocumentaries 11, nasa 2152, bbs_documentary 20.
- **Archive per licence:** Public Domain Mark 2753, trusted collection, no licence URL (nasa) 1986, trusted collection, no licence URL (prelinger) 1608, CC BY-NC-ND 334, CC0 268, CC public domain (old) 192, CC BY 163, CC BY-ND 98, CC BY-NC-SA 58, CC BY-NC 43, CC BY-SA 27. Trusted collections with no licence URL: 3594 (Prelinger + NASA, not flagged for that alone).
- **Direct (Wikimedia):** Public domain 184, CC BY 4.0 31, CC BY 3.0 86, CC BY-SA 3.0 15, CC BY-SA 4.0 23, CC0 5. YouTube sources checked: 38,007.
- **Flags** (an item can have several): well-known TMDB match 148, major studio 529, dated 1978 or later 292, full-length match on a non-league channel 21 (all DW Africa Bundesliga uploads). Full-length TMDB films on YouTube all come from distributor channels (studio-film / classic-film groups): 0 flagged.
- **Flagged (hidden from the next export on):** 903 (archive 882, youtube 21).

Top 50 by suspicion score:

| # | Title | Year | Source | Reasons |
|---|---|---|---|---|
| 1 | Letters from Iwo Jima | 2006 | archive: feature_films | matches a well-known TMDB title (2461 votes, popularity 5); major studio: Warner Bros. Pictures; dated 2006 (1978 or later) |
| 2 | Flatliners | 1990 | archive: feature_films | matches a well-known TMDB title (1843 votes, popularity 4); major studio: Columbia Pictures; dated 1990 (1978 or later) |
| 3 | UHF | 1989 | archive: feature_films | matches a well-known TMDB title (447 votes, popularity 2); major studio: Orion Pictures; dated 1989 (1978 or later) |
| 4 | The Secret of NIMH | 1982 | archive: feature_films | matches a well-known TMDB title (1001 votes, popularity 5); major studio: United Artists; dated 1982 (1978 or later) |
| 5 | Midnight Express | 1978 | archive: feature_films | matches a well-known TMDB title (1992 votes, popularity 4); major studio: Columbia Pictures; dated 1978 (1978 or later) |
| 6 | The Shadow's Edge | 2025 | archive: feature_films | matches a well-known TMDB title (1644 votes, popularity 32); dated 2025 (1978 or later) |
| 7 | Blue Ruin | 2013 | archive: feature_films | matches a well-known TMDB title (1727 votes, popularity 2); dated 2013 (1978 or later) |
| 8 | Kagemusha | 1980 | archive: feature_films | matches a well-known TMDB title (783 votes, popularity 5); major studio: TOHO; dated 1980 (1978 or later) |
| 9 | Thinner | 1996 | archive: feature_films | matches a well-known TMDB title (713 votes, popularity 3); dated 1996 (1978 or later) |
| 10 | The Killing | 1956 | archive: feature_films | matches a well-known TMDB title (1810 votes, popularity 5); major studio: United Artists |
| 11 | Shadow of a Doubt | 1943 | archive: feature_films | matches a well-known TMDB title (1217 votes, popularity 3); major studio: Universal Pictures |
| 12 | The Hustler | 1961 | archive: feature_films | matches a well-known TMDB title (1143 votes, popularity 3); major studio: 20th Century Fox |
| 13 | The Day the Earth Stood Still | 1951 | archive: feature_films | matches a well-known TMDB title (1325 votes, popularity 5); major studio: 20th Century Fox |
| 14 | Come and See | 1985 | archive: feature_films | matches a well-known TMDB title (2054 votes, popularity 9); dated 1985 (1978 or later) |
| 15 | A Bridge Too Far | 1977 | archive: feature_films | matches a well-known TMDB title (1009 votes, popularity 10); major studio: United Artists |
| 16 | The Longest Day | 1962 | archive: feature_films | matches a well-known TMDB title (1079 votes, popularity 6); major studio: 20th Century Fox |
| 17 | The Invisible Man | 1933 | archive: feature_films | matches a well-known TMDB title (1018 votes, popularity 4); major studio: Universal Pictures |
| 18 | Cleopatra | 1963 | archive: feature_films | matches a well-known TMDB title (906 votes, popularity 6); major studio: 20th Century Fox |
| 19 | The Poseidon Adventure | 1972 | archive: feature_films | matches a well-known TMDB title (1089 votes, popularity 6); major studio: 20th Century Fox |
| 20 | The Hidden Fortress | 1958 | archive: feature_films | matches a well-known TMDB title (758 votes, popularity 4); major studio: TOHO |
| 21 | The Wolf Man | 1941 | archive: feature_films | matches a well-known TMDB title (719 votes, popularity 2); major studio: Universal Pictures |
| 22 | Frankenstein | 1931 | archive: feature_films | matches a well-known TMDB title (1903 votes, popularity 4); major studio: Universal Pictures |
| 23 | The Fly | 1958 | archive: feature_films | matches a well-known TMDB title (649 votes, popularity 4); major studio: 20th Century Fox |
| 24 | Kwaidan | 1964 | archive: feature_films | matches a well-known TMDB title (492 votes, popularity 4); major studio: TOHO |
| 25 | The Ox-Bow Incident | 1943 | archive: feature_films | matches a well-known TMDB title (448 votes, popularity 3); major studio: 20th Century Fox |
| 26 | Scarlet Street | 1945 | archive: feature_films | matches a well-known TMDB title (470 votes, popularity 2); major studio: Universal Pictures |
| 27 | The Killers | 1946 | archive: feature_films | matches a well-known TMDB title (457 votes, popularity 2); major studio: Universal International Pictures |
| 28 | Dracula | 1931 | archive: feature_films | matches a well-known TMDB title (1455 votes, popularity 5); major studio: Universal Pictures |
| 29 | Faust | 1926 | archive: feature_films | matches a well-known TMDB title (432 votes, popularity 2); major studio: Metro-Goldwyn-Mayer |
| 30 | Bride of Frankenstein | 1935 | archive: feature_films | matches a well-known TMDB title (1179 votes, popularity 4); major studio: Universal Pictures |
| 31 | The Train | 1964 | archive: feature_films | matches a well-known TMDB title (408 votes, popularity 2); major studio: United Artists |
| 32 | The Professionals | 1966 | archive: feature_films | matches a well-known TMDB title (370 votes, popularity 2); major studio: Columbia Pictures |
| 33 | A Short Film About Killing | 1988 | archive: feature_films | matches a well-known TMDB title (424 votes, popularity 1); dated 1988 (1978 or later) |
| 34 | The Vikings | 1958 | archive: feature_films | matches a well-known TMDB title (400 votes, popularity 4); major studio: United Artists |
| 35 | The Caine Mutiny | 1954 | archive: feature_films | matches a well-known TMDB title (392 votes, popularity 3); major studio: Columbia Pictures |
| 36 | The Grapes of Wrath | 1940 | archive: feature_films | matches a well-known TMDB title (1174 votes, popularity 4); major studio: 20th Century Fox |
| 37 | To Sir, with Love | 1967 | archive: feature_films | matches a well-known TMDB title (375 votes, popularity 4); major studio: Columbia British Productions |
| 38 | All Quiet on the Western Front | 1930 | archive: feature_films | matches a well-known TMDB title (1010 votes, popularity 7); major studio: Universal Pictures |
| 39 | His Girl Friday | 1940 | archive: feature_films | matches a well-known TMDB title (1005 votes, popularity 3); major studio: Columbia Pictures |
| 40 | The Sand Pebbles | 1966 | archive: feature_films | matches a well-known TMDB title (300 votes, popularity 3); major studio: 20th Century Fox |
| 41 | The Black Cat | 1934 | archive: feature_films | matches a well-known TMDB title (323 votes, popularity 2); major studio: Universal Pictures |
| 42 | Island of Lost Souls | 1932 | archive: feature_films | matches a well-known TMDB title (284 votes, popularity 2); major studio: Paramount Pictures |
| 43 | The Old Dark House | 1932 | archive: feature_films | matches a well-known TMDB title (328 votes, popularity 2); major studio: Universal Pictures |
| 44 | 20,000 Leagues Under the Sea | 1954 | archive: feature_films | matches a well-known TMDB title (1056 votes, popularity 4); major studio: Walt Disney Productions |
| 45 | The Defiant Ones | 1958 | archive: feature_films | matches a well-known TMDB title (347 votes, popularity 2); major studio: United Artists |
| 46 | The Lady from Shanghai | 1947 | archive: feature_films | matches a well-known TMDB title (766 votes, popularity 3); major studio: Columbia Pictures |
| 47 | Hombre | 1967 | archive: feature_films | matches a well-known TMDB title (255 votes, popularity 2); major studio: 20th Century Fox |
| 48 | The Hill | 1965 | archive: feature_films | matches a well-known TMDB title (270 votes, popularity 2); major studio: Metro-Goldwyn-Mayer British Studios |
| 49 | The Uninvited | 1944 | archive: feature_films | matches a well-known TMDB title (250 votes, popularity 1); major studio: Paramount Pictures |
| 50 | The Hound of the Baskervilles | 1939 | archive: feature_films | matches a well-known TMDB title (247 votes, popularity 2); major studio: 20th Century Fox |

### Phase 6b expansion: ≥ 10 live channels per region (2026-12-05)

- **Discovery** (`scripts/discover-live.ts`, read-only): 16 live searches with `regionCode=KE` → 273 channels / 340 live videos, then `videos.list` (embeddable, Kenya region restriction) and `channels.list` (identity, subscribers). 19 more broadcasters resolved by handle (`channels.list forHandle`). Excluded: re-streamers and aggregators (e.g. "LIVE NOW" re-streaming CCTV, afarTV, Kenyan political clip channels), religious, kids, talk/gossip, non-official webcams, NDTV (dropped by Maurice). Every channel id resolved from its handle, none typed by hand.
- **Added 44 channels, pre-approved** under the plan rule (official, fits the categories, plays in Kenya). Live now: 31; the others are approved but hidden until `check-live` finds them live. Rows are now ordered news → sports news → documentary/science → entertainment. Logos fetched for all 79. Quota: ~1,613 discovery + ~1,806 checks + ~21 lookups/logos.
- **Visible / approved per region:** kenya 5/12, africa 7/13, europe 11/11, china 5/7, usa 11/13, new-york 5/8, world 14/15.
- **Shortfall (target 10 visible):** Kenya, Africa, China and New York. Kenyan and many African broadcasters stream only at bulletin times, so the visible count changes through the day (12 Kenyan channels are approved). China has only 7 official CGTN international feeds on YouTube (CCTV-4 has no official free stream there). NY locals PIX11, NBC New York and CBS New York were not live at the check. No unofficial streams were added to pad the rows.
- **Visual check:** /live at 1440 and 375 px: 7 regional rows, no zero-height cards, no empty headings, no overflow, 0 console errors. Lint, typecheck, build pass.

Newly pre-approved channels (for Maurice to review):

| Region | Channel | Category | Status | Source |
|---|---|---|---|---|
| kenya | Kameme TV | kenya-africa | live | https://www.youtube.com/channel/UCd9nkc2XA77NMxBvQz35I2Q |
| kenya | Ramogi TV | kenya-africa | hidden (offline) | https://www.youtube.com/channel/UCmKXJ4C59JjVVJ-axXfpJcg |
| kenya | Switch TV | kenya-africa | hidden (offline) | https://www.youtube.com/channel/UCUhrpGr_luwUzVaxiW5Jkhw |
| kenya | KTN Home | entertainment | hidden (offline) | https://www.youtube.com/channel/UCkWr5PLM8hp8M4WNIkjpKsQ |
| kenya | Ebru TV Kenya | kenya-africa | hidden (offline) | https://www.youtube.com/channel/UCdYjYt4YGhEbCGMv1fbv0pg |
| africa | News Central TV | news | live | https://www.youtube.com/channel/UCPLKy4Ypb4mfblbjJI8Aljw |
| africa | NTA Network | news | live | https://www.youtube.com/channel/UCLLWAXn5F415g2kNAcE_T1g |
| africa | TRT Afrika | news | hidden (offline) | https://www.youtube.com/channel/UC0yLX6hpcYhAU3iVjhwD5-A |
| africa | TV3 Ghana | news | hidden (offline) | https://www.youtube.com/channel/UC9VSDs4ZXo3sjOoPkmW2iRQ |
| africa | africanews (français) | news | live | https://www.youtube.com/channel/UC25EuGAePOPvPrUA5cmu3dQ |
| europe | BBC News | news | live | https://www.youtube.com/channel/UC16niRr50-MSBwiO3YDb3RA |
| europe | TVP World | news | live | https://www.youtube.com/channel/UCBjUPsHj7bXt24SUWNoZ0zA |
| europe | talkSPORT | sports | live | https://www.youtube.com/channel/UCWw6scNyopJ0yjMu1SyOEyw |
| europe | Times Radio | news | live | https://www.youtube.com/channel/UCF-VP3b3oH0XASqsLI5rnLw |
| europe | BBC Earth Science | documentary-science | live | https://www.youtube.com/channel/UCdsOTr6SmDrxuWE7sJFrkhQ |
| china | CGTN Europe | news | live | https://www.youtube.com/channel/UCj0TppyxzQWm9JbMg3CP8Rg |
| china | CGTN America | news | hidden (offline) | https://www.youtube.com/channel/UCj7wKsOBhRD9Jy4yahkMRMw |
| china | CGTN Documentary | documentary-science | hidden (offline) | https://www.youtube.com/channel/UCq2Cg1w0sfmo_HcxbUMsXqA |
| china | CGTN Français | news | live | https://www.youtube.com/channel/UCcfLuU0NFT0ZRoQy4jk6GdA |
| china | CGTN Español | news | live | https://www.youtube.com/channel/UCd94YCD7yp6d-YZSRYWyeFA |
| china | CGTN Arabic | news | live | https://www.youtube.com/channel/UCQmJk0ErE_FiorcLBsDKORA |
| usa | CNN | news | live | https://www.youtube.com/channel/UCupvZG-5ko_eiXAupbDfxWw |
| usa | Scripps News | news | hidden (offline) | https://www.youtube.com/channel/UCTln5ss6h6L_xNfMeujfPbg |
| usa | NewsNation | news | hidden (offline) | https://www.youtube.com/channel/UCCjG8NtOig0USdrT5D1FpxQ |
| usa | CNBC | news | live | https://www.youtube.com/channel/UCvJJ_dzjViJCoLf5uKUTwoA |
| usa | Bloomberg Originals | news | live | https://www.youtube.com/channel/UChirEOpgFCupRAk5etXqPaA |
| usa | Science Channel | documentary-science | live | https://www.youtube.com/channel/UCvJiYiBUbw4tmpRSZT2r1Hw |
| usa | Nat Geo Animals | documentary-science | live | https://www.youtube.com/channel/UCDPk9MG2RexnOMGTD-YnSnA |
| new-york | FOX 5 New York | news | live | https://www.youtube.com/channel/UCIjSUWHWp6KohfnR5OQTXnQ |
| new-york | News 12 New York | news | live | https://www.youtube.com/channel/UCFhbonoFqxg2b9FMRzYAwog |
| new-york | PIX11 News | news | hidden (offline) | https://www.youtube.com/channel/UCnWi59TPymx0_qt7PX3VeNA |
| new-york | NBC New York | news | hidden (offline) | https://www.youtube.com/channel/UCxCfoSInadl-4i3F70zDt1A |
| new-york | CBS New York | news | hidden (offline) | https://www.youtube.com/channel/UCNZyLULUQBp5e9Q1cKtvk6Q |
| new-york | FOX Weather | news | live | https://www.youtube.com/channel/UC1FbPiXx59_ltnFVx7IxWow |
| new-york | Yahoo Finance | news | live | https://www.youtube.com/channel/UCEAZeUIeJs0IjQiqTCdVSIg |
| world | KBS WORLD TV | news | live | https://www.youtube.com/channel/UC5BMQOsAB8hKUyHu9KI6yig |
| world | Arirang TV | news | live | https://www.youtube.com/channel/UC-PHIZjV-oX8H7zD1cCN2NQ |
| world | India Today | news | live | https://www.youtube.com/channel/UCYPvAwZP8pZhSMW8qs7cVCw |
| world | Firstpost | news | live | https://www.youtube.com/channel/UCz8QaiQxApLq8sLNcszYyJw |
| world | DD India | news | live | https://www.youtube.com/channel/UCGDQNvybfDDeGTf4GtigXaw |
| world | CBC News | news | live | https://www.youtube.com/channel/UCuFFtHWoLl5fauMMD5Ww2jA |
| world | United Nations | news | live | https://www.youtube.com/channel/UC5O114-PQNYkurlTg6hekZw |
| world | CNA Insider | documentary-science | live | https://www.youtube.com/channel/UC_Lnb8ZHqqgLbp-7hltuT9w |
| world | 7NEWS Spotlight | documentary-science | live | https://www.youtube.com/channel/UCSgeCjcPYYZXR62Cykv43sA |

### Phase 7: smarter search (2026-12-05)

- **Data:** `scripts/refetch-credits.ts` (resumable, concurrency 4, 1 GB heap) fetched credits, companies and networks for all 20,919 TMDB titles (0 failed) into `data/credits.sqlite` (59 MB, gitignored). Thumbnail scan finished: 34,494 videos, 171 letterboxed (cropped), 16 mostly black (designed tile).
- **Index** (`scripts/lib/search-index.ts`, run by the export): `title_fts(name, extra, body)` weighted 10/3/1 (titles; aliases, people, companies, keywords; overviews and video descriptions), `people`/`title_people`, `companies`/`title_companies`, `entities` + `entity_fts` + `entity_titles` (ordered, precomputed counts), `search_meta` with origin countries, `terms` vocabulary indexed by (first letter, length). 141,818 people, 15,898 companies, 1,061 networks, 28 services, 129 channels, 24 leagues; 472,686 links; 116,251 vocabulary words. Facets gained origin countries (`c:NG`, `c:KR`).
- **DB size:** 214.6 MB → 330.4 MB (+116 MB, above the plan's "tens of MB"; mostly the 141k people and their links. Maurice: keep all for now, revisit at Phase 10).
- **Aliases** (`src/config/search-aliases.ts`): EPL, UCL, KPL, AFCON, BAL, sci-fi, rom-com, docu, k-drama, nollywood, bollywood, anime…; services (Netflix, Prime Video, Showmax, Disney+, Apple TV+, MUBI, free, YouTube, Archive, NASA, Wikimedia); leagues with team names.
- **Query parser** (`src/lib/search-query.ts`, rule-based): aliases, genres, kinds, decades ("90s"), "short", "hd", "free", services, "movies like X". **Ranking** (`src/lib/smart-search.ts`): exact title > exact entity (name or alias) > prefix > word > fuzzy; boosts for popularity, Kenyan availability, free playback, and a slight taste boost for the active profile (up to +0.3, never filters).
- **UI:** grouped results (Top result, Titles, People, Companies & Networks, Services, Channels & Leagues; "Showing: Netflix · Thriller"); entity pages `/person`, `/company`, `/service`, `/channel` `[slug]` with All / Movies / Series / Free chips and infinite paging (`/api/entity`, cursor = position); autocomplete combobox in the nav search box (`/api/autocomplete`, 6 suggestions, ↑/↓/Enter/Escape, "All results for…").
- **Typos:** "did you mean" over the vocabulary (edit distance ≤ 2, ≤ 1 for short words); when nothing matches, the corrected query's results are shown ("Showing results for christopher nolan.").
- **Acceptance** (dev server): tom hardy → Person + 25 titles; christopher nolan → Person + 17 films; a24 → Studio (52); hbo → TV network (78) + HBO companies; netflix thrillers → Netflix service, thrillers only; showmax → 37 Showmax originals; epl → Premier League (221 videos, was 7); kpl → Kenyan Premier League (80); nba (198); ufc (87); nollywood and k-drama → Nigerian / Korean titles; movies like dark → Dark + 20 recommendations; free documentaries → free docs only; "christofer nolan" and "free documentries" → corrected with results. Server time p50 4 ms, **p95 24 ms**, max 81 ms (a corrected query runs twice); **autocomplete p95 14 ms**.
- **Visual check:** search, entity pages and autocomplete at 1440 and 375 px; 0 console errors, no LCP warnings (first two grid rows load eagerly), no horizontal overflow. Lint, typecheck and production build pass.
- **Differences from the plan:** typo candidates come from the `terms(first, len)` index instead of a SymSpell delete table (still indexed, same edit-distance limits). "Showmax", "Disney+" and "Apple TV+" have no Kenyan JustWatch listings, so their pages show the service's own originals (TMDB network/company), with a note on the page.


### Artwork quality pass (backlog 0, 2026-12-05)

| Item | Result |
|---|---|
| Art choice at export | `src/lib/artwork.ts` → card `art`, `artUrl`, `logoUrl`, `badgeUrl`, `sourceLabel` (no per-request work). TMDB art always wins. |
| Mix (export catalog-20261205115723.db) | TMDB poster 20,249; 16:9 art 34,410 (TMDB backdrop or 1280-wide YouTube `maxresdefault`); designed tiles 9,736 (3,004 YouTube with only `hqdefault`, 5,960 Archive, 298 Wikimedia, 474 TMDB without art) |
| `hqdefault` | Never shown on a card any more (it has built-in bars and is < 1280 wide) |
| Designed tile | Official channel logo (`scripts/fetch-channel-logos.ts`, 132 channels, 3 YouTube units, `public/channel-logos/`, 2 MB) over a logo-tinted dark gradient, clean title, length and source ("Internet Archive", "NASA"…); 2,875 tiles have a channel logo |
| Sports | League/promotion logo badge (bottom-right) on 5,664 sports cards |
| File-name titles | 1,456 renamed ("Make_A_Wish_1937" → "Make A Wish", NASA asset ids and timestamps stripped); 266 with nothing readable kept out of rows/hero (still searchable) |
| Not done | Letterbox / mostly-black detection inside `maxresdefault`: needs image decoding (see Waiting on Maurice #2) |
| Visual | /free and /sports at 1440 and 375: clean tiles, badges visible, 0 console errors |

### Phase 8 removals (2026-12-05, Maurice's testing)

| Check (Playwright, 1440 and 375) | Result |
|---|---|
| + / ✓ toggle (cards, preview, modal, hero) | Removing via ✓ goes through the same removal + Undo toast |
| My List × on a card | Removed, toast "Removed “Breaking Bad” from My List", Undo restores it in its old position |
| Clear My List / Clear history | Native `<dialog>` confirmation (Esc cancels); Undo restores everything |
| Remove from history (Watched, Continue Watching on Home) | Progress for the title (all episodes) and its "I've watched this" mark cleared; card leaves both rows; Undo restores |
| Toast | Gone after 5 s; above the mobile tab bar; `role="status"` |
| × visibility | Hover/focus on desktop; always shown on touch and below 768 px; bottom-right, clear of badges |
| Card shapes | Posters 2:3, YouTube/Archive art 16:9 (separate grids, no black bars) |
| Top Picks | Reads the same lists and progress, so a removed title stops counting as a signal |
| Console | 0 errors |

### Live TV fixes (2026-12-05, Maurice's testing)

| Item | Result |
|---|---|
| "1 Issue" badge on /live | Not reproducible after the fixes: Next dev MCP `get_errors` has no /live entries, 0 console errors at 1440 and 375 (direct link, card clicks, switching). The only session errors logged were transient compile errors on /sports while the catalog API was being made async (fixed, same afternoon), the likely source of the 14:26 badge. |
| Card click → top player | Plays the clicked channel with sound in "Now watching", URL `/live?c=<id>`, scrolls up (`scrollIntoView`, `scroll-margin-top` 5rem, instant under reduced motion). Second switch stops the first (1 iframe). Leaving /live and coming back does not autoplay. |
| Direct `/live?c=<id>` | Starts that channel at the top, muted (browsers block autoplay with sound without a tap). |
| Official logos | `scripts/fetch-live-logos.ts` (`channels.list`, 1 YouTube unit for all 35): each channel's own 800×800 profile image saved to `public/live-logos/`, `logoUrl` in `data/live-channels.json`. |
| Card design | Logo centred on a dark tile tinted by the logo's own colours (blurred copy, no new dependency); name and flag below the tile; LIVE dot alone top-left (overlap check: none). Live frame only on hover (desktop). Cards 170–300 px (2 per row at 375, 6 at 1440); no horizontal overflow. |

### Turso adapter (backlog 4, 2026-12-05)

- `src/lib/catalog-driver.ts`: better-sqlite3 by default; libsql/Turso when `TURSO_DATABASE_URL` is set (`TURSO_AUTH_TOKEN` for a remote DB). The catalog API is async end to end.
- Tested on a production build against a libsql copy of the export: search, cards, browse and row APIs returned identical JSON to better-sqlite3; pages 200 in 0.17–1.3 s. Server stopped, copy deleted.
- Phase 10 push: `turso db create okeyoflix --from-file data/<current export>.db` (or `turso db shell okeyoflix < dump.sql`), then set the two env vars on Vercel.

### Phase 6 finished (2026-12-05)

- **Playability:** files 7,544 OK; 330 Wikimedia files unchecked because Wikimedia rate-limits generic clients (they play in the browser). Rate limits and timeouts are now "unknown", not "broken"; the earlier run had hidden ~330 Wikimedia films for that reason, and they are back. YouTube 31,945 OK, 5,644 blocked in Kenya, 406 age-restricted, 12 removed (761 units). Final export: 6,062 sources dropped (all real reasons), 64,395 titles.
- **30-title player test** (dev server, 1440×900, 10 YouTube, 8 Archive, 6 Wikimedia, 6 TMDB-matched free titles, Play pressed after load): **30/30**. 29 played full-size (1440×810, inside the window) within 0.5–8.8 s; one Ligue 1 highlight showed the specific "owner doesn't allow this video to play outside YouTube" reason.
- **Build:** lint, typecheck and production build pass.
- **Phase 8 checks** (dev server, Playwright): with a half-watched *The Simpsons* and *Criminal Minds* on My List, Explore's home shows Continue Watching, Top Picks for You and Because You Watched The Simpsons; a thumbs-up on a horror film changes Top Picks (The Fly, Scream VI, Upgrade…); Maurice's home shows none of Explore's history; /my-list shows Saved 1 and Watched 1 at 1440 and 375 px (no overflow); 0 console errors. `/api/suggest` answers in ~0.15 s; on the dev server the rows appear ~10 s after navigation, mostly the page's own load and hydration (production timing comes with the accessibility/performance pass).
- **Parallel backlog:** Phase 8 client code (Continue Watching, Top Picks, Because You Watched, /my-list with JSON export/import, "I've watched this"); /about, error boundaries, robots.txt, sitemap, Open Graph images; refresh workflows (disabled until Phase 10); `docs/qa-checklist.md`; sports broadcaster research with source links in `data/sports-where-to-watch.json` (still `verified: false`, hidden).

### Hero shuffle deck + Phase 7 search (2026-12-05)

- **Hero decks** (export → `hero_deck` table, position → id): every eligible title per scope (w1280/maxres backdrop, overview, not sensitive, plays here or has a Kenyan provider). Sizes: Explore 18,561 free + 3,078 paid; Maurice 385; RGee 422; Movies 16,753 + 1,884; Series 1,194; Documentaries 11,379 + 214; Free 16,753. The server deals the next card of a seeded permutation (cookie: version, seeds, positions; no ids). No repeats until the deck is done; Explore and pages deal 3 free : 1 paid. A deck restarts only when its contents change.
- **Search:** FTS5 (`title_fts`, `search_meta`, `terms`), `/api/search` + `/search` (live results, filters for type, genre, topic/sport, decade, length, language, service, HD, free; "did you mean"; popular titles when empty; sensitive cards blurred). Timings on the dev server: 9–80 ms (e.g. "nasa" 80 ms cold, "premier league" 27 ms, "documentry" → "did you mean documentary"). Hidden titles (unplayable, no Kenyan provider) don't appear, as in rows.
- **Hero rotation test** (Playwright, dev server, 100 consecutive page loads each, fresh deck): Explore 100/100 different (75 free : 25 paid, as dealt 3 : 1), Maurice 100/100, RGee 100/100 (by slug; two RGee titles share a name with another show, e.g. *One Day* film and series). No empty heroes.
- **Search visual check:** 1440 and 375 px, 0 console errors, no horizontal overflow, no dev "Issues"; the input's icon padding is inline (stale dev CSS).
- **/sports visual check** (dev server, current export): all four sports at 1440 and 375 px show their rows (Latest Highlights, Full Matches/Fights & Replays, per league), 0 console errors, no horizontal overflow.
- **"1 Issue" badge:** not reproducible (Next's dev error list was empty after loads of each profile). The console showed 0-height Live TV card images; LiveCard sizing is now inline.

### Phases 6, 6b, 6c (2026-12-05, in progress)

- **Player (Phase 6):** custom auto-hiding controls (lime scrubber, ±10 s, mute, fullscreen, keys), next-episode countdown, progress + resume, sensitive confirm, source fallback with "Playing backup source".
  - **Fit:** one 16:9 box below the top bar sized with `dvh` (inline styles), `100dvh` non-scrolling page. Fit test at 1920×1080, 1366×768, 1440×900, 375×812 for YouTube and Archive: video fully inside, YouTube controls visible, no scrollbar, no overlap. The original "tiny corner box" was `size-auto` (300×150 default) plus a `.top-16` class the dev server's Tailwind never generated.
  - **Failures:** repeated IFrame API handshake + 20 s watchdog per source; YouTube error codes and `<video>` errors (HEAD for 404/403) map to specific reasons; "Watch on YouTube" for embed-blocked videos. *20 Days in Mariupol* (US-only) and *Lady Liberty* (Europe-only, and actually ARTE's French version) are region-restricted: real failures, wrong message before.
  - **Routing:** `/title/…` links from `/watch` are intercepted by the modal route; the player now renders nothing outside `/watch` and Back uses history (or a full load when opened directly).
- **Playability check** (`npm run check-playable`): YouTube 32,343 ids in 647 units: 26,283 OK, 5,644 blocked in Kenya, 405 age-restricted, 11 removed. Files: HEAD on 7,874 Archive/Wikimedia files (running). The export drops failing sources; titles left with none become catalog-only with the reason on their page, hidden from rows when no Kenyan provider has them.
- **Live TV (6b):** `/live` (Now watching player + regional rows, Kenya first) and a Live TV row on Explore's home. `check-live.ts --write`: 26 of 35 approved channels live and not blocked in Kenya (~501 units).
- **Sports (6c):** 32 approved channels ingested (512 units): 5,664 videos (≥2 min, not blocked in KE, no live/upcoming; 564 press/talk uploads skipped). `/sports` with a sport switcher; rows per sport. Daily refresh: `npm run ingest -- --stage sports,merge` (incremental).
- **Titles:** page titles are `<Title> · OkeyoFlix`; the export strips "Watch …", "FULL DOCUMENTARY | …" noise from unmatched YouTube titles.

### Phase 5 leftovers (2026-12-05)

- **"More like this" per profile:** the cached title detail keeps ~60 candidate ids; per request `moreLikeThis` (new `src/lib/suggest.ts`) drops "Not for me" titles and, for Maurice/RGee, anything their audience excludes (languages, anime/K-drama/kids animation, RGee's procedurals), then ranks by taste match with TMDB order as the main signal. Grey's Anatomy: Explore sees ER / Chicago Med / The Pitt; RGee sees Private Practice, Good Sam, Gilmore Girls. *Emergency!* (1972) added to RGee's procedural list.
- **1,000-title sample** (production build, port 3007, stopped): 250 each from TMDB, YouTube, Archive and Wikimedia: all 200; every catalog-only title had the Kenya panel and no Play; every free title had Play (sensitive ones as a confirm-first button).

### Hero fix, African ingest, player scaffold (2026-12-05)

- **Hero mismatch (Night Stalker text over Severance art):** `router.refresh()` (profile/cookie sync, Free-only toggle) re-rendered the page with a re-rolled random hero into the SAME Hero instance; text updated while the old backdrop and trailer stayed. Now: Hero keyed by title id (full remount), and the hero is pinned per page load (`okeyoflix-hero` cookie; fetch requests reuse it, a document load, detected by `Sec-Fetch-Dest: document`, picks afresh). Next strips its own `rsc` header, so that couldn't be used.
- **Trailers:** only this TMDB id's own official YouTube "Trailer" (no teasers); all 20,939 raw records refetched (0 failed). The export logs trailers shared by several titles (17, e.g. Top Gun / Top Gun: Maverick) and keeps each on the newest title only. The field stays `trailerYouTubeId` (the plan's `trailerVideoId`).
- **African titles (approved by Maurice):** `Title.originCountries` added; the TMDB stage discovered KE/NG/ZA films and series (3,962 requests, ~3,500 new titles; catalog now 58,731) and resolved RGee's new seeds. African Stories: 11 (Blood & Water, My Father's Shadow, Far from Home, Disaster Holiday, Spud…). Reality TV: 16. Grey's Anatomy stays in Soapy Dramas (Maurice).
- **Phase 6 scaffold (not complete):** `/watch/[slug]` with source fallback + "Playing backup source", YouTube progress via the IFrame API, progress every 10 s / pause / exit with "Resume from…", keys, sensitive confirm, registered with the media controller; catalog-only titles redirect to their page. Native controls for now.
- **Phase 6b draft:** `scripts/check-live.ts` (dry run: 35 approved, 26 visible, 1 YouTube unit).
- **Playwright (localhost:3000, 1440px):** hero consistency: 24 hero states over 20 loads all matched the catalog (title, backdrop, trailer), router.refresh kept the hero 6/6, 0 hydration warnings. Media test: at most 1 video playing at every step, closed/hidden ones removed, 0 console errors.

### Media rule "one video at a time" + Phase 5 trailer fixes (2026-12-05)

- **Cause:** `cacheComponents` makes Next keep a route you left (and a closed modal) mounted but hidden in React `<Activity>`. Their YouTube iframes kept playing, and the hero kept running behind the modal.
- **Fix:** `src/lib/media.ts` is the single media controller. On-demand videos `claimMedia()` (stopping all others) and register a stop/pause; the hero is "ambient" and plays only when nothing is claimed, no modal is open, the tab is visible and it's in view, coming back muted after any interruption. Every video stops on effect cleanup, which also runs when a route is hidden: the iframe is blanked (`about:blank`) and removed. `visibilitychange` pauses everything. The modal reports open/close to the controller (the old window event is gone).
- **Trailer layout:** while a title trailer plays, "Close trailer" sits in a bar above the video, separate from the modal ✕; nothing covers YouTube's controls (checked at 1440 and 375).
- **Esc fix:** Esc now closes the modal from anywhere in the document (focus fell to `<body>` when the trailer replaced the button, so Esc did nothing). Esc can't reach the page while focus is inside the YouTube player itself; the ✕ still works.
- **Media test (Playwright, localhost:3000, 1440px):** hero → modal → its trailer → close trailer → another title → its trailer → Esc → /movies → back. Playing videos at each step: 1, 0, 1, 0, 0, 1, 1 (hero resumed muted), 0, 1 (hero muted). Closed trailers and the hidden home hero were absent from the DOM. Console: 0 errors after allowing `compute-pressure` on the YouTube iframes (YouTube's own script asked for it).
- Hover previews have no trailers yet and the player/live TV don't exist; they must use the controller when built (Phase 6/6b).

### RGee profile update (BUILD_PLAN Profile 2) and Lighthouse fixes (2026-12-05)

- **New rows:** Campus Life & Young Adults (50), African Stories, Romance & Rom-Coms (168, Korean romance mixed in), Reality TV (8: Kardashians, Too Hot to Handle, Love Is Blind, Drag Race…), K-Dramas (31; romance/campus only). Order: Top Picks, Soapy Dramas, Teen, Campus, African, Romance, Reality, K-Dramas, then "Because you liked…".
- **Settings:** languages English + Swahili (other languages still pass when they stream in Kenya, e.g. the seed *Elite*); Korean only in K-Dramas and Romance (new row option `allowKinds`); boosts +0.5 for African titles and +0.3 for titles on Kenyan services (new optional `Taste.boosts` / `kenyaBoost`); African and reality titles need only 6.3 with 50 votes (`Taste.lowerBar`, never applied to Critically Acclaimed). New endless themes lead her feed: Campus Love Stories, Nollywood Romance, Binge-Worthy African Series, Feel-Good Rom-Coms, Drama-Filled Reality.
- **Seeds:** the export now resolves seeds added after the last ingest locally (title + its TMDB recommendations; no API calls).
- **Lighthouse fixes:** rows use `content-visibility: auto` (hover previews are portaled, so nothing gets clipped); title page headings follow h1 → h2 → h3 (modal h2 → h3 → h4). Home headings were already in order. Lighthouse itself was not re-run this round.

### RGee: procedural ban narrowed to case-of-the-week shows (2026-12-05)

- **Maurice's clarification:** the ban targets case-of-the-week procedurals (ER, CSI, Law & Order), not soapy hospital/relationship dramas. Grey's Anatomy stays.
- **Why the old filter was wrong:** TMDB gives Grey's Anatomy and Chicago Med the same keywords (hospital, doctor, medical drama), so keywords like "hospital", "doctor", "nurse", "lawyer", "police" and "detective" also removed ~295 popular non-procedural titles (Private Practice, Call the Midwife, Nurse Jackie, Scrubs, Suits, The Good Wife, Everwood…).
- **Now:** `PROCEDURAL_KEYWORDS` (`src/config/profiles.ts`) holds only explicit procedural markers (procedural, police/medical procedural, crime/criminal/murder investigation, crime scene investigation, forensic, FBI). Medical case-of-the-week shows are named in `PROCEDURAL_TITLES`, which also gained CSI, Law & Order, NCIS (all variants), Criminal Minds, Bones, Castle, The Mentalist, Hawaii Five-0 and Cops.
- **Result (export only, no re-ingest):** RGee's endless feed 212 → 228 rows. Back in her rows: Grey's Anatomy, Private Practice, Call the Midwife, Nurse Jackie, Scrubs, The Good Wife, Everwood. Absent: ER, Chicago Med/Fire, The Good Doctor, House, New Amsterdam, The Resident, CSI, Law & Order (+ SVU), NCIS, Criminal Minds, Bones, Castle, 9-1-1.
- **Change from the earlier note:** Grey's Anatomy now also appears in Soapy Dramas (it was only kept out because the old keyword list classed it as a procedural). Say if you'd rather keep it out of that row.

### Phase 5 — Title detail page (2026-12-05)

- **Modal + page:** client navigation to `/title/[slug]` opens a centred modal over the current page (intercepting route `app/@modal/(.)title/[slug]`); a direct load or refresh renders the full page (`app/title/[slug]`). Esc, the close button, a click outside or Back closes it; focus is trapped inside; page scroll locked; fade + scale (none with reduced motion); full screen on phones. The hero trailer pauses while a modal is open. Cards in "More like this" replace the history entry, so Back still closes the modal.
- **Contents:** backdrop (or poster on a dark matte), Trailer button (official TMDB → YouTube, plays only when asked), title, Free badge, year, length or seasons, HD, TMDB rating, synopsis, cast (photos), genres, Episodes with a season dropdown, "More like this" (TMDB recommendations in the catalog, topped up by indexed genre/decade facet walks), About (type, release date, language, rating, source and licence for free titles, TMDB link). Feedback buttons (My List, thumbs, "Not for me") on every title, including phones.
- **Play vs Where to watch:** playable titles get **Play** (or "Play S1 E1"; sensitive titles confirm first). Catalog-only titles never get Play: they get **Where to watch** which scrolls to the Kenya panel (Subscription / Free / Rent / Buy, provider logos and links, JustWatch + TMDB attribution). Play links go to `/watch/...`, which arrives in Phase 6.
- **Sports:** `data/sports-where-to-watch.json` drafted (leagues → Kenyan broadcasters, all `verified: false`). The "Watch live in Kenya" panel says most live matches are not free, and shows only verified entries, so nothing appears until Maurice checks them.
- **Static generation:** every profile's hero pool (~240 titles) is prerendered at build; other titles render on first visit and are cached (`"use cache"`, `cacheLife("hours")`).
- **Accessibility/perf fixes:** heading levels follow the title (page: h1 → h2 sections → h3; modal: h2 → h3 → h4). "More like this" and About use `content-visibility: auto` so long pages render faster.
- **Verification:** lint, typecheck and build pass. Production build on port 3007 (stopped afterwards): 40 random titles all returned 200; every catalog-only title had the Kenya panel and no Play button; every playable title had Play.
- Files: `src/app/@modal/{default.tsx,[...catchAll]/page.tsx,(.)title/[slug]/page.tsx}`, `src/app/title/[slug]/page.tsx`, `src/components/title/{TitleDetail,TitleModal,DetailHeader,EpisodeList,PlayAction,TitleHeading,TitleDetailSkeleton}.tsx`, `src/lib/title.ts`, `src/app/{layout.tsx,globals.css}`, `src/components/cards/PosterCard.tsx`, `src/components/hero/Hero.tsx`, `data/sports-where-to-watch.json`.

### Maurice's decisions on §9 Part A and RGee's feed (2026-12-05)

- **Approved:** all 35 remaining Live TV channels and all 32 sports channels (`approved: true`, `approvedBy: "Maurice (2026-12-05)"`). Nothing is ingested or shown until Part B (after Phase 6).
- **NDTV dropped** (no stable 24/7 stream); recorded in `live-channels.json` → `dropped`.
- **Bare Knuckle FC counts as combat sports; FKF TV confirmed** as the Football Kenya Federation's official channel.
- **Procedurals banned from RGee's whole feed** (not just Soapy Dramas): RGee's `audience` now has `excludeKeywords` (PROCEDURAL_KEYWORDS) and `excludeTitles` (PROCEDURAL_TITLES: ER, Chicago Med/Fire/P.D., The Good Doctor, New Amsterdam, The Pitt, Code Black, The Resident, House, 9-1-1…), applied to every main and endless row. **Exception:** Grey's Anatomy stays (it's one of her seed favourites; it still can't appear in Soapy Dramas, per §6.3). Her endless feed went from 237 to 212 rows. Long-scroll re-check at 375px: 35 batches, 0 duplicates, 0 errors.

### NEXT_STEPS.md §9.4 Part A — Live TV and sports channel verification (2026-12-05)

- **Method:** `npm run verify-channels` (`scripts/verify-channels.ts`) checks each candidate with the YouTube Data API: channel identity (title, handle, subscribers), live now (`search.list eventType=live`), embeddable, Kenya `regionRestriction`; for sports, the latest 50 uploads (how many are ≥ 2 min, embeddable and playable in KE). Evidence: `data/channel-audit.json`. Three handle guesses hit unrelated channels (eNCA, CAF, URC) and were corrected by search. ~5,200 units used once.
- **Live TV (`data/live-channels.json`):** 36 channels kept, all `approved: false`, each with region, `liveVideoId`, `isOnline`, `blockedInKE`, `lastCheckedAt` and a one-line justification. 28 were live at the check, none blocked in Kenya. Official but not live at the check (re-check in Part B): Citizen TV, KBC Channel 1, Inooro TV, SABC News, eNCA, CGTN Africa, NTV Uganda, ESA (events only). Dropped (in the file's `dropped` list): PIX11, NBC New York, CBS New York (no YouTube live; app-only), Reuters (no continuous live), Arirang (no live), CGTN America (not live; CGTN covers China). NDTV has no stable 24/7 stream (rotating shows/events).
- **Sports (`data/youtube-sources.json`):** sports group now only football (14), basketball (4), combat (8), rugby (7) = 32 channels after dropping beIN SPORTS (44/50 blocked in KE) and Kenya Rugby Union (no official active channel). Each entry has `sport`, `league`, `approved: false` and its evidence (e.g. "18/50 latest uploads usable in KE"). 25 other-sport channels from the old list were removed (listed in `sportsAudit.removedOtherSports`).
- **Data model (§9.3, requested by Maurice):** `LiveChannel` gains optional `region`, `liveVideoId`, `blockedInKE`; `YouTubeChannelSource` gains `sport`, `league`; new `Sport` and `LiveRegion` types. Sports-title fields (`videoKind`, `publishedAt`, …) come with Part B ingestion.
- **Estimated daily quota (Part B):** live check `videos.list` for all stored live ids = 1 unit; live re-discovery `search` only when a stored id ended, at most weekly per channel ≈ 0–500 units (typically ~100–200); sports incremental refresh 32 × (playlistItems 1 + videos.list 1) ≈ 64 units. Total ≈ 70–250 units/day typical, < 600 worst case (of 10,000).

### NEXT_STEPS.md §8 — endless rows, language/kind fix (2026-12-05)

- **Audience (§8.2):** `Profile.audience` in `src/config/profiles.ts` (default: English, plus other languages only when the title streams in Kenya or plays free; excluded kinds: anime, K-drama, kids' animation). `fitsAudience` in `src/lib/rules.ts` applies it to every Maurice/RGee row, main and endless. Tokyo Revengers, Kamisama Kiss, Given, Horimiya, GOAT, Death Note, Crash Landing on You etc. no longer appear. `Taste.avoidGenres` keeps unwanted genres out of their endless rows (RGee: horror, crime, war, westerns, documentaries; Maurice: kids, family, reality, soap, talk).
- **Endless rows (§8.1):** the export (`scripts/lib/extra-rows.ts`) generates up to 500 extra rows per scope into `extra_rows` (+ items in `row_items` as `x:<id>`). Current counts: Maurice 500, RGee 237, Explore 500, Free 229, Series 429, Movies 500, Documentaries 176.
  - Maurice/RGee: sub-genre themes (16 each, e.g. "Twisty Time-Travel Stories", "Royal Courts & Power Struggles", "Slow-Burn Romance", "High-School Drama"), "Because you liked <title>" for strong matches, story-keyword rows, decade-within-genre ("90s Thrillers"), "Starring <actor>", kind × genre, genre pairs, decade × kind × genre. All pass the §7.2 quality bar, the audience and a taste match.
  - Explore/pages: genre × decade, Highly Rated, keyword rows, language rows (Explore only gets non-English rows), kind × genre, Hidden Gems, topics, Free <genre>.
  - Generators are interleaved so the feed keeps changing character.
- **Runtime:** `/api/rows` returns the next 5 rows (primary-key reads; a random start offset per page load and fresh sampling = fresh on refresh). `EndlessRows` loads a batch ~1.5 screens before the bottom with skeleton rows, drops titles already on the page and "Not for me" ones (20 cards per endless row), and ends with "You've reached the end — explore more" (Switch to Explore / Free to watch). `LazyRow` now virtualises: rows more than ~2,500px away collapse to an empty block of the same height (images unmount).
- **Free page:** the endless feed replaces the bottom grid; "Browse everything free" opens the full filterable grid (`/free?all=1`).
- **Verification (localhost:3000, headless Chrome long-scroll script):** Maurice, RGee, Explore at 1440 and 375, `/free`, `/documentaries`: 35–37 batches each, average batch 55–160 ms after warm-up (no slowdown; later batches faster), max ~650 ms on the dev server, 0 duplicate titles, 0 console errors, live `<img>` count capped at ~370–700. No Next issue badge on any home. Lint, typecheck, build pass.
- Files: `scripts/lib/extra-rows.ts` (new), `scripts/export-catalog.ts`, `src/app/api/rows/route.ts` (new), `src/components/rows/{EndlessRows (new),LazyRow}.tsx`, `src/components/browse/SectionPage.tsx`, `src/app/page.tsx`, `src/lib/{catalog,feed,rules,types}.ts`, `src/config/profiles.ts`.

### NEXT_STEPS.md §6 and §7 — sensitive content, recommender profiles (2026-12-05)

- **Recommenders (§7.1–7.2):** Maurice and RGee now get only taste rows across every service: Top Picks for <Name>, one row per taste, "Because you liked <seed>" (Maurice: Game of Thrones, Dark, Gone Girl; RGee: Bridgerton, Gossip Girl, To All the Boys…), Critically Acclaimed / Hidden Gems / New & Trending in Your Genres, Binge-Worthy Series, then Continue Watching / My List (stored, filled in Phase 6b/8). No Trending, Free to Watch or generic genre rows on these homes; the free rows were removed.
- **Quality bar** (`QUALITY` in `src/config/profiles.ts`): rating ≥ 7.0 with ≥ 300 votes (movies) or ≥ 200 (series). Hidden Gems: ≥ 7.0 with 40–1,500 votes. Acclaimed: ≥ 8.0. "Your genres" rows also need a minimum taste match (`minTasteMatch` 0.8), so Drama alone doesn't qualify (this kept *Better Call Saul* and *Twin Peaks* out of RGee's home).
- **Captivation score** (`captivationScore` in `src/lib/rules.ts`): Bayesian rating (prior 6.8 at 400 votes) + taste match (genre weights, keyword weights, seed similarity; each profile's `taste` lives in `profiles.ts`) + 0.4 if trending + 0.3 if from this or last year − 0.4 if not free and no Kenya provider. Each request still samples from the top ~200 per row, so homes change on refresh.
- **Hero:** Maurice/RGee heroes come from the top 15 of their taste rows (any service, no free preference). Explore still prefers free.
- **Availability (§7.3):** every card, hover preview and hero shows "Free", the Kenya services' logos (up to 3, subscription first), or "Not streaming in Kenya" ("Not in Kenya" on phone-sized cards).
- **Feedback (§7.4):** hover preview has My List, thumbs up, thumbs down and "Not for me", saved per profile (localStorage). "Not for me" ids are mirrored to a cookie (`okeyoflix-hidden`, newest 120), so the server never picks them for rows, Top 10 or hero, and cards hide them on the client too. The taste engine that uses these lists is Phase 8.
- **Sensitive content (§6.2):** `Title.isSensitive` (data-model change requested by Maurice; rules = `isSensitive` in `src/lib/rules.ts`, 184 titles) is set at export. These titles are back in rows, grids and search, shown heavily blurred under a dark cover with an eye-slash icon and "Sensitive content — tap to reveal" (title stays visible). A tap reveals for this browser session only (sessionStorage). Hover never opens a preview for a covered card. They're never in a hero pool and never first in a row. Play from the preview asks "This title contains sensitive content. Continue?". Per-profile "Always show sensitive content" switch in the profile menu (default off).
- **Soapy Dramas (§6.3):** hard-excludes medical/police/crime procedurals by keyword (`PROCEDURAL_KEYWORDS`) plus a manual per-row `excludeTitles` list (ER, Holby City, Casualty, Chicago Med, The Good Doctor, Doctors). Also a generic `excludeKeywords` rule option. ER no longer appears.
- **Fixes (§7.5):** the dev "Issues" badge came from `Math.random()` during prerender; `readPrefs()` now calls `await io()` (Next 16.5's API) before any per-request work, so the badge is gone. Landscape art: rows where most cards are 16:9 thumbnails render as wide cards; in poster frames, non-poster art is shown whole on a dark matte (never cropped to 2:3). Every card now has a real placeholder (gradient, film mark, title) under the image; a failed image retries once without the srcset, then shows the placeholder. *The Man with the Golden Arm*'s TMDB poster loads at every size (all 200 OK), so the "purple block" was the old blur placeholder showing while the image was missing; it can no longer appear empty.
- **Lighthouse (§6.3, installed as devDependency `lighthouse`):** mobile, production build on port 3007. Home (Explore): performance 61→65, accessibility 100, best practices 96, SEO 91, CLS 0, LCP 3.1 s, TBT 3.8 s → 1.7 s after removing CSS-blur letterbox fills. /free: 71 / 95 / 92 / 91. The remaining TBT is rendering ~160 eager cards on a throttled CPU; row virtualisation comes with §8.
- **Verification:** headless Chrome over the DevTools protocol (no Playwright tool in this session) on localhost:3000 at 1440×900 and 375×812, for Maurice, RGee, Explore and /free, top and scrolled: no Next issue badge, 0 broken images, sensitive titles covered and never first in a row, every card shows availability, landscape rows render 16:9. Lint, typecheck and build pass.
- Files: `scripts/export-catalog.ts`; `src/lib/{rules,types,card,catalog,feed,home,prefs-store}.ts`; `src/config/{profiles,profile-meta}.ts`; `src/components/cards/{CardArt (new),FeedbackButtons (new),PosterCard,CardPreview}.tsx`, `src/components/{hero/Hero,rows/RowList,rows/LazyRow,ui/Badge,nav/TopNav,icons}.tsx`; `src/app/page.tsx`, `src/components/browse/SectionPage.tsx`; `package.json` (lighthouse).
### NEXT_STEPS.md §2 and §5 — Free tab, fresh rows, taste and hero fixes (2026-12-05)

- **Database rule (§2):** filtered grids use a `facets` table (one entry per title per filter it matches, keyed `(facet, kind, popularity)`, with kind `'*'` for "any kind") plus pre-counted `facet_counts`, `genres` and `meta.count`. No full-table scans: in development `src/lib/catalog.ts` logs every query (time, rows returned, rows read where known) and flags any plan with a full SCAN (`CATALOG_LOG=0` mutes it). Example: Movies › Drama page 5 now reads ~240 rows instead of all 55k (0.7 ms).
- **Free tab (§5.2):** `/free`: 15 genre rows (Free Picks, Documentaries, Movies, Series, Classics, Thrillers, Romance, Comedy, Sci-Fi, Space & Science, Nature, Africa, History & War, Westerns, Horror; rows under 6 hidden), then "Everything free to watch" with infinite scroll (keyset cursor via `/api/browse`: ~10 ms per 48 titles at any depth; tested to 1,536). Chips: Movies/Series, HD, length, decade, plus the genre dropdown. "Free" added to the top nav (after Home) and the mobile tab bar (Home, Free, Search, Live TV, My List; the profile avatar stays in the top nav).
- **Free only toggle (§5.2):** in the profile menu; saved per profile in localStorage and mirrored to a cookie so the server filters every row, hero and grid. Free rows now lead each home: Maurice (Free Thrillers & Mysteries, Free Documentaries), RGee (Free Romance & Drama, Free Teen & Coming-of-Age), Explore (Free Picks).
- **Fresh home (§5.3):** export stores each row's first ~200 titles with a weight (rank, rating, HD, real TMDB artwork) and a hero pool per profile/page (backdrop + synopsis; weighted to free, HD, trailer). Each request samples ~40 per row (weighted, no repeats across the page), shuffles row order slightly (first 2 fixed), and picks a random hero (free ~3 in 4 loads; always free with Free only), skipping the profile's last 3 heroes (localStorage + cookie). Top 10 stays in trending order. Lazy rows load their already-chosen ids via `/api/cards`.
- **Taste fixes (§5.4):** new rule options `excludeGenres` and `localOnly` (English, on a Kenya provider, or free with no known language) applied to all Maurice/RGee rows. Teen row requires a teen keyword and excludes crime/horror/animation/kids; Soapy Dramas excludes fantasy/sci-fi/crime/action/war/animation/kids. Posters: ~7.5 per row at 1440px, ~6 at 1024px, ~3 at 375px. Only the export step was re-run.
- **Mature content:** titles flagged by TMDB keywords (nudity, eroticism, sexploitation…) or, for unmatched uploads only, by words in the title/description (e.g. "grindhouse", "nude") are kept in the catalog but left out of rows, heroes, grids and genre counts (184 titles; see `isMature` in `src/lib/rules.ts`).
- **Hero (§5.5):** content in flow (can't overlap the nav or section header at any width), title clamped to 2 lines with a smaller size for long titles, top/left/bottom scrims, media layer sized to cover any shape (trailer has no black bars, pointer-events off), trailer fades in only after YouTube reports "playing" (backdrop stays if it never plays), mute toggle + rating chip bottom-right (mute top-right on phones). Hover preview: + My List and thumbs-up (saved per profile; pages in Phase 8); primary action is lime Play or Where to watch.
- **Fixes:** `Date.now()` prerender error (the dev "1 Issue" badge), next/image loader warnings, long provider badges truncate, "Docs" chip on phones.
- **Verification:** headless Chrome (DevTools protocol; Playwright MCP isn't available in this session) at 375/768/1024/1440 against a production build on port 3007, plus requests to Maurice's dev server: zero console errors; 3 refreshes per profile gave a different hero and row contents each time.
- Files: `scripts/export-catalog.ts`, `src/lib/{catalog,feed,prefs-store,rules,types,filters,home,image-loader}.ts`, `src/config/{profiles,pages,nav,profile-meta}.ts`, `src/components/{hero/Hero,rows/RowList,rows/LazyRow,browse/SectionPage,browse/FilterChips,browse/InfiniteGrid,cards/CardPreview,cards/PosterCard,nav/TopNav,nav/BottomTabBar,profile/PrefsSync,ui/Badge}.tsx`, `src/app/{free/page,api/cards/route,api/browse/route,layout,page}.tsx`, `docs/ui-spec.md`, `CLAUDE.md`.

### Phase 4 — home rows, hero, section pages (2026-12-04)

- **Data model (approved by Maurice):** `Title.cast` (top 10, with TMDB photos) and `Title.trailerYouTubeId` (official YouTube trailer from TMDB videos). `scripts/refetch-tmdb.ts` re-fetched 17,365 TMDB records in 15 min (0 failures). 10,174 TMDB titles now have a trailer, 16,383 have cast. Re-merge: 0 validation failures.
- **Export:** `scripts/export-catalog.ts` resolves every rule row of every profile and page once (107 rows; up to 1,000 titles each for "See all"). It writes a versioned `data/catalog-<stamp>.db` and points `data/catalog.json` at it; the site switches files within 10 s without a restart (Windows can't replace a file the dev server holds open). Heavy JSON lives in `title_blobs`, so filters scan small rows (SQL went from ~300 ms to ~25 ms). Genre lists are pre-counted. File size: 113 MB (local only).
- **Rows:** Maurice: 6 rule rows, led by Psychological Thrillers, Epic Fantasy & Political Drama, Mind-Bending Mysteries, Documentaries. RGee: 5, led by Soapy Dramas, Teen Movies & Series. Explore: 43 (8 mixed + every movie and TV genre). Every shown profile row has 125+ titles. "Top 10 This Week" (TMDB trending) is inserted third. Personal, suggestion and live rows are stored but hidden until Phases 6b/8.
- **Pages:** `/` (server-rendered per profile via a cookie that mirrors localStorage; `HomeGate`/`ProfileSync` keep them in step), `/series`, `/movies`, `/documentaries` (hero + rows; genre dropdown + filter chips switch to a paginated full-catalog grid), `/rows/[scope]/[rowId]` ("See all"), `/api/row` (lazy rows).
- **Components:** `hero/Hero` (backdrop, badges, Play/Where to watch, More info; muted trailer after 3 s via youtube-nocookie with a mute toggle, paused when scrolled away, off under reduced motion), `rows/{RowList,LazyRow}` (first 4 rows server-rendered, the rest load ~600px before they scroll into view), `cards/Top10Card`, `browse/{SectionPage,CardGrid,FilterChips,GenreSelect}`; `lib/{home,filters,image-loader}.ts`.
- **Images:** global `next/image` loader picks TMDB's own CDN sizes (w185/w342/w500/w780/w1280) instead of the Next.js optimizer. That avoids Vercel's ~1,000-images/month free optimizer limit, and the home page's srcset markup dropped from 228 KB to 83 KB.
- **Performance (local production build):** home streams fully in ~0.6 s (static shell first), section pages ~0.6 s, filtered grids ~0.3 s, lazy row API ~50 ms. Home HTML ~560 KB uncompressed (170 cards). **Lighthouse not run:** the browser extension can't reach the local server.
- Build fix: under Cache Components, the navs (which read the pathname) are wrapped in `<Suspense>`.

### Phase 3 — app shell, profile picker, /design (2026-12-04)

- **Tokens** (docs/ui-spec.md §1) as CSS variables + Tailwind theme in `src/app/globals.css`; mirrored in `src/config/theme.ts`. Tailwind names: `bg-bg`, `bg-elevated`, `bg-hover`, `border-line`, `text-fg`, `text-muted`, `bg-accent`, `text-on-accent`, `text-danger`, `bg-live`. All 13 text/background pairs pass WCAG AA (lowest: text-muted on bg-hover, 4.69:1); the table is on `/design`.
- **Font:** Inter via `next/font/google` (self-hosted at build). Wordmark "OKEYOFLIX" in lime, uppercase, letter-spaced.
- **Components:** `ui/{Logo,Button,Badge,Skeleton}`, `icons.tsx` (inline SVG, no icon dependency), `cards/{PosterCard,CardPreview}` (400 ms hover delay, ~1.4x preview via a portal, expands inward at row edges, closes on scroll; 2:3 posters, 16:9 `wide`, LIVE and progress-bar variants), `rows/Row` (page-by-page chevrons on hover, page dashes, partial card at the edge, scroll-snap swipe on touch, arrow-key navigation), `nav/{TopNav,BottomTabBar,Footer}`, `profile/{ProfilePicker,ProfileAvatar,HomeGate}`.
- **Routes:** `/` (picker until a profile is chosen, then the profile's home greeting; rows arrive in Phase 4), `/profiles` (switch/manage), `/design` (dev only: 404 in production), `not-found.tsx`, `loading.tsx`.
- **Profile state:** `src/lib/profile-store.ts` (`useSyncExternalStore` + localStorage key `okeyoflix:profile`, synced across tabs; in-memory fallback if storage is blocked; no picker flash before hydration).
- **Data:** `src/lib/card.ts` (`CardTitle` view model, `toCard`, `lengthLabel`); `src/config/profile-meta.ts` (display data split from the row rules so client bundles stay small); `src/config/nav.ts`.
- **Config:** `next.config.ts` allow-lists image hosts (image.tmdb.org, archive.org/services/img, i.ytimg.com, upload.wikimedia.org) and marks `better-sqlite3` as a server external package.
- **Phase 2 carry-over:** 19 news/talk channels tagged `contentType: "news-talk"` (international and Kenyan news broadcasters, US and UK National Archives). Their uploads get topic `news` and are never documentaries. Playable documentaries went from 23,996 to 22,600; the catalog was re-merged and re-exported (0 validation failures).
- **Verification:** lint, typecheck, build pass. Over HTTP: `/`, `/profiles`, `/design` return 200 with the TMDB/JustWatch attribution; `/design` renders 166 poster images and 17 Free badges; unknown routes return 404 with the friendly page; the image optimizer serves TMDB posters. **Not verified visually:** the Chrome extension could not load the local dev server, so the 375 / 768 / 1440 px layouts and the hover/scroll behaviour still need Maurice's eyes.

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

### Answers from Maurice (2026-12-05)

- **Smart-search people (DB size):** keep all 141,818 people in the export for now (catalog 330.4 MB is fine). Revisit pruning (e.g. people with ≥ 2 titles) at Phase 10 with real Turso numbers.
- **Showmax / Disney+ / Apple TV+ missing from JustWatch Kenya data:** nothing to do; keep the "originals" fallback pages (service's own TMDB network/company titles, with a note).
- **Sports broadcaster list:** confirmed. All 19 leagues marked `verified` (by Maurice, 5 Dec); the "Watch live in Kenya" panel now shows on /sports and sports titles.
- **sharp:** add it (dev dependency) for the thumbnail scan. Done: `scripts/scan-thumbs.ts` (letterbox bars ≥ 9% each side, blank frames ≥ 97% black), results in `data/thumb-scan.json`, used by the export.

- **Turso client:** add `@libsql/client` and continue. Done (adapter above).

- **File playability check:** restart memory-safe (concurrency 4, `--max-old-space-size=1024`, atomic checkpoints, resume from the checkpoint). Done: `npm run check-playable` now has these defaults.
- **Old catalog exports:** delete them and keep only the current one. Done (one file still held open by the dev server is removed by the next export's cleanup). The stale `data/catalog.db.tmp` from 4 Dec was removed too.
- **African vote bar:** keep as planned (≥ 6.3 rating, ≥ 50 votes, for African and reality titles).
- **Refresh schedule:** as in the BUILD_PLAN Phase 10 table: sports and live every 6 h; new uploads and TMDB trending/providers daily; playability and full rebuild weekly. Add `npm run refresh:daily` for local updates before deployment.
- **Sports broadcaster list:** posted in the Phase 6 report for verification; panel hidden until confirmed.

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

### NEXT_STEPS §6–7 decisions (2026-12-05)

- Supersedes §5: Maurice's and RGee's homes no longer lead with free rows (Explore keeps Free Picks first). Sensitive titles are shown blurred rather than hidden.
- There is no title modal or watch page yet (Phase 5), so the full Kenya options list and the Play confirmation live where Play exists today (hover preview). Mobile cards have no hover, so phone feedback buttons arrive with the title page (FeedbackButtons and HiddenNotice are ready for it).
- "Because you liked" rows use a slightly lower bar (6.8, 100/60 votes) so they reach 6+ titles; some are short (6–18).

### NEXT_STEPS §5 decisions (2026-12-05)

- Free rows lead every home (supersedes the Phase 4 acceptance "Maurice's home leads with Psychological Thrillers…": those rows now come right after the two free rows).
- Mature/exploitation titles are hidden from rows, heroes and grids by default (still in the catalog). Say if you'd rather show them.
- Taste rows (Maurice, RGee) are English / Kenya-available / free only; foreign-language titles stay in Explore.
- The rating chip beside the mute button shows the TMDB rating (we have no age certifications).
- `NEXT_STEPS.md` stays in git (Maurice, 2026-12-04).

### Phase 4 decisions

- Maurice approved `cast` and `trailerYouTubeId` on `Title` (2026-12-04).
- Profile is mirrored into a cookie (`okeyoflix-profile`) so the server can render the right home; localStorage stays the source of truth.
- Genre navigation is a header dropdown on section pages (UI spec) rather than a nav menu.
- "Top 10 This Week" uses TMDB's global weekly trending (there is no Kenya-specific Top 10 source).
- Hero rotates daily among the first rows' top titles, preferring ones with a trailer.
- Images bypass the Next.js optimizer (TMDB CDN sizes via a custom loader).

### Phase 3 decisions

- Profile avatar tints changed to palette-friendly colours (Maurice lime, RGee lavender, Explore cyan). Maurice's old tint was Netflix red, and red is now reserved for errors and LIVE.
- LIVE badge uses a red dot (the one non-error use of red; recommended, no objection from Maurice).
- Match % and thumbs-up are hidden until the suggestions engine (Phase 8); "+ My List" appears in card previews only once Phase 8 wires it up.
- "Manage profiles" opens the picker. The three profiles are fixed in config, so there's nothing to edit yet.
- On tablet and mobile (< 1024px) the top nav shows section chips (Series, Movies, Documentaries, Sports); Home, Search, Live TV, My List and Profile are in the bottom tab bar (< 768px).
- **Waiting on Maurice:** adding `cast` and `trailerYouTubeId` to `Title` (data-model change, needed for the title modal and hero trailer in Phases 4–5).

### Phase 2 decisions

- Archive licence policy (b) applied: CC BY-family, CC0 or PD-mark accepted; the old `licenses/publicdomain/` URL alone is rejected; `prelinger` and `nasa` are trusted collections. **Extra safeguard:** CC0/PD-mark items dated 1978 or later are rejected, because works from that year onward are automatically copyrighted.
- Uncertain matches are left unmerged (standalone titles) and logged for review.
- Hidden Gems cutoff left at 30 for now (no row fell short).
- Blender open movies are all under 20 min, so they yield 0 under the feature-length rule.

## Open issues

- **Dev server CSS is stale:** Tailwind in the running `npm run dev` stopped generating new classes (e.g. `top-16`, `max-w-5xl`). Restart `npm run dev` to see new styles; the production build is correct.
- **Prefetch 404s in production:** nav links to pages from later phases (`/my-list`, `/search`, `/about`) 404 when prefetched; they disappear as those phases land.
- **Mobile Safari not tested** (Playwright here is Chromium). Wikimedia `.webm` files may not play on older iOS.
- **Flags** show as letters ("KE") on Windows, which has no flag emoji; phones show flags.

- **African Stories is small (11):** of 857 KE/NG/ZA titles only 40 pass the 6.3 / 50-vote bar (African titles get few TMDB votes; only 1 Kenyan title qualifies). Lowering the vote minimum would grow it.
- ~~African Stories is hidden (fewer than 6 titles).~~ Superseded. The catalog has no origin-country data, and Blood & Water, Shanty Town, The Wedding Party, Young Famous & African, Real Housewives of Nairobi and Grown-ish were never ingested. The keyword proxy mostly found Hollywood films set in Africa, which are now excluded. Needs Maurice's approval: a TMDB ingest run (free) discovering KE/NG/ZA titles + adding `originCountries` to `Title` (data-model change).
- **Reality TV row is short (8).** Same fix (more reality titles from that ingest).

- **Sports where-to-watch is unverified:** Maurice to check `data/sports-where-to-watch.json` and set `verified: true` per league; until then the sports panel stays hidden.
- **Unknown title URLs return HTTP 200** (the not-found page streams after the status is sent, a Next.js partial-prerendering limitation). The page shown is correct; only the status code is wrong. Revisit at Phase 9/10.
- **Play buttons lead to `/watch/...`, which doesn't exist until Phase 6.**

- **Maurice's dev server serves a stale stylesheet:** Tailwind classes from files created after it started are missing, so the hero collapses and overlaps the nav. A production build is correct. Fix: restart `npm run dev` (Ctrl+C, then run it again).
- **YouTube overlay in headless checks:** the trailer shows YouTube's touch overlay (pause/skip icons) in headless Chrome. Expected to be hidden on desktop browsers (`controls=0`); Maurice to confirm in his browser.
- **Unmatched Archive uploads look poor** (video-frame thumbnails, no genres): they're weighted lower in rows but still fill the Free grid. Better artwork/metadata in Phase 9.
- **Small free rows:** Free Teen (11), Free Series (12), Free Nature (10).
- Catalog file is now 153 MB (facets, pools); local only until Phase 10.

- **Lighthouse not run** (it isn't installed, and `npx lighthouse` would download it). Visual checks are now done with headless Chrome. Maurice to run DevTools → Lighthouse → Mobile on the home page, or approve installing Lighthouse.
- **Free series are thin:** only 12 playable series (classic TV grouping is weak, deferred to Phase 9), so the Series page's "Free to Watch Now" row has 12 titles.
- **Catalog file grew to 113 MB** (card JSON, row lists, cast). Fine locally; revisit with hosting at Phase 10.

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
