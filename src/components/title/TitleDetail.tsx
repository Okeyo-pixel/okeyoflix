import Image from "next/image";
import { FeedbackButtons, HiddenNotice, WatchedToggle } from "@/components/cards/FeedbackButtons";
import { PosterCard } from "@/components/cards/PosterCard";
import { MetaBadge, QualityBadge } from "@/components/ui/Badge";
import { SITE_NAME } from "@/config/site";
import { type CardTitle, lengthLabel, toCard } from "@/lib/card";
import type { SportsLeagueInfo, TitleDetailData } from "@/lib/title";
import type {
  PlaybackSource,
  Title,
  UnplayableReason,
  WatchProvider,
  WatchProviderKind,
} from "@/lib/types";
import { DetailHeader } from "./DetailHeader";
import { EpisodeList } from "./EpisodeList";
import { PlayAction, WhereToWatchButton } from "./PlayAction";
import { TitleHeading } from "./TitleHeading";

const LANGUAGES = new Intl.DisplayNames(["en"], { type: "language" });
function languageName(code: string | null): string | null {
  if (!code) return null;
  try {
    return LANGUAGES.of(code) ?? code;
  } catch {
    return code;
  }
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
}

/**
 * Title detail (BUILD_PLAN Phase 5, docs/ui-spec.md §3 Title detail): the same content in the
 * modal (`variant="modal"`) and on the full page (direct load / refresh of /title/[slug]).
 *
 * Playable titles get a Play button and their source + licence; catalog-only titles NEVER get
 * Play: they get the Kenya Where-to-watch panel instead.
 */
export function TitleDetail({
  data,
  similar,
  variant,
  sports = [],
}: {
  data: TitleDetailData;
  /** "More like this" for the active profile (moreLikeThis in src/lib/suggest.ts). */
  similar: CardTitle[];
  variant: "modal" | "page";
  sports?: SportsLeagueInfo[];
}) {
  const { title: t, providers } = data;
  const card = toCard(t, providers);
  const playable = card.playable;
  const sensitive = t.isSensitive === true;
  const length = lengthLabel(card);
  const firstEpisode = [...t.episodes].sort(
    (a, b) => a.season - b.season || a.episode - b.episode,
  )[0];

  return (
    <article
      className={
        variant === "page"
          ? // Full page: the same panel as the modal, below the fixed nav.
            "mx-auto max-w-[1100px] overflow-hidden pt-14 md:mx-12 md:mt-24 md:rounded-lg md:pt-0 md:ring-1 md:ring-line min-[1196px]:mx-auto"
          : ""
      }
    >
      <DetailHeader
        id={t.id}
        title={t.title}
        backdropUrl={t.backdropUrl}
        posterUrl={t.posterUrl}
        trailerYouTubeId={t.trailerYouTubeId}
        sensitive={sensitive}
        priority
      />

      <div className="relative -mt-10 space-y-8 px-4 pb-10 md:-mt-16 md:px-10">
        {/* Title, meta and actions */}
        <div className="space-y-4">
          <TitleHeading
            level={variant === "page" ? 1 : 2}
            className="text-3xl leading-tight font-bold text-fg drop-shadow-lg md:text-5xl"
          >
            {t.title}
          </TitleHeading>
          <div className="flex flex-wrap items-center gap-2 text-sm text-fg">
            {playable && (
              <span className="rounded bg-accent px-1.5 py-0.5 text-[11px] leading-none font-bold text-on-accent uppercase">
                Free
              </span>
            )}
            {t.year && <MetaBadge>{t.year}</MetaBadge>}
            {length && <span>{length}</span>}
            {t.qualityLabel && playable && <QualityBadge quality={t.qualityLabel} />}
            {t.rating !== null && t.voteCount > 0 && (
              <span className="font-semibold text-accent">
                ★ {t.rating.toFixed(1)}
                <span className="font-normal text-muted"> ({t.voteCount.toLocaleString()})</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {playable ? (
              <PlayAction
                slug={t.slug}
                title={t.title}
                sensitive={sensitive}
                label={firstEpisode ? "Play S1 E1" : "Play"}
                episodeId={firstEpisode?.id}
              />
            ) : (
              <WhereToWatchButton />
            )}
            <div className="flex items-center gap-2 [&>button]:size-11 [&>button_svg]:size-5">
              <FeedbackButtons id={t.id} title={t.title} />
            </div>
            {!playable && <WatchedToggle id={t.id} />}
          </div>
          <HiddenNotice id={t.id} />
        </div>

        <div className="grid gap-6 md:grid-cols-[2fr_1fr] md:gap-8">
          <p className="text-base leading-relaxed text-fg">
            {t.overview || "No description available."}
          </p>
          <dl className="space-y-2 text-sm">
            {t.cast.length > 0 && (
              <Fact label="Cast">
                {t.cast
                  .slice(0, 4)
                  .map((c) => c.name)
                  .join(", ")}
              </Fact>
            )}
            {t.genres.length > 0 && <Fact label="Genres">{t.genres.join(", ")}</Fact>}
            {!playable && (
              <Fact label="In Kenya">
                {providers.length
                  ? [...new Set(providers.map((p) => p.name))].join(", ")
                  : "Not streaming in Kenya"}
              </Fact>
            )}
          </dl>
        </div>

        {!playable && <WhereToWatch title={t} providers={providers} level={variant} />}
        {sports.length > 0 && <SportsPanel leagues={sports} level={variant} />}

        {t.episodes.length > 0 && (
          <EpisodeList
            slug={t.slug}
            headingLevel={variant === "page" ? 2 : 3}
            episodes={t.episodes.map((e) => ({
              id: e.id,
              season: e.season,
              episode: e.episode,
              title: e.title,
              overview: e.overview,
              runtimeMinutes: e.runtimeMinutes,
              airDate: e.airDate,
            }))}
          />
        )}

        {t.cast.length > 0 && <Cast title={t} level={variant} />}

        {similar.length > 0 && (
          <section
            aria-label="More like this"
            className="space-y-3 [contain-intrinsic-size:auto_900px] [content-visibility:auto]"
          >
            <SectionHeading level={variant}>More like this</SectionHeading>
            <ul className="grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
              {similar.map((c) => (
                <li key={c.id}>
                  <PosterCard
                    card={c}
                    fluid
                    preview={variant === "page"}
                    replace={variant === "modal"}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}

        <About title={t} length={length} level={variant} />
      </div>
    </article>
  );
}

/** Section headings sit one level below the title: h2 on the page (title h1), h3 in the modal. */
type Level = "page" | "modal";
function SectionHeading({ level, children }: { level: Level; children: React.ReactNode }) {
  const Tag = level === "page" ? "h2" : "h3";
  return <Tag className="text-xl font-semibold text-fg">{children}</Tag>;
}
function SubHeading({
  level,
  className,
  children,
}: {
  level: Level;
  className: string;
  children: React.ReactNode;
}) {
  const Tag = level === "page" ? "h3" : "h4";
  return <Tag className={className}>{children}</Tag>;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="inline text-muted">{label}: </dt>
      <dd className="inline text-fg">{children}</dd>
    </div>
  );
}

// ------------------------------------------------------------------ Where to watch (Kenya)

const GROUPS: { label: string; kinds: WatchProviderKind[] }[] = [
  { label: "Subscription", kinds: ["flatrate"] },
  { label: "Free", kinds: ["free", "ads"] },
  { label: "Rent", kinds: ["rent"] },
  { label: "Buy", kinds: ["buy"] },
];

/** Why a title's free version can't play here (set by the playability check at export). */
const UNPLAYABLE_TEXT: Record<UnplayableReason, string> = {
  removed: "Its free version was removed by the uploader.",
  private: "Its free version was made private by the uploader.",
  "not-embeddable": "Its free version can only be watched on YouTube itself.",
  "age-restricted": "Its free version is age-restricted, so it can only be watched on YouTube.",
  "region-blocked": "Its free version isn't available in Kenya.",
  "http-404": "Its free video file is no longer available at the source.",
  "http-403": "The source no longer allows its free video file to be played.",
  "http-error": "Its free video file is currently unavailable at the source.",
  "not-video": "Its free video file is no longer available at the source.",
  network: "Its free video file couldn't be reached.",
  "rights-review": "Its free version is held back while its licence is checked.",
};

function WhereToWatch({
  title,
  providers,
  level,
}: {
  title: Title;
  providers: WatchProvider[];
  level: Level;
}) {
  const groups = GROUPS.map((g) => ({
    ...g,
    items: providers
      .filter((p) => g.kinds.includes(p.kind))
      .filter((p, i, all) => all.findIndex((q) => q.name === p.name) === i),
  })).filter((g) => g.items.length > 0);

  return (
    <section
      data-where-to-watch
      aria-label="Where to watch in Kenya"
      className="scroll-mt-24 space-y-4 rounded-lg border border-line bg-elevated p-4 md:p-5"
    >
      <div className="space-y-1">
        <SectionHeading level={level}>Where to watch in Kenya</SectionHeading>
        <p className="text-sm text-muted">
          This title doesn&rsquo;t play on {SITE_NAME}: it&rsquo;s available from the services
          below.
        </p>
        {title.unplayableReason && (
          <p className="text-sm text-muted">{UNPLAYABLE_TEXT[title.unplayableReason]}</p>
        )}
      </div>
      {groups.length === 0 ? (
        <p className="text-sm text-fg">
          Not streaming in Kenya right now. We&rsquo;ll show it here when a Kenyan service adds it.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {groups.map((g) => (
            <div key={g.label} className="space-y-2">
              <SubHeading
                level={level}
                className="text-xs font-semibold tracking-wider text-muted uppercase"
              >
                {g.label}
              </SubHeading>
              <ul className="space-y-2">
                {g.items.map((p) => (
                  <li key={p.name}>
                    <a
                      href={p.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-3 rounded-md p-1.5 text-fg hover:bg-hover"
                    >
                      {p.logoUrl ? (
                        <Image
                          src={p.logoUrl}
                          alt=""
                          width={40}
                          height={40}
                          className="shrink-0 rounded-md"
                        />
                      ) : (
                        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-hover text-xs font-bold">
                          {p.name.slice(0, 2)}
                        </span>
                      )}
                      <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-muted">
        Streaming data for Kenya by{" "}
        <a
          href="https://www.justwatch.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-fg"
        >
          JustWatch
        </a>{" "}
        via TMDB
        {title.tmdbId ? (
          <>
            {" "}
            ·{" "}
            <a
              href={`https://www.themoviedb.org/${title.kind === "series" ? "tv" : "movie"}/${title.tmdbId}/watch?locale=KE`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-fg"
            >
              all options on TMDB
            </a>
          </>
        ) : null}
        .
      </p>
    </section>
  );
}

// ------------------------------------------------------------------ sports

function SportsPanel({ leagues, level }: { leagues: SportsLeagueInfo[]; level: Level }) {
  return (
    <section
      aria-label="Watch live in Kenya"
      className="space-y-3 rounded-lg border border-line bg-elevated p-4 md:p-5"
    >
      <SectionHeading level={level}>Watch live in Kenya</SectionHeading>
      <p className="text-sm text-fg">
        Highlights play free here, but <strong>most live matches are not free</strong>. They are
        shown by these official broadcasters:
      </p>
      {leagues.map((l) => (
        <div key={l.league} className="space-y-1">
          <SubHeading level={level} className="font-semibold text-fg">
            {l.league}
          </SubHeading>
          <ul className="space-y-0.5 text-sm text-muted">
            {l.broadcasters.map((b) => (
              <li key={b.name}>
                <span className="text-fg">{b.name}</span> · {b.platform}
                {b.freeToAir ? " · free-to-air" : ""}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

// ------------------------------------------------------------------ cast

function Cast({ title, level }: { title: Title; level: Level }) {
  return (
    <section aria-label="Cast" className="space-y-3">
      <SectionHeading level={level}>Cast</SectionHeading>
      <ul className="flex snap-x gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]">
        {title.cast.map((c) => (
          <li key={`${c.name}-${c.character ?? ""}`} className="w-24 shrink-0 snap-start md:w-28">
            <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-elevated">
              {c.photoUrl ? (
                <Image src={c.photoUrl} alt="" fill sizes="112px" className="object-cover" />
              ) : (
                <span className="absolute inset-0 grid place-items-center text-2xl font-bold text-muted">
                  {c.name.slice(0, 1)}
                </span>
              )}
            </div>
            <p className="mt-1.5 line-clamp-2 text-sm leading-tight font-semibold text-fg">
              {c.name}
            </p>
            {c.character && (
              <p className="line-clamp-2 text-xs leading-tight text-muted">{c.character}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ about

const SOURCE_NAMES: Record<Exclude<PlaybackSource["type"], "external">, string> = {
  youtube: "the official YouTube channel",
  archive: "the Internet Archive",
  direct: "a public-domain / openly licensed source",
};

function sourceLine(s: PlaybackSource): React.ReactNode {
  if (s.type === "external") return null;
  if (s.type === "youtube") {
    return (
      <>
        Plays free here from {SOURCE_NAMES.youtube} (
        <a
          href={`https://www.youtube.com/channel/${s.channelId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-fg"
        >
          channel
        </a>
        ).
      </>
    );
  }
  const page =
    s.type === "archive" ? `https://archive.org/details/${s.identifier}` : s.attributionUrl;
  const from =
    s.type === "archive"
      ? SOURCE_NAMES.archive
      : { wikimedia: "Wikimedia Commons", nasa: "NASA", blender: "the Blender Foundation" }[
          s.provider
        ];
  const licence = /^https?:\/\//.test(s.license) ? (
    <a
      href={s.license}
      target="_blank"
      rel="noopener noreferrer"
      className="underline hover:text-fg"
    >
      licence
    </a>
  ) : (
    s.license
  );
  return (
    <>
      Plays free here from{" "}
      <a href={page} target="_blank" rel="noopener noreferrer" className="underline hover:text-fg">
        {from}
      </a>{" "}
      · {licence}.
    </>
  );
}

function About({ title: t, length, level }: { title: Title; length: string | null; level: Level }) {
  const playable = t.primarySource.type !== "external";
  const rows: [string, React.ReactNode][] = [];
  rows.push([
    "Type",
    `${t.isDocumentary ? "Documentary " : ""}${t.kind === "series" ? "series" : "film"}`,
  ]);
  if (t.genres.length) rows.push(["Genres", t.genres.join(", ")]);
  const released = formatDate(t.releaseDate) ?? t.year;
  if (released) rows.push([t.kind === "series" ? "First aired" : "Released", released]);
  if (length) rows.push(["Length", length]);
  const lang = languageName(t.originalLanguage);
  if (lang) rows.push(["Original language", lang]);
  if (t.rating !== null && t.voteCount > 0) {
    rows.push([
      "Rating",
      `${t.rating.toFixed(1)} / 10 from ${t.voteCount.toLocaleString()} TMDB votes`,
    ]);
  }
  if (t.cast.length) rows.push(["Cast", t.cast.map((c) => c.name).join(", ")]);
  if (playable) rows.push(["Source", sourceLine(t.primarySource)]);
  if (t.tmdbId) {
    rows.push([
      "More",
      <a
        key="tmdb"
        href={`https://www.themoviedb.org/${t.kind === "series" ? "tv" : "movie"}/${t.tmdbId}`}
        target="_blank"
        rel="noopener noreferrer"
        className="underline hover:text-fg"
      >
        View on TMDB
      </a>,
    ]);
  }

  return (
    <section
      aria-label="About"
      className="space-y-3 border-t border-line pt-6 [contain-intrinsic-size:auto_360px] [content-visibility:auto]"
    >
      <SectionHeading level={level}>
        About <span className="font-bold">{t.title}</span>
      </SectionHeading>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="text-fg [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
