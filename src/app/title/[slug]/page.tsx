import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TitleDetail } from "@/components/title/TitleDetail";
import { TitleDetailSkeleton } from "@/components/title/TitleDetailSkeleton";
import { readPrefs } from "@/lib/feed";
import { moreLikeThis } from "@/lib/suggest";
import { getTitleDetail, popularSlugs, sportsWhereToWatch } from "@/lib/title";

/**
 * Full title page (direct load / refresh of /title/[slug]). Client navigation from inside the
 * app opens the same content as a modal instead (app/@modal/(.)title/[slug]).
 *
 * Static generation: every profile's hero pool is prerendered at build; any other title is
 * served from the shared App Shell, rendered on first visit and then cached (ISR).
 */
export async function generateStaticParams() {
  return (await popularSlugs()).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/title/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const data = await getTitleDetail(slug);
  if (!data) return { title: "Not found" };
  const t = data.title;
  return {
    title: t.year ? `${t.title} (${t.year})` : t.title,
    description: t.overview.slice(0, 200) || undefined,
    // Share previews use the title's own artwork (TMDB / YouTube / archive image).
    openGraph: {
      title: t.title,
      description: t.overview.slice(0, 200) || undefined,
      images: t.backdropUrl ?? t.posterUrl ?? undefined,
    },
  };
}

export default function TitlePage({ params }: PageProps<"/title/[slug]">) {
  return (
    <Suspense fallback={<TitleDetailSkeleton variant="page" />}>
      <TitleBody params={params} />
    </Suspense>
  );
}

async function TitleBody({ params }: Pick<PageProps<"/title/[slug]">, "params">) {
  const { slug } = await params;
  const data = await getTitleDetail(slug);
  if (!data) notFound();
  // Per profile: its audience rules, "Not for me" titles and taste (cookies, per request).
  const prefs = await readPrefs();
  const similar = await moreLikeThis(data.similarIds, prefs.profile, prefs.hidden);
  return (
    <TitleDetail
      data={data}
      similar={similar}
      variant="page"
      sports={sportsWhereToWatch(data.title)}
    />
  );
}
