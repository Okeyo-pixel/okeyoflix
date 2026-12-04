"use client";

import { PROFILE_META } from "@/config/profile-meta";
import { useActiveProfile } from "@/lib/profile-store";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { ProfilePicker } from "./ProfilePicker";

/**
 * "/": the profile picker until a profile is chosen, then that profile's home.
 * Rows and the hero arrive in Phase 4; until then the home shows the profile's greeting.
 */
export function HomeGate() {
  const profile = useActiveProfile();
  if (profile === undefined) {
    // Before hydration we don't know the stored profile: show neutral skeletons, not the picker.
    return (
      <div className="space-y-8 pt-24">
        <RowSkeleton />
        <RowSkeleton />
      </div>
    );
  }
  if (profile === null) return <ProfilePicker />;
  const me = PROFILE_META[profile];
  return (
    <div className="px-4 pt-24 md:px-12 md:pt-32">
      <h1 className="text-3xl font-bold text-fg md:text-5xl">Hi, {me.displayName}</h1>
      <p className="mt-3 max-w-xl text-muted">
        Your home rows and featured title arrive in the next build phase. Use the menus to look
        around, or switch profile from the avatar.
      </p>
    </div>
  );
}
