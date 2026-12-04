import Link from "next/link";
import { SITE_NAME } from "@/config/site";

/** Wordmark: uppercase, letter-spaced, accent colour (docs/ui-spec.md §2). */
export function Logo({ className = "", href = "/" }: { className?: string; href?: string }) {
  return (
    <Link
      href={href}
      aria-label={`${SITE_NAME} home`}
      className={`font-extrabold tracking-[0.18em] text-accent uppercase select-none ${className}`}
    >
      {SITE_NAME}
    </Link>
  );
}
