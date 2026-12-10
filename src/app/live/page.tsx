import type { Metadata } from "next";
import { Suspense } from "react";
import { LiveCard } from "@/components/live/LiveCard";
import { LivePlayer } from "@/components/live/LivePlayer";
import { Row } from "@/components/rows/Row";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { liveChannels, liveRows } from "@/lib/live";

export const metadata: Metadata = { title: "Live TV" };

/**
 * Live TV (BUILD_PLAN Phase 6b): free-to-air channels from the broadcasters' own YouTube live
 * streams, in regional rows (Kenya first) with a "Now watching" player on top.
 */
export default function LivePage({ searchParams }: PageProps<"/live">) {
  return (
    <div className="space-y-6 px-0 pt-20 pb-8 md:pt-24">
      <header className="space-y-1 px-4 md:px-12">
        <h1 className="text-2xl font-bold text-fg md:text-3xl">Live TV</h1>
        <p className="text-sm text-muted">
          Free news and public channels, streamed by the broadcasters themselves. Channels that are
          offline or not available in Kenya are hidden.
        </p>
      </header>
      <Suspense
        fallback={
          <div className="space-y-8">
            <div className="mx-auto aspect-video w-[min(calc(100%-2rem),calc(62svh*16/9))] rounded-lg bg-elevated" />
            <RowSkeleton />
          </div>
        }
      >
        <LiveBody searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function LiveBody({ searchParams }: Pick<PageProps<"/live">, "searchParams">) {
  const { c } = await searchParams;
  const all = await liveChannels();
  const rows = await liveRows();
  if (all.length === 0) {
    return (
      <p className="px-4 text-muted md:px-12">No channels are live right now. Check back later.</p>
    );
  }
  const current = all.find((x) => x.id === c) ?? rows[0].channels[0];
  return (
    <>
      <div className="px-4 md:px-12">
        <LivePlayer channel={current} autoStart={current.id === c} />
      </div>
      <div className="space-y-6 md:space-y-8">
        {rows.map((r, i) => (
          <Row key={r.id} title={r.label}>
            {r.channels.map((ch, j) => (
              <LiveCard
                key={ch.id}
                channel={ch}
                active={ch.id === current.id}
                // First row's logos are above the fold: load them eagerly (LCP on wide screens).
                priority={i === 0 && j < 6}
              />
            ))}
          </Row>
        ))}
      </div>
    </>
  );
}
