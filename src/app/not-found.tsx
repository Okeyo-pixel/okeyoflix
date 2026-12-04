import Link from "next/link";
import { ButtonLink } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";

export default function NotFound() {
  return (
    <div className="flex min-h-[80svh] flex-col items-center justify-center px-6 text-center">
      <Logo className="mb-10 text-2xl" />
      <h1 className="text-4xl font-bold text-fg md:text-6xl">Lost your way?</h1>
      <p className="mt-4 max-w-md text-muted md:text-lg">
        Sorry, we can&apos;t find that page. You&apos;ll find lots to explore on the home page.
      </p>
      <ButtonLink href="/" size="lg" className="mt-8">
        Back to Home
      </ButtonLink>
      <p className="mt-10 text-xs text-muted">
        Error code <span className="font-semibold text-fg">404</span>
        {" · "}
        <Link href="/profiles" className="underline hover:text-fg">
          Switch profile
        </Link>
      </p>
    </div>
  );
}
