import type { ProfileMeta } from "@/config/profile-meta";

/** Square avatar tile: tinted background with the profile's emoji. */
export function ProfileAvatar({
  profile,
  size = "md",
  className = "",
}: {
  profile: ProfileMeta;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dims = {
    sm: "size-8 rounded text-lg",
    md: "size-12 rounded-md text-2xl",
    lg: "size-[min(28vw,10rem)] rounded-lg text-[min(14vw,4.5rem)]",
  }[size];
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center ${dims} ${className}`}
      style={{
        background: `linear-gradient(145deg, ${profile.accent}55, ${profile.accent}1a 70%), #22232E`,
      }}
    >
      {profile.avatar}
    </span>
  );
}
