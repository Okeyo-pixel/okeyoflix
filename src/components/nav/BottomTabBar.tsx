"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HomeIcon, ListIcon, SearchIcon, TvIcon } from "@/components/icons";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { isActive } from "@/config/nav";
import { PROFILE_META } from "@/config/profile-meta";
import { useActiveProfile } from "@/lib/profile-store";

/** Mobile bottom tab bar (docs/ui-spec.md §3): Home, Search, Live TV, My List, Profile. */
export function BottomTabBar() {
  const pathname = usePathname();
  const profile = useActiveProfile();
  if (!profile || pathname === "/profiles") return null;

  const tabs = [
    { href: "/", label: "Home", icon: <HomeIcon size={22} /> },
    { href: "/search", label: "Search", icon: <SearchIcon size={22} /> },
    { href: "/live", label: "Live TV", icon: <TvIcon size={22} /> },
    { href: "/my-list", label: "My List", icon: <ListIcon size={22} /> },
    {
      href: "/profiles",
      label: "Profile",
      icon: (
        <ProfileAvatar profile={PROFILE_META[profile]} size="sm" className="size-6! text-sm!" />
      ),
    },
  ];

  return (
    <nav
      aria-label="Tabs"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="grid grid-cols-5">
        {tabs.map((t) => {
          const active = isActive(pathname, t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[10px] ${
                  active ? "text-accent" : "text-muted"
                }`}
              >
                {t.icon}
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
