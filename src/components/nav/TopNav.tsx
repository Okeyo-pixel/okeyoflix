"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon, CloseIcon, SearchIcon } from "@/components/icons";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { Logo } from "@/components/ui/Logo";
import { isActive, NAV_LINKS } from "@/config/nav";
import { PROFILE_META, PROFILE_ORDER } from "@/config/profile-meta";
import {
  setAlwaysSensitive,
  setFreeOnly,
  syncPrefCookies,
  useAlwaysSensitive,
  useFreeOnly,
} from "@/lib/prefs-store";
import { setActiveProfile, useActiveProfile } from "@/lib/profile-store";

const SOLID_AFTER_PX = 80;

/** Transparent over the hero, solid --bg after ~80px of scroll (docs/ui-spec.md §3). */
export function TopNav() {
  const pathname = usePathname();
  const profile = useActiveProfile();
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > SOLID_AFTER_PX);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!profile || pathname === "/profiles") return null;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-500 ${
        solid ? "bg-bg" : "bg-gradient-to-b from-black/70 to-transparent"
      }`}
    >
      <nav
        aria-label="Main"
        className="flex h-14 items-center gap-4 px-4 md:h-[68px] md:gap-8 md:px-12"
      >
        <Logo className="shrink-0 text-lg md:text-2xl" />
        {/* Desktop links */}
        <ul className="hidden items-center gap-5 text-sm lg:flex">
          {NAV_LINKS.map((l) => {
            const active = isActive(pathname, l.href);
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={`transition-colors ${active ? "font-semibold text-accent" : "text-muted hover:text-fg"}`}
                >
                  {l.label}
                </Link>
              </li>
            );
          })}
        </ul>
        {/* Mobile/tablet: section chips (Home, Live TV, My List live in the bottom tab bar) */}
        <ul className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto text-xs sm:gap-2 md:text-sm lg:hidden">
          {NAV_LINKS.filter((l) =>
            ["/free", "/series", "/movies", "/documentaries", "/sports"].includes(l.href),
          ).map((l) => {
            const active = isActive(pathname, l.href);
            return (
              // Phones reach Free from the bottom tab bar.
              <li
                key={l.href}
                className={`shrink-0 ${l.href === "/free" ? "hidden md:block" : ""}`}
              >
                <Link
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={`block rounded-full border px-2.5 py-1 sm:px-3 ${
                    active ? "border-accent text-accent" : "border-line text-fg"
                  }`}
                >
                  {/* "Docs" on phones so all chips fit beside the logo at 375px. */}
                  {l.href === "/documentaries" ? (
                    <>
                      <span className="sm:hidden">Docs</span>
                      <span className="hidden sm:inline">{l.label}</span>
                    </>
                  ) : (
                    l.label
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="ml-auto flex items-center gap-4">
          <SearchBox />
          <ProfileMenu />
        </div>
      </nav>
    </header>
  );
}

/** Search icon that expands into an input; Enter goes to /search (Phase 7 adds live results). */
function SearchBox() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  if (!open) {
    return (
      <button
        type="button"
        aria-label="Search"
        onClick={() => setOpen(true)}
        className="hidden text-fg hover:text-accent md:block"
      >
        <SearchIcon size={22} />
      </button>
    );
  }
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
      }}
      className="hidden h-9 items-center gap-2 border border-fg bg-bg/90 px-2 md:flex"
    >
      <SearchIcon size={18} />
      <input
        ref={input}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        onBlur={() => !q && setOpen(false)}
        placeholder="Titles, people, genres"
        aria-label="Search titles"
        className="w-40 bg-transparent text-sm text-fg outline-none placeholder:text-muted lg:w-56"
      />
      {q && (
        <button type="button" aria-label="Clear search" onClick={() => setQ("")}>
          <CloseIcon size={16} />
        </button>
      )}
    </form>
  );
}

/** Avatar with dropdown: switch profile, manage profiles. */
function ProfileMenu() {
  const profile = useActiveProfile();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const freeOnly = useFreeOnly(profile);
  const alwaysSensitive = useAlwaysSensitive(profile);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!profile) return null;
  const me = PROFILE_META[profile];
  const others = PROFILE_ORDER.filter((id) => id !== profile);

  return (
    <div ref={root} className="relative" onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Profile menu (${me.displayName})`}
        onClick={() => setOpen((o) => !o)}
        onMouseEnter={() => window.matchMedia("(hover: hover)").matches && setOpen(true)}
        className="flex items-center gap-1.5"
      >
        <ProfileAvatar profile={me} size="sm" />
        <ChevronDownIcon
          size={16}
          className={`hidden transition-transform md:block ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="absolute top-full right-0 pt-3">
          <ul
            role="menu"
            aria-label="Profiles"
            className="w-64 rounded-md border border-line bg-elevated py-2 text-sm shadow-2xl shadow-black/60"
          >
            {others.map((id) => (
              <li key={id} role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActiveProfile(id);
                    syncPrefCookies(id); // the new profile's Free-only setting
                    setOpen(false);
                    router.push("/");
                  }}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left text-fg hover:bg-hover"
                >
                  <ProfileAvatar profile={PROFILE_META[id]} size="sm" />
                  {PROFILE_META[id].displayName}
                </button>
              </li>
            ))}
            <li role="none" className="my-2 border-t border-line" />
            <li role="none">
              {/* NEXT_STEPS 5.2: every page and row shows only titles that play here. */}
              <MenuSwitch
                on={freeOnly}
                label="Free only"
                hint="Show only titles that play here"
                onToggle={() => {
                  setFreeOnly(profile, !freeOnly);
                  router.refresh();
                }}
              />
            </li>
            <li role="none">
              {/* NEXT_STEPS 6.2: sensitive titles are blurred until tapped, unless this is on. */}
              <MenuSwitch
                on={alwaysSensitive}
                label="Always show sensitive content"
                hint="Don't blur explicit titles"
                onToggle={() => setAlwaysSensitive(profile, !alwaysSensitive)}
              />
            </li>
            <li role="none">
              <Link
                role="menuitem"
                href="/profiles"
                onClick={() => setOpen(false)}
                className="block px-3 py-2 text-fg hover:bg-hover"
              >
                Manage profiles
              </Link>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
/** On/off row in the profile menu. */
function MenuSwitch({
  on,
  label,
  hint,
  onToggle,
}: {
  on: boolean;
  label: string;
  hint: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={on}
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-fg hover:bg-hover"
    >
      <span>
        {label}
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <span
        aria-hidden
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          on ? "bg-accent" : "bg-hover ring-1 ring-line"
        }`}
      >
        <span
          className={`absolute top-0.5 size-4 rounded-full transition-all ${
            on ? "left-[18px] bg-on-accent" : "left-0.5 bg-muted"
          }`}
        />
      </span>
    </button>
  );
}
