import type { Metadata } from "next";
import { Suspense } from "react";
import { SectionPage } from "@/components/browse/SectionPage";
import { RowSkeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = { title: "Series" };

export default function Page({ searchParams }: PageProps<"/series">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-8 pt-28">
          <RowSkeleton />
          <RowSkeleton />
        </div>
      }
    >
      <SectionPage pageId="series" searchParams={searchParams} />
    </Suspense>
  );
}
