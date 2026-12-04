import Link from "next/link";
import { SITE_NAME } from "@/config/site";

/** Attribution + content note. Required on every page (CLAUDE.md legal rules). */
export function Footer() {
  return (
    <footer className="mt-16 px-4 pt-8 pb-24 text-xs text-muted md:px-12 md:pb-10">
      <div className="max-w-4xl space-y-3">
        <p>
          <span className="font-semibold text-fg">About the content.</span> Titles marked{" "}
          <span className="rounded bg-accent px-1 font-bold text-on-accent">FREE</span> play here
          from legal sources: official YouTube uploads, the Internet Archive (public-domain and
          openly licensed items), NASA and Wikimedia Commons. Everything else is listed so you can
          track it, with links to the service that streams it in Kenya.
        </p>
        <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
        <p>
          Streaming availability (&ldquo;Where to watch&rdquo;) data is provided by{" "}
          <a
            href="https://www.justwatch.com"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-fg"
          >
            JustWatch
          </a>{" "}
          via TMDB.
        </p>
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          <span>
            {SITE_NAME} is a personal, non-commercial project. It is not affiliated with any
            streaming service.
          </span>
          <Link href="/about" className="underline hover:text-fg">
            About &amp; sources
          </Link>
        </p>
      </div>
    </footer>
  );
}
