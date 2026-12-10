import { Row } from "@/components/rows/Row";
import { liveChannels } from "@/lib/live";
import { LiveCard } from "./LiveCard";

/** Live TV row on a home page (BUILD_PLAN Phase 6b): channels live now, Kenya first. */
export async function LiveRow({ label = "Live TV" }: { label?: string }) {
  const channels = await liveChannels();
  // Hidden while empty (BUILD_PLAN Phase 4).
  if (channels.length === 0) return null;
  return (
    <Row title={label} seeAllHref="/live">
      {channels.map((ch) => (
        <LiveCard key={ch.id} channel={ch} />
      ))}
    </Row>
  );
}
