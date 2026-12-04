/** Shimmer placeholders shown while rows and images load. */

export function PosterSkeleton({ wide = false }: { wide?: boolean }) {
  return (
    <div
      aria-hidden
      className={`skeleton motion-safe:animate-shimmer shrink-0 rounded-md ${
        wide ? "aspect-video w-[min(70vw,300px)]" : "aspect-[2/3] w-[clamp(110px,28vw,190px)]"
      }`}
    />
  );
}

export function RowSkeleton({ count = 8, wide = false }: { count?: number; wide?: boolean }) {
  return (
    <section aria-busy="true" aria-label="Loading" className="px-4 md:px-12">
      <div className="skeleton motion-safe:animate-shimmer mb-3 h-5 w-44 rounded" />
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: count }, (_, i) => (
          <PosterSkeleton key={i} wide={wide} />
        ))}
      </div>
    </section>
  );
}
