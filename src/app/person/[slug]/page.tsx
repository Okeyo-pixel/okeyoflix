import { EntityPage, entityMetadata } from "@/components/search/EntityPage";

/** /person/[slug]: titles for one person (BUILD_PLAN Phase 7 smarter search). */
export default function Page({ params, searchParams }: PageProps<"/person/[slug]">) {
  return <EntityPage segment="person" params={params} searchParams={searchParams} />;
}

export function generateMetadata({ params }: PageProps<"/person/[slug]">) {
  return entityMetadata("person", params);
}
