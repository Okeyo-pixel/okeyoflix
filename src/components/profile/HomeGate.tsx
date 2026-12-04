"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { setActiveProfile, syncProfileCookie, useActiveProfile } from "@/lib/profile-store";
import type { ProfileId } from "@/lib/types";
import { ProfilePicker } from "./ProfilePicker";

/**
 * Shown on "/" when the server has no profile cookie. If localStorage remembers a profile,
 * mirror it into the cookie and re-render on the server; otherwise show the picker.
 */
export function HomeGate() {
  const router = useRouter();
  const profile = useActiveProfile();

  useEffect(() => {
    if (profile) {
      syncProfileCookie(profile);
      router.refresh();
    }
  }, [profile, router]);

  // Choosing a profile updates the store; the effect above then syncs the cookie and refreshes.
  if (profile === null) return <ProfilePicker />;
  return (
    <div className="space-y-8 pt-24">
      <RowSkeleton />
      <RowSkeleton />
    </div>
  );
}

/**
 * Rendered with a server-side profile home. localStorage is the source of truth: if it
 * names a different profile (changed in another tab) or none (storage cleared), follow it.
 */
export function ProfileSync({ serverProfile }: { serverProfile: ProfileId }) {
  const router = useRouter();
  const profile = useActiveProfile();
  useEffect(() => {
    if (profile === undefined || profile === serverProfile) return;
    if (profile === null) {
      // Cookie but no localStorage (e.g. storage cleared): adopt the cookie's profile.
      setActiveProfile(serverProfile);
      return;
    }
    syncProfileCookie(profile);
    router.refresh();
  }, [profile, serverProfile, router]);
  return null;
}
