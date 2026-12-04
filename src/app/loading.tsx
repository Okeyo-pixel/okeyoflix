import { RowSkeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <div className="space-y-8 pt-24">
      <div className="skeleton motion-safe:animate-shimmer mx-4 h-[40svh] rounded-md md:mx-12" />
      <RowSkeleton />
      <RowSkeleton />
    </div>
  );
}
