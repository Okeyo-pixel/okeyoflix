import { EntityPage, entityMetadata } from "@/components/search/EntityPage";

/** /service/[slug]: titles for one service (BUILD_PLAN Phase 7 smarter search). */
export default function Page({ params, searchParams }: PageProps<"/service/[slug]">) {
  return <EntityPage segment="service" params={params} searchParams={searchParams} />;
}

export function generateMetadata({ params }: PageProps<"/service/[slug]">) {
  return entityMetadata("service", params);
}
