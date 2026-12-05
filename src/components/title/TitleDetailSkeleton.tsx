/** Loading state for the title page and modal (same shape, so nothing jumps). */
export function TitleDetailSkeleton({ variant }: { variant: "modal" | "page" }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading title"
      className={variant === "page" ? "mx-auto max-w-[1100px] md:px-12 md:pt-24" : ""}
    >
      <div className="skeleton motion-safe:animate-shimmer aspect-video max-h-[70svh] w-full md:rounded-t-lg" />
      <div className="space-y-4 px-4 py-6 md:px-10">
        <div className="skeleton motion-safe:animate-shimmer h-9 w-2/3 rounded" />
        <div className="skeleton motion-safe:animate-shimmer h-4 w-1/3 rounded" />
        <div className="skeleton motion-safe:animate-shimmer h-12 w-40 rounded-md" />
        <div className="skeleton motion-safe:animate-shimmer h-20 w-full rounded" />
      </div>
    </div>
  );
}
