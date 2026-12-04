"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { syncPrefCookies } from "@/lib/prefs-store";
import { useActiveProfile } from "@/lib/profile-store";

/**
 * Keeps the prefs cookies (Free only, recent heroes) in step with the active profile's
 * localStorage, and re-renders server content if the Free-only setting the server used
 * was stale (e.g. changed in another tab).
 */
export function PrefsSync() {
  const router = useRouter();
  const profile = useActiveProfile();
  useEffect(() => {
    if (profile && syncPrefCookies(profile)) router.refresh();
  }, [profile, router]);
  return null;
}
