import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TitleDetail } from "@/components/title/TitleDetail";
import { TitleDetailSkeleton } from "@/components/title/TitleDetailSkeleton";
import { TitleModal } from "@/components/title/TitleModal";
import { getTitleDetail, popularSlugs, sportsWhereToWatch } from "@/lib/title";

/**
 * Title detail as a modal over the current page (docs/ui-spec.md §3 Title detail): opened by
 * client navigation to /title/[slug] from anywhere in the app. A refresh shows the full page.
 */
export async function generateStaticParams() {
  return popularSlugs().map((slug) => ({ slug }));
}

export default function TitleModalPage({ params }: PageProps<"/title/[slug]">) {
  return (
    <TitleModal>
      <Suspense fallback={<TitleDetailSkeleton variant="modal" />}>
        <ModalBody params={params} />
      </Suspense>
    </TitleModal>
  );
}

async function ModalBody({ params }: Pick<PageProps<"/title/[slug]">, "params">) {
  const { slug } = await params;
  const data = await getTitleDetail(slug);
  if (!data) notFound();
  return <TitleDetail data={data} variant="modal" sports={sportsWhereToWatch(data.title)} />;
}
