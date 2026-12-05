import { Suspense } from "react";
import { Hero } from "@/components/hero/Hero";
import { LiveRow } from "@/components/live/LiveRow";
import { HomeGate, ProfileSync } from "@/components/profile/HomeGate";
import { EndlessRows } from "@/components/rows/EndlessRows";
import { PersonalRows } from "@/components/rows/PersonalRows";
import { RowList } from "@/components/rows/RowList";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { buildFeed, dealHero, readPrefs, type Prefs } from "@/lib/feed";
import { getRows } from "@/lib/catalog";
import { renderableRows } from "@/lib/home";

export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const prefs = await readPrefs();
  // No profile cookie: the client gate syncs it from localStorage or shows the picker.
  if (!prefs.profile) return <HomeGate />;
  return (
    <>
      <ProfileSync serverProfile={prefs.profile} />
      <ProfileHome prefs={prefs} />
    </>
  );
}

/** Feed position of the Live TV row on homes that have one. */
const LIVE_ROW_AT = 3;

/** Fresh on every load (NEXT_STEPS 5.3): random hero, re-sampled rows, lightly shuffled order. */
async function ProfileHome({ prefs }: { prefs: Prefs }) {
  const profile = prefs.profile!;
  const rows = await renderableRows(profile);
  // Shuffle deck (BUILD_PLAN Phase 4): the next hero of this profile's deck, no repeats
  // until the whole deck has been shown.
  const { hero, deck } = await dealHero(profile, {
    freeOnly: prefs.freeOnly,
    hidden: prefs.hidden,
    pinned: prefs.pinnedHero,
    decks: prefs.decks,
  });
  const trending = rows.find((r) => r.id === "trending");
  const liveRow = (await getRows(profile)).find((r) => r.type === "live");
  const feed = await buildFeed(profile, rows, {
    freeOnly: prefs.freeOnly,
    hidden: prefs.hidden,
    // Top 10 (Explore only: recommender homes have no trending row) stays in trending order.
    top10: trending
      ? { label: "Top 10 This Week", fromRowId: trending.id, position: 2 }
      : undefined,
  });
  return (
    <div className="pb-8">
      {/* Keyed by title: a different hero fully remounts (no stale backdrop or trailer). */}
      {hero ? (
        <Hero key={hero.id} title={hero} scope={profile} deck={deck} />
      ) : (
        <div className="h-24" />
      )}
      <div className={hero ? "-mt-16 md:-mt-[9vw]" : ""}>
        {/* Continue Watching, Top Picks, Because You Watched: from this browser's history. */}
        <div className="relative z-10 space-y-6 md:space-y-8 [&:not(:empty)]:mb-6 md:[&:not(:empty)]:mb-8">
          <PersonalRows />
        </div>
        <RowList
          scope={profile}
          feed={feed}
          // Live TV (Explore's home): after the first few rows, when channels are live.
          extra={
            liveRow
              ? { at: LIVE_ROW_AT, node: <LiveRow key="live-tv" label={liveRow.label} /> }
              : undefined
          }
        />
        {/* Endless feed (NEXT_STEPS §8.1): more rows as you scroll, no repeats on the page. */}
        <div className="mt-6 md:mt-8">
          <EndlessRows scope={profile} shown={feed.flatMap((r) => r.ids)} />
        </div>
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
