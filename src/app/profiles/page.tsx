import type { Metadata } from "next";
import { ProfilePicker } from "@/components/profile/ProfilePicker";

export const metadata: Metadata = { title: "Who's watching?" };

/** Switch / manage profiles. Profiles are fixed in src/config/profile-meta.ts. */
export default function ProfilesPage() {
  return <ProfilePicker redirectTo="/" />;
}
