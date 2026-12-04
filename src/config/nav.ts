/** Top-nav sections (docs/ui-spec.md §3 Navigation). Pages arrive in Phases 4–8. */
export const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/free", label: "Free" },
  { href: "/series", label: "Series" },
  { href: "/movies", label: "Movies" },
  { href: "/documentaries", label: "Documentaries" },
  { href: "/live", label: "Live TV" },
  { href: "/sports", label: "Sports" },
  { href: "/my-list", label: "My List" },
] as const;

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
