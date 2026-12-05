import { EntityPage, entityMetadata } from "@/components/search/EntityPage";

/** /company/[slug]: titles for one company (BUILD_PLAN Phase 7 smarter search). */
export default function Page({ params, searchParams }: PageProps<"/company/[slug]">) {
  return <EntityPage segment="company" params={params} searchParams={searchParams} />;
}

export function generateMetadata({ params }: PageProps<"/company/[slug]">) {
  return entityMetadata("company", params);
}
