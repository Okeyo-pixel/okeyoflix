# CLAUDE.md — Project Rules for Claude Code

This file is read at the start of every session. Follow it strictly.

## The project
**OkeyoFlix** — a personal, Netflix-style streaming hub for three profiles (Maurice, RGee, Explore), to be deployed at a subdomain of mauriceokeyo.com (e.g. watch.mauriceokeyo.com).

It does two things:
1. **Plays free, legal content in-site:** documentaries, public-domain films, official YouTube uploads, Wikimedia/NASA/Blender videos, official live TV and official sports highlights.
2. **Recommends and tracks everything else:** copyrighted films and series appear with "Where to watch in Kenya" links (TMDB watch-provider data, region `KE`).

**`BUILD_PLAN.md` is the single source of truth for scope, phases, standing rules and profile tastes.** `PROGRESS.md` tracks status. `NEXT_STEPS.md` is a history of earlier decisions; where it differs from `BUILD_PLAN.md`, the build plan wins.

## How we work

### Autonomy: keep working, don't idle
1. **Default is to keep going.** Work through `BUILD_PLAN.md` phase by phase without waiting for "continue". When a phase is finished:
   - Run `npm run lint`, `npm run typecheck` and `npm run build`; all must pass.
   - Run the phase's acceptance checks, including Playwright visual checks against http://localhost:3000.
   - Update `PROGRESS.md`, commit (e.g. `phase-5: title detail modal`), post a **short** report (summary table, acceptance results, one-line visual check, URLs to open), then **start the next phase immediately**.
2. **Stop and ask ONLY for decisions that need Maurice:**
   - adding a paid service, or anything that could cost money
   - adding a dependency not already named in the plan
   - changing the data model beyond what the plan describes
   - deleting files or data
   - approving content sources (YouTube channels, live channels, sports "where to watch" data)
   - anything legally unclear, or a genuine contradiction in the plan
3. **Even when blocked, don't idle.** Add the question to a **"Waiting on Maurice"** list at the top of `PROGRESS.md`, ask it in one short message, then continue with any other task that doesn't depend on the answer: other open items, the next phase's independent parts, tests, performance or accessibility fixes, documentation. Return to the blocked item once he answers.
4. **Long-running jobs** (ingest, export, refetch): run them in the background and keep working on independent tasks. Never touch files or databases a running job is writing. Exports write to a temp file and are swapped in atomically at the end.
5. **Pause on request.** If Maurice says "pause" or "stop", finish the current small step safely, commit, report, and wait.
6. **Never skip a checklist item silently.** If something can't be done, say why and log it in `PROGRESS.md` under "Open issues".
7. **Plan replacements.** When Maurice replaces `BUILD_PLAN.md`, re-read it, compare it with the code, keep `[x]` only for work that's actually done, and continue.

### Working setup
- Maurice runs `npm run dev` himself in a separate terminal. **Never start another dev server**, and never leave a production server running after a check.
- Visual checks use the Playwright MCP browser against **http://localhost:3000**, with screenshots at 1440px and 375px.
- **Zero console errors and zero Next.js dev "Issues"** is an acceptance criterion for every phase.
- All UI work must follow `docs/ui-spec.md` (Netflix layout and behaviour, Positivus colours).
- Lighthouse is installed as a dev dependency; run mobile audits yourself.
- Keep secrets out of git. Keys go in `.env.local`; keep `.env.example` updated with placeholder names only. `data/catalog.db` stays out of git until Phase 10.

## Legal content rules (hard rules)
- Only play video from: official broadcaster/rights-holder YouTube channels (approved in `data/youtube-sources.json`), Internet Archive items with clear licences or trusted collections, Wikimedia Commons, NASA, Blender open movies, and broadcasters' own officially published live streams.
- **Never** add torrent sources, scrapers of streaming sites, unofficial "free movie" APIs, IPTV aggregator lists, re-upload channels, or any embed that serves copyrighted content without the rights holder's permission. If asked to, refuse and explain.
- Copyrighted titles are **catalog-only**: show metadata and "Where to watch" links; never in-site playback.
- Display TMDB attribution ("This product uses the TMDB API but is not endorsed or certified by TMDB") and JustWatch attribution for watch-provider data.

## Tech stack
- Next.js (App Router) + TypeScript (strict) + Tailwind CSS
- Catalog: SQLite (`better-sqlite3`) behind `src/lib/catalog.ts`; Turso (SQLite-compatible) planned for Phase 10. Every query is indexed or uses FTS5; no full-table scans on page load.
- Video: YouTube IFrame Player API, HTML5 `<video>` (hls.js only for official HLS), all through the global media controller ("one video at a time").
- Hosting: Vercel (free tier). Package manager: npm.

## Conventions
- Components in `src/components`, pages in `src/app`, data access in `src/lib`, config in `src/config`, scripts in `scripts/`.
- Server components by default; client components only where interactivity needs it.
- Every network fetch is typed, handles errors, and is cached (`revalidate`) where sensible.
- Images via `next/image` with TMDB, archive.org, ytimg and wikimedia domains allow-listed.
- Mobile-first: everything must work at 375px width.
- Dark, cinematic UI. No placeholder lorem ipsum in shipped pages.
