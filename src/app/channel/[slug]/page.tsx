import { EntityPage, entityMetadata } from "@/components/search/EntityPage";

/** /channel/[slug]: titles for one channel (BUILD_PLAN Phase 7 smarter search). */
export default function Page({ params, searchParams }: PageProps<"/channel/[slug]">) {
  return <EntityPage segment="channel" params={params} searchParams={searchParams} />;
}

export function generateMetadata({ params }: PageProps<"/channel/[slug]">) {
  return entityMetadata("channel", params);
}
