"use client";

import { useEffect } from "react";
import { ButtonLink } from "@/components/ui/Button";

/**
 * Error boundary for every route below the root layout (BUILD_PLAN Phase 9): keeps the
 * top bar, offers a retry and a way home. The digest helps match the server log.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.warn("[route error]", error.digest ?? error.message);
  }, [error]);
  return (
    <div className="flex min-h-[70svh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-3xl font-bold text-fg md:text-4xl">Something went wrong</h1>
      <p className="max-w-md text-muted">
        This page couldn&rsquo;t load. It&rsquo;s usually temporary: try again, or head home.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="h-11 rounded-md bg-accent px-5 font-semibold text-on-accent hover:bg-accent-hover"
        >
          Try again
        </button>
        <ButtonLink href="/" variant="secondary">
          Back to Home
        </ButtonLink>
      </div>
      {error.digest && <p className="text-xs text-muted">Error reference {error.digest}</p>}
    </div>
  );
}
