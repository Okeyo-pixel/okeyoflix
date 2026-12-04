# UI/UX spec

Source: Maurice, 2026-12-04. Applies from Phase 3 onward (referenced in BUILD_PLAN Phases 3–9).

**Principle:** the interface looks and behaves like Netflix (layout, scrolling, posters, interactions, motion). Only the colour palette changes, taken from the "Positivus" design. Do not use Netflix's logo, name or proprietary font.

## 1. Colour tokens (Tailwind theme + CSS variables)

| Token            | Value     | Use                                                                                                            |
| ---------------- | --------- | -------------------------------------------------------------------------------------------------------------- |
| `--bg`           | `#191A23` | Page background (replaces Netflix black)                                                                       |
| `--bg-elevated`  | `#22232E` | Cards, modals, menus                                                                                           |
| `--bg-hover`     | `#2F3040` | Hovered cards / rows                                                                                           |
| `--border`       | `#3A3B47` | Borders                                                                                                        |
| `--text`         | `#F3F3F3` | Primary text                                                                                                   |
| `--text-muted`   | `#9A9BA3` | Secondary text, inactive nav                                                                                   |
| `--accent`       | `#B9FF66` | Replaces Netflix red: logo, Play button, progress bars, active nav, focus rings, "Free" badge, selected states |
| `--accent-hover` | `#A6EB52` | Accent hover                                                                                                   |
| `--on-accent`    | `#191A23` | ALWAYS dark text on lime (never white on lime)                                                                 |
| `--danger`       | `#FF5C5C` | Errors only                                                                                                    |

Rules: lime is for emphasis only; never use it for large background areas. Check WCAG AA contrast for every text/background pair.

## 2. Typography

Inter (`next/font`), with a Netflix-like hierarchy: hero title 40–56px bold, row titles 18–20px semibold, card meta 12–13px. Logo wordmark "OKEYOFLIX" in `--accent`, uppercase, letter-spaced.

## 3. Netflix behaviours to replicate

### Navigation

- Top nav transparent over the hero, fading to solid `--bg` after scrolling ~80px.
- Links: Home, Series, Movies, Documentaries, Live TV, Sports, My List; a search icon expands into an input; a profile avatar with a dropdown (switch profile, manage profiles).
- Mobile: bottom tab bar (Home, Search, Live TV, My List, Profile).

### Profile picker ("Who's watching?")

- Centred grid of large square avatars (Maurice, RGee, Explore); hover = lime border + scale.

### Hero / billboard

- Full-bleed backdrop with a bottom fade into `--bg`; title, 2–3 line synopsis, badges (HD, year, rating, Free / provider).
- Buttons: Play (lime, dark text) and More info (grey). After ~3 s, autoplay the trailer MUTED if available, with a mute toggle; pause when scrolled out of view.

### Rows

- Horizontal rows of posters (2:3) for movies/series and 16:9 thumbnails for Continue Watching and Live TV.
- Desktop: rows scroll by page with left/right chevrons that appear on hover, plus page-indicator dashes top-right; a partially visible card at the edge as a scroll hint.
- Mobile: native swipe with scroll-snap.
- Hover (desktop, ~400 ms delay): the card enlarges (~1.4x) into a preview panel with backdrop, Play, + My List, thumbs-up, expand (opens modal), and meta (match %, length, quality, genres). The first and last cards in view expand inward so they don't overflow the screen.
- "Top 10 today" row with large outlined numbers beside posters.
- Continue Watching: thin lime progress bar under each thumbnail.
- Badges: "Free" (lime) for playable titles, provider name (e.g. Netflix) for catalog-only, "LIVE" red dot for live channels, "HD" chip.

### Title detail

- Opens as a large centred MODAL over the page (like Netflix), with its own URL (`/title/[slug]`) so links and refresh work.
- Contents: backdrop/trailer header, Play / Where to watch, + My List, synopsis, cast, genres, "Episodes" with a season dropdown for series, "More like this" grid, "About" section.

### Player

- Full-screen black player; controls auto-hide after 3 s; lime scrubber; back arrow, title, next episode, quality badge, "Playing backup source" note when falling back.
- "Skip intro" is not required. "Next episode" countdown at the end of series episodes.

### Browse and search

- Genre pages with a genre dropdown in the header, like Netflix. Filter chips: decade, length, HD only, Free to watch.
- Search: the results grid updates as you type; the empty state suggests popular titles.

### Motion and loading

- Card hover 200–300 ms ease-out; modal fade + scale; skeleton shimmer posters while loading; lazy-load rows as they scroll into view; images with blur placeholders.

### Accessibility

- Full keyboard navigation (arrow keys within rows, Enter to open, Esc to close modals); visible lime focus ring; reduced-motion support (no autoplay, no scaling).

## 4. Deliverable for Phase 3

Before building pages, create a `/design` route (dev only) that shows all tokens, buttons, badges, a poster card in its default/hover/focus states, and a sample row, so Maurice can approve the look before everything else is built.
