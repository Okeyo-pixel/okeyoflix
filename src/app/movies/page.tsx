import type { Metadata } from "next";
import { Suspense } from "react";
import { SectionPage } from "@/components/browse/SectionPage";
import { RowSkeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = { title: "Movies" };

export default function Page({ searchParams }: PageProps<"/movies">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-8 pt-28">
          <RowSkeleton />
          <RowSkeleton />
        </div>
      }
    >
      <SectionPage pageId="movies" searchParams={searchParams} />
    </Suspense>
  );
}
