import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Player, type PlayableSource } from "@/components/player/Player";
import { getTitleBySlug } from "@/lib/catalog";
import type { Episode, PlaybackSource } from "@/lib/types";

/**
 * Player page (BUILD_PLAN Phase 6, scaffold). Plays ONLY in-site sources (YouTube official
 * embeds, Internet Archive, approved direct files). Catalog-only titles never play here: they
 * go back to their detail page (Where to watch in Kenya).
 */
export async function generateMetadata({ params }: PageProps<"/watch/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const t = await getTitleBySlug(slug);
  return { title: t ? t.title : "Not found", robots: { index: false } };
}

export default function WatchPage(props: PageProps<"/watch/[slug]">) {
  return (
    <Suspense fallback={<div className="fixed inset-0 z-[70] bg-black" />}>
      <WatchBody {...props} />
    </Suspense>
  );
}

const playable = (s: PlaybackSource): s is PlayableSource => s.type !== "external";

function byOrder(a: Episode, b: Episode): number {
  return a.season - b.season || a.episode - b.episode;
}

async function WatchBody({ params, searchParams }: PageProps<"/watch/[slug]">) {
  const { slug } = await params;
  const { e } = await searchParams;
  const t = await getTitleBySlug(slug);
  if (!t) notFound();

  // Series: the requested episode, else the first one.
  const episodes = [...t.episodes].sort(byOrder);
  const episode =
    episodes.find((x) => x.id === (typeof e === "string" ? e : undefined)) ?? episodes[0] ?? null;
  const sources = (episode ? episode.sources : t.sources).filter(playable);
  // Catalog-only (or no playable source): never a player. Show the title page instead.
  if (sources.length === 0) redirect(`/title/${slug}`);

  const next = episode ? episodes[episodes.indexOf(episode) + 1] : undefined;
  const epLabel = (x: Episode) => `S${x.season} E${x.episode} · ${x.title}`;
  return (
    <Player
      key={episode?.id ?? t.id}
      titleId={t.id}
      slug={t.slug}
      title={t.title}
      sources={sources}
      sensitive={t.isSensitive === true}
      episode={episode ? { id: episode.id, label: epLabel(episode) } : null}
      next={next ? { id: next.id, label: epLabel(next) } : null}
    />
  );
}
