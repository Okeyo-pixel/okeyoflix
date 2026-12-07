import type { Metadata } from "next";
import { Suspense } from "react";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { safeNext } from "@/lib/gate";

export const metadata: Metadata = { title: "Enter passcode" };

const ERRORS: Record<string, string> = {
  wrong: "That passcode isn't right. Try again.",
  setup: "The site's passcode hasn't been set up yet.",
};

/** Access gate (BUILD_PLAN Phase 10): the only page reachable without the passcode. */
export default function UnlockPage({ searchParams }: PageProps<"/unlock">) {
  return (
    <div className="flex min-h-[80svh] flex-col items-center justify-center px-6 text-center">
      <Logo className="mb-10 text-2xl" />
      <h1 className="text-3xl font-bold text-fg md:text-5xl">Welcome back</h1>
      <p className="mt-4 max-w-sm text-muted md:text-lg">
        This is a private site. Enter the passcode to continue.
      </p>
      <Suspense fallback={<UnlockForm next="/" />}>
        <UnlockFormFromParams searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function UnlockFormFromParams({
  searchParams,
}: {
  searchParams: PageProps<"/unlock">["searchParams"];
}) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return <UnlockForm next={safeNext(one(sp.next))} error={ERRORS[one(sp.error) ?? ""]} />;
}

function UnlockForm({ next, error }: { next: string; error?: string }) {
  return (
    <form method="post" action="/api/unlock" className="mt-8 flex w-full max-w-xs flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <label htmlFor="passcode" className="sr-only">
        Passcode
      </label>
      <input
        id="passcode"
        name="passcode"
        type="password"
        required
        autoFocus
        autoComplete="current-password"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "unlock-error" : undefined}
        placeholder="Passcode"
        className="rounded-md border border-white/20 bg-white/5 px-4 py-3 text-fg placeholder:text-muted focus:border-accent focus:outline-none"
      />
      {error && (
        <p id="unlock-error" role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
      <Button type="submit" size="lg">
        Unlock
      </Button>
    </form>
  );
}
