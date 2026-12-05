# QA checklist (Phase 9)

Run against a production build (`npm run build`, then `npx next start -p 3007`; stop it afterwards) and the dev server at http://localhost:3000 for the "zero Issues" check. Every page is checked at **1440px** and **375px**. Record results in `PROGRESS.md` with the date, the build and any failures.

Global pass criteria on every page: **0 console errors**, **0 Next.js dev "Issues"**, no horizontal scrollbar at 375px, attributions in the footer (TMDB, JustWatch).

## 1. Profiles and shell
- [ ] `/profiles` shows Maurice, RGee and Explore; picking one lands on its home and sets the avatar menu.
- [ ] Switching profile stops any playing video and changes rows, hero, My List and progress.
- [ ] Top bar: links work; the search icon opens `/search`; the mobile bottom bar is visible at 375px.
- [ ] "Free only" toggle per profile: rows, hero, search and grids show only FREE titles while on.
- [ ] 404 page for an unknown URL; the error boundary shows "Something went wrong" with Try again.

## 2. Home (each profile)
- [ ] Hero: text, backdrop and trailer all belong to the same title; trailer muted, stops behind a modal.
- [ ] 100 refreshes show 100 different heroes (or the whole deck once before any repeat).
- [ ] Explore: at least 2 "Free Picks" rows near the top; Live TV row after the first rows.
- [ ] Rows: arrows and page dots at 1440px, swipe at 375px; hover preview after a pause, never on touch.
- [ ] Continue Watching appears after playing something, most recent first; hidden when finished (>95%).
- [ ] Top Picks and Because You Watched appear after some history; rating titles changes Top Picks.
- [ ] "Not for me" removes a title from rows, hero and grids for that profile only.
- [ ] Sensitive titles are blurred until revealed.

## 3. Title detail (modal and full page)
- [ ] Opening a card shows the modal; reloading shows the full `/title/…` page with the same content.
- [ ] FREE titles: Play button; catalog-only: "Where to watch in Kenya" grouped by type, with JustWatch credit.
- [ ] Unplayable free titles show the specific reason (blocked in Kenya, age-restricted, removed…).
- [ ] Series: season dropdown and episodes; "More like this" respects the profile's language/kind rules.
- [ ] My List, thumbs up/down, "Not for me" and "I've watched this" (catalog-only) persist after reload.
- [ ] Trailer stops when closed, when the modal closes, and when opening another title.

## 4. Player (`/watch/…`)
- [ ] 30 random FREE titles across YouTube, Archive, Wikimedia and TMDB-matched: each plays full-size within 15 s of pressing Play, or shows a specific reason.
- [ ] Fit at 1920×1080, 1366×768, 1440×900 and 375×812: whole video inside the window, YouTube's bottom controls visible, no scrollbar, nothing under the top bar.
- [ ] Fallback to the next source with "Playing backup source"; "Watch on YouTube" for embed-blocked videos.
- [ ] Resume prompt after leaving mid-way; keyboard: space/K, ←/→, M, F.
- [ ] Back returns to where the viewer came from; audio never continues after leaving.

## 5. Live TV and Sports
- [ ] `/live`: regional rows, Kenya first; offline or Kenya-blocked channels hidden; switching stops the old stream.
- [ ] `/sports`: Football, Basketball, Combat, Rugby switcher; rows per league; "most live matches are not free" note.
- [ ] "Watch live in Kenya" panel shows only broadcaster entries Maurice has verified.

## 6. Search and browse
- [ ] `/search`: results update as you type, typical query < 100 ms, "Did you mean" on typos, popular titles when empty.
- [ ] Each filter (type, genre, topic incl. sports, decade, length, language, service, HD, free) narrows results.
- [ ] `/free`, `/movies`, `/series`, `/documentaries`: genre dropdown and chips; infinite grid keeps loading.

## 7. My List and data
- [ ] `/my-list` shows Saved and Watched for the active profile only.
- [ ] Export downloads a JSON file; importing it into another profile merges lists and progress.
- [ ] Lists, progress and ratings survive reloads and a browser restart; profiles never share them.

## 8. Accessibility
- [ ] Keyboard only: skip link, visible focus on every control, rows navigable with arrows/Tab, modal traps focus and Esc closes.
- [ ] Every image has alt text (decorative ones empty); icon buttons have aria labels.
- [ ] WCAG AA contrast for text on dark and on lime (dark text on lime only).
- [ ] `prefers-reduced-motion`: no autoplaying trailers, no animated transitions.
- [ ] Lighthouse mobile (production build): accessibility ≥ 95, best practices ≥ 95, SEO ≥ 90; note performance.

## 9. SEO and sharing
- [ ] Each page has its own `<title>` (`<Title> · OkeyoFlix`) and description.
- [ ] `/robots.txt` and `/sitemap.xml` load; the Open Graph image renders; title pages share their artwork.

## 10. Legal
- [ ] Only approved sources play (YouTube channels in `data/youtube-sources.json`, Archive, Wikimedia, NASA, Blender, official live streams).
- [ ] Copyrighted titles never show Play; they link out to Kenyan providers.
- [ ] `/about` lists sources, licences, TMDB and JustWatch credits and a contact for removal requests.
