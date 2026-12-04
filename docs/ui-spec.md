# UI/UX spec

Source: Maurice (NEXT_STEPS.md §4, updated 2026-12-04 with the §5 feedback). Applies from Phase 3 onward; kept in sync with NEXT_STEPS.md. All UI work must follow this file.

**Principle:** the interface must look and behave like Netflix (layout, scrolling, posters, interactions, motion). **Only the colour palette changes**, taken from the "Positivus" design. Do not use Netflix's logo, name or proprietary font.

## 1. Colour tokens (Tailwind theme + CSS variables)

| Token            | Value     | Use                                                                                                            |
| ---------------- | --------- | -------------------------------------------------------------------------------------------------------------- |
| `--bg`           | `#191A23` | Page background (replaces Netflix black)                                                                       |
| `--bg-elevated`  | `#22232E` | Cards, modals, menus                                                                                           |
| `--bg-hover`     | `#2F3040` | Hovered cards and rows                                                                                         |
| `--border`       | `#3A3B47` | Dividers, outlines                                                                                             |
| `--text`         | `#F3F3F3` | Primary text                                                                                                   |
| `--text-muted`   | `#9A9BA3` | Secondary text, inactive nav                                                                                   |
| `--accent`       | `#B9FF66` | Replaces Netflix red: logo, Play button, progress bars, active nav, focus rings, "Free" badge, selected states |
| `--accent-hover` | `#A6EB52` | Hover state for accent                                                                                         |
| `--on-accent`    | `#191A23` | **Always dark text on lime — never white on lime**                                                             |
| `--danger`       | `#FF5C5C` | Errors only; also the "LIVE" dot                                                                               |

Rules: lime is for emphasis only, never large background areas. Every text/background pair must meet WCAG AA contrast.

## 2. Typography

- Inter (via `next/font`).
- Netflix-like hierarchy: hero title 40–56px bold (clamped to 2 lines); row titles 18–20px semibold; card meta 12–13px.
- Logo wordmark "OKEYOFLIX" in `--accent`, uppercase, letter-spaced.

## 3. Netflix behaviours to replicate

**Navigation**

- Top nav transparent over the hero, fading to solid `--bg` after scrolling about 80px, with a dark top gradient scrim so links stay readable over images.
- Links: Home, **Free**, Series, Movies, Documentaries, Live TV, Sports, My List. A search icon expands into an input. The profile avatar has a dropdown (switch profile, manage profiles, "Free only" toggle).
- Mobile: bottom tab bar (Home, Free, Search, Live TV, My List).

**Profile picker ("Who's watching?")**

- Centred grid of large square avatars: Maurice, RGee, Explore. Hover: lime border and slight scale.

**Hero / billboard**

- Full-bleed backdrop with a bottom fade into `--bg`; title, 2–3 line synopsis, badges (HD, year, rating, Free or provider).
- Buttons: **Play** (lime, dark text) for free titles or **Where to watch** for paid titles, plus **More info** (grey).
- After about 3 s, autoplay the trailer **muted** if one is available, with a mute toggle at the bottom-right of the hero. Pause when scrolled out of view.
- Full layout details: §7 Hero layout.

**Rows**

- Horizontal rows of posters (2:3) for movies and series; 16:9 thumbnails for Continue Watching and Live TV.
- Size: about 7–8 posters per row at 1440px, 6 at 1024px, 3 at 375px.
- Desktop: rows page left/right with chevrons that appear on hover, plus page-indicator dashes top-right. Leave a partly visible card at the edge as a scroll hint.
- Mobile: native swipe with scroll-snap.
- Hover (desktop, about 400 ms delay): the card enlarges (about 1.4x) into a preview panel with backdrop, primary action (Play or Where to watch), **+ My List**, **thumbs-up**, expand (opens the modal), and meta (match %, length, quality, genres). The first and last visible cards expand inwards so they don't overflow the screen.
- A "Top 10 today" row with large outlined numbers beside posters.
- Continue Watching: thin lime progress bar under each thumbnail.
- Badges: "Free" (lime) for playable titles; provider name (e.g. Netflix) for catalog-only; "LIVE" with a red dot for live channels; "HD" chip.
- Hide any row that has no titles.

**Title detail**

- Opens as a large centred **modal** over the page (like Netflix), with its own URL (`/title/[slug]`) so links and refresh work.
- Contents: backdrop or trailer header; Play or Where to watch; + My List; synopsis; cast; genres; "Episodes" with a season dropdown for series; "More like this" grid; "About" section.

**Player**

- Full-screen black player; controls auto-hide after 3 s; lime scrubber; back arrow; title; next episode; quality badge; a "Playing backup source" note when falling back.
- "Next episode" countdown at the end of series episodes. "Skip intro" is not required.

**Browse and search**

- Genre pages with a genre dropdown in the header, like Netflix. Filter chips: decade, length, HD only, Free to watch.
- Search: the results grid updates as you type; the empty state suggests popular titles.

**Motion and loading**

- Card hover 200–300 ms ease-out; modal fade and scale.
- Skeleton shimmer posters while loading; lazy-load rows as they scroll into view; images with blur placeholders.
- No layout shift (CLS about 0): reserve space for images, the hero and rows before they load.

**Accessibility**

- Full keyboard navigation: arrow keys within rows, Enter to open, Esc to close modals.
- Visible lime focus ring.
- Reduced-motion support: no autoplay, no scaling.

## 4. Responsive targets

Must work at 375px, 768px and 1440px widths.

## 5. Out of scope for now

Sports content (deferred), accounts/sync (Phase 11), classic TV grouping fixes (Phase 9).

## 6. Free tab and fresh rows (NEXT_STEPS §5.2–5.3)

- **Free** sits after Home in the top nav and in the mobile tab bar. `/free` shows everything playable in-site: genre rows first, then a full grid (chips: Movies/Series, HD, length, decade; genre dropdown) with infinite scroll.
- A **Free only** toggle in the profile menu (saved per profile) limits every page, row and hero to playable titles.
- Each profile's home leads with two free rows. Rows are re-sampled on every load from a ~200-title pool; row order shuffles slightly (first two fixed); no title repeats on a page; the hero is random (free ~3 in 4 loads) and avoids the last 3 picks. Top 10, Continue Watching and My List stay stable.

## 7. Hero layout (NEXT_STEPS §5.5)

- **Full-bleed:** the trailer/backdrop currently renders as a small box (~375x170) in the top-left. It must be 100% width, about 56.25vw tall (capped at ~85vh), object-fit: cover, behind the hero text. The YouTube trailer iframe must be scaled to cover the area, with no black bars and pointer-events: none.
- **No overlap with nav:** the hero title currently prints over the logo and nav links. Hero content must sit below the nav, positioned in the lower-left third, like Netflix. Clamp the title to 2 lines, using a smaller font for long titles.
- **Scrims:** a top gradient (dark to transparent, ~120px) under the nav, plus left and bottom gradients behind the hero text so text stays readable over any image.
- **No layout shift:** reserve the hero's height before the backdrop or trailer loads. The backdrop image shows first, then the trailer cross-fades in over it. (Content currently jumps ~15px when the trailer loads.)
- **Mute/unmute button:** bottom-right of the hero, beside an age/rating chip, like Netflix (currently top-left, overlapping the logo).
- **Hero choice:** prefer FREE and HD titles (per 5.2); a catalog-only title may appear at most 1 in 4 loads.
- **Hover preview card:** add the missing **+ My List** and **thumbs-up** buttons. Primary action = **Play** (lime) for free titles, **Where to watch** for paid ones.

## 8. Recommender homes, availability, feedback, sensitive content (NEXT_STEPS §6.2, §7)

- **Maurice and RGee homes:** taste rows only (Top Picks for <Name>, taste rows, "Because you liked <seed>", Critically Acclaimed / Hidden Gems / New & Trending in Your Genres, Binge-Worthy Series, Continue Watching, My List). Titles come from any service, ranked by captivation score, and meet the quality bar. Hero = a top taste match. Explore and /free keep the free-first behaviour.
- **Availability on every card and the hero:** lime "Free", or up to 3 Kenya service logos (20 px on cards, 28 px on the hero, rounded), or a muted "Not streaming in Kenya" chip ("Not in Kenya" below 768 px on cards).
- **Card art:** posters fill 2:3 frames; rows where most art is 16:9 use wide cards; non-poster art in a 2:3 frame is shown whole on a black matte with the title over a bottom gradient. Every card has a placeholder underneath (gradient, film icon, title) so no frame is ever empty.
- **Feedback (hover preview; title page in Phase 5):** + My List, thumbs up, thumbs down, "Not for me" (eye-slash). "Not for me" removes the card at once and the title never returns for that profile.
- **Sensitive content:** image blurred (blur-2xl) under a black/65 cover, eye-slash icon, "Sensitive content — tap to reveal", title kept at the bottom. First tap reveals (session only); hover never opens a preview while covered; never the hero or a row's first card; Play asks "This title contains sensitive content. Continue?". Profile menu switch: "Always show sensitive content" (off by default).

## 9. Endless feed (NEXT_STEPS §8)

- Homes and the Free / Series / Movies / Documentaries pages never run out: after the top rows, batches of ~5 rows load ~1.5 screens before the bottom, with two skeleton rows while loading. Endless rows hold 20 cards; no title repeats on the page.
- Rows far off-screen collapse to empty blocks of the same height (images unmount).
- True end: a panel "You've reached the end — explore more" with "Switch to Explore" (lime) and "Free to watch"; the footer follows.
- Free page: "Browse everything free (full grid with filters)" button under the top rows.
