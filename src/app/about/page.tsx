import type { Metadata } from "next";
import Link from "next/link";
import { SITE_NAME } from "@/config/site";

export const metadata: Metadata = {
  title: "About & sources",
  description: `What ${SITE_NAME} is, where its videos come from, and the data it credits.`,
};

const SOURCES: { name: string; what: string; licence: string; href: string }[] = [
  {
    name: "Official YouTube channels",
    what: "Documentaries, full episodes, highlights and live news from broadcasters, rights holders, leagues and promotions, each approved by hand.",
    licence: "Played with YouTube's own embedded player, as the channel published it.",
    href: "https://www.youtube.com/t/terms",
  },
  {
    name: "Internet Archive",
    what: "Public-domain films, classic TV and government films from trusted collections.",
    licence: "Public domain or an open licence stated on each item.",
    href: "https://archive.org/about/terms.php",
  },
  {
    name: "Wikimedia Commons",
    what: "Public-domain and openly licensed long-form video.",
    licence: "Licence shown on each file's Commons page.",
    href: "https://commons.wikimedia.org/wiki/Commons:Licensing",
  },
  {
    name: "NASA",
    what: "Mission films and science programmes.",
    licence: "NASA media is generally not copyrighted (NASA media usage guidelines).",
    href: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
  },
  {
    name: "Blender open movies",
    what: "Open animated films by the Blender Studio.",
    licence: "Creative Commons Attribution.",
    href: "https://studio.blender.org/films/",
  },
];

/** About (BUILD_PLAN Phase 9): what the site is, content sources and licensing, attributions. */
export default function AboutPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-10 px-4 pt-24 pb-10 text-fg md:pt-28">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold md:text-4xl">About {SITE_NAME}</h1>
        <p className="text-lg text-muted">
          A personal, non-commercial streaming hub. It plays free, legal content right here and
          keeps track of everything else, with links to where each title streams in Kenya.
        </p>
      </header>

      <section aria-labelledby="free" className="space-y-3">
        <h2 id="free" className="text-xl font-semibold">
          What plays here
        </h2>
        <p className="text-muted">
          Only titles marked{" "}
          <span className="rounded bg-accent px-1 text-sm font-bold text-on-accent">FREE</span> play
          on this site, and only from these sources:
        </p>
        <ul className="space-y-4">
          {SOURCES.map((s) => (
            <li key={s.name} className="rounded-lg border border-line bg-elevated p-4">
              <h3 className="font-semibold">{s.name}</h3>
              <p className="mt-1 text-sm text-muted">{s.what}</p>
              <p className="mt-1 text-sm text-muted">
                {s.licence}{" "}
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-fg underline hover:text-accent"
                >
                  Terms
                </a>
              </p>
            </li>
          ))}
        </ul>
        <p className="text-muted">
          Live TV comes from broadcasters&rsquo; own official streams. Nothing here comes from
          torrents, unofficial streaming sites, re-uploads or IPTV lists.
        </p>
      </section>

      <section aria-labelledby="catalog" className="space-y-3">
        <h2 id="catalog" className="text-xl font-semibold">
          Everything else
        </h2>
        <p className="text-muted">
          Films and series that aren&rsquo;t free are listed for tracking only: details, trailers
          from official channels, and a &ldquo;Where to watch in Kenya&rdquo; panel linking to the
          services that carry them. They never play on this site.
        </p>
      </section>

      <section aria-labelledby="credits" className="space-y-3">
        <h2 id="credits" className="text-xl font-semibold">
          Data and credits
        </h2>
        <p className="text-muted">
          This product uses the TMDB API but is not endorsed or certified by TMDB. Titles, artwork,
          cast and recommendations come from{" "}
          <a
            href="https://www.themoviedb.org"
            target="_blank"
            rel="noopener noreferrer"
            className="text-fg underline hover:text-accent"
          >
            The Movie Database (TMDB)
          </a>
          .
        </p>
        <p className="text-muted">
          Streaming availability (&ldquo;Where to watch&rdquo;) is provided by{" "}
          <a
            href="https://www.justwatch.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-fg underline hover:text-accent"
          >
            JustWatch
          </a>{" "}
          via TMDB. Video thumbnails belong to their channels and archives.
        </p>
      </section>

      <section aria-labelledby="privacy" className="space-y-3">
        <h2 id="privacy" className="text-xl font-semibold">
          Your data
        </h2>
        <p className="text-muted">
          There are no accounts. Profiles, My List, ratings and watch progress stay in this browser
          (you can export them from{" "}
          <Link href="/my-list" className="text-fg underline hover:text-accent">
            My List
          </Link>
          ). Embedded players (YouTube, Internet Archive, Wikimedia) follow their own privacy
          policies.
        </p>
      </section>

      <section aria-labelledby="contact" className="space-y-3">
        <h2 id="contact" className="text-xl font-semibold">
          Contact
        </h2>
        <p className="text-muted">
          A rights holder who wants something removed, or anyone who spots a problem, can get in
          touch through{" "}
          <a
            href="https://mauriceokeyo.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-fg underline hover:text-accent"
          >
            mauriceokeyo.com
          </a>
          . Removal requests are handled promptly.
        </p>
      </section>
    </article>
  );
}
