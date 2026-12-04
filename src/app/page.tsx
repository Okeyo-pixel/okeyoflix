import { cookies } from "next/headers";
import { Suspense } from "react";
import { Hero } from "@/components/hero/Hero";
import { HomeGate, ProfileSync } from "@/components/profile/HomeGate";
import { RowList } from "@/components/rows/RowList";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { isProfileId, PROFILE_COOKIE } from "@/config/profile-meta";
import { loadProviders, pickHero, renderableRows } from "@/lib/home";
import type { ProfileId } from "@/lib/types";

export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const value = (await cookies()).get(PROFILE_COOKIE)?.value;
  // No profile cookie: the client gate syncs it from localStorage or shows the picker.
  if (!isProfileId(value)) return <HomeGate />;
  return (
    <>
      <ProfileSync serverProfile={value} />
      <ProfileHome profile={value} />
    </>
  );
}

function ProfileHome({ profile }: { profile: ProfileId }) {
  const rows = renderableRows(profile);
  const hero = pickHero(profile, rows, loadProviders());
  const trending = rows.find((r) => r.id === "trending");
  return (
    <div className="pb-8">
      {hero ? <Hero title={hero} /> : <div className="h-24" />}
      <div className={hero ? "-mt-16 md:-mt-[9vw]" : ""}>
        <RowList
          scope={profile}
          rows={rows}
          top10={
            trending
              ? { label: "Top 10 This Week", fromRowId: trending.id, position: 2 }
              : undefined
          }
        />
      </div>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-8">
      <div className="skeleton motion-safe:animate-shimmer h-[72svh] min-h-[420px] md:h-[56.25vw] md:max-h-[88svh]" />
      <RowSkeleton />
      <RowSkeleton />
    </div>
  );
}
