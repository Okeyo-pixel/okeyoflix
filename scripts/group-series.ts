import type { Episode, QualityLabel } from "../src/lib/types.ts";
import type { ArchiveCandidate } from "./ingest-archive.ts";
import { extractYear } from "./lib/util.ts";

export interface SeriesGroup {
  name: string;
  year: number | null;
  description: string;
  thumb: string | null;
  isDoc: boolean;
  popularity: number;
  collections: string[];
  episodes: Episode[];
}

const QRANK: Record<QualityLabel, number> = { Low: 0, SD: 1, HD: 2 };

interface Parsed {
  name: string;
  season: number;
  episode: number;
  /** Episode title without the series name (title-based parsing only). */
  episodeTitle?: string;
  /** True when season/episode were read from a marker; false when only the series was found. */
  numbered?: boolean;
}

/**
 * Pulls "<Series> + season/episode" out of an identifier such as
 *   Beverly_Hillbillies_Ep01_...   Dragnet_-_2x26_...   SteptoeAndSonS1xE1TheBird   Robin_Hood_06_A_Guest...
 * Anything without a clear episode marker is left as a standalone item.
 */
export function parseEpisode(identifier: string): Parsed | null {
  const id = identifier.replace(/\.[a-z0-9]{2,4}$/i, "");
  const patterns: { re: RegExp; se: (m: RegExpExecArray) => [number, number] }[] = [
    {
      re: /^(.*?)[_\-\s]*S(\d{1,2})[_\-\s]?x?E(\d{1,3})/i,
      se: (m) => [Number(m[2]), Number(m[3])],
    },
    { re: /^(.*?)[_\-\s]*(\d{1,2})x(\d{1,3})(?!\d)/i, se: (m) => [Number(m[2]), Number(m[3])] },
    { re: /^(.*?)[_\-\s]*Ep(?:isode)?[_\-\s]?(\d{1,3})(?!\d)/i, se: (m) => [1, Number(m[2])] },
    { re: /^([A-Za-z][A-Za-z_\-]*?)[_\-](\d{2})[_\-]/, se: (m) => [1, Number(m[2])] },
  ];
  for (const { re, se } of patterns) {
    const m = re.exec(id);
    if (!m) continue;
    const name = prettyName(m[1]);
    // DVD rip file names (VTS_01_1, video_01) say nothing about the series
    if (name.length < 3 || /^(vts|video|dvd|disc|disk)$/i.test(name)) continue;
    const [season, episode] = se(m);
    return { name, season, episode };
  }
  return null;
}

function prettyName(raw: string): string {
  return raw
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Series key: case, a leading "The" and punctuation ignored ("Lock Up", "Lock-up", "Lockup"). */
export function seriesKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/['’]s$/, "")
    .replace(/[^a-z0-9]/g, "");
}

/** Bracketed or leading parts that are not a series name (years, languages, rip notes). */
const NOT_A_SERIES = /^(\d+|ita|eng|dvd.*|sd|hd|\d+p|colou?ri[sz]ed|correct episode|.*\d{4}.*)$/i;

function cleanPart(raw: string): string {
  return raw
    .replace(/_+/g, " ")
    .replace(/["“”]+/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–:;,.]+|[\s\-–:;,.(]+$/g, "")
    .trim();
}

/**
 * Pulls the series out of a display title when the identifier has no episode marker:
 *   "Lock Up: The Drop"   "Dragnet; The Big Dance"   "The Governess (Schlitz Playhouse)"
 *   "Fireball XL5 - 1x02 - The Doomed Planet"   "The Lawless Years - Episode 03 - ..."
 * Season/episode come from a marker in the title when there is one.
 */
export function parseSeriesTitle(title: string): Parsed | null {
  const t = title
    .replace(/\s*\[[^\]]*\]\s*/g, " ")
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const markers: { re: RegExp; se: (m: RegExpExecArray) => [number, number] }[] = [
    {
      re: /^(.*?)\bS\s?(\d{1,2})\s?x?\s?E\s?(\d{1,3})\b(.*)$/i,
      se: (m) => [Number(m[2]), Number(m[3])],
    },
    { re: /^(.*?)\b(\d{1,2})x\s?(\d{1,3})\b(.*)$/i, se: (m) => [Number(m[2]), Number(m[3])] },
    { re: /^(.*?)\bEp(?:isode)?\.?\s?(\d{1,3})\b(.*)$/i, se: (m) => [1, Number(m[2])] },
  ];
  for (const { re, se } of markers) {
    const m = re.exec(t);
    if (!m) continue;
    const name = cleanPart(m[1]);
    if (name.length < 3 || /^\d/.test(name)) continue;
    const [season, episode] = se(m);
    return { name, season, episode, episodeTitle: cleanPart(m[m.length - 1]), numbered: true };
  }
  const split = (name: string, ep: string): Parsed | null => {
    const n = cleanPart(name);
    const e = cleanPart(ep);
    if (n.length < 3 || n.length > 45 || !e || /^\d/.test(n) || NOT_A_SERIES.test(n)) return null;
    return { name: n, season: 1, episode: 0, episodeTitle: e, numbered: false };
  };
  const paren = /^(.+?)\s*\(([^()]+)\)\s*$/.exec(t);
  if (paren && !NOT_A_SERIES.test(paren[2].trim())) {
    const r = split(paren[2], paren[1]);
    if (r) return r;
  }
  const colon = /^([^:;]+?)\s*[:;]\s*(.+)$/.exec(t);
  if (colon) return split(colon[1], colon[2]);
  const dash = /^(.+?)\s+[-–]\s+(.+)$/.exec(t);
  if (dash) return split(dash[1], dash[2]);
  return null;
}

/** Groups classic TV episodes into series. Groups need at least 2 distinct episodes. */
export function groupSeries(items: ArchiveCandidate[]): {
  series: SeriesGroup[];
  leftover: string[];
} {
  const byName = new Map<string, { parsed: Parsed; item: ArchiveCandidate }[]>();
  const leftover: string[] = [];
  for (const item of items) {
    // A title with its own marker ("Fireball XL5 - 1x02 - ...") beats the identifier
    // ("FireballXL51x02" would read as season 51); otherwise identifier first, then title.
    const fromTitle = parseSeriesTitle(item.title);
    const parsed = fromTitle?.numbered ? fromTitle : (parseEpisode(item.identifier) ?? fromTitle);
    if (!parsed) {
      leftover.push(item.identifier);
      continue;
    }
    const key = seriesKey(parsed.name);
    byName.set(key, [...(byName.get(key) ?? []), { parsed, item }]);
  }
  const series: SeriesGroup[] = [];
  for (const entries of byName.values()) {
    // one copy per (season, episode): best quality wins
    // Title-only entries have no numbers: order them by year, then episode title.
    const unnumbered = entries
      .filter((e) => e.parsed.episode === 0)
      .sort(
        (a, b) =>
          (a.item.year ?? 9999) - (b.item.year ?? 9999) ||
          (a.parsed.episodeTitle ?? "").localeCompare(b.parsed.episodeTitle ?? ""),
      );
    const maxNum = Math.max(0, ...entries.map((e) => e.parsed.episode));
    let next = maxNum;
    let lastTitle = "";
    for (const e of unnumbered) {
      const tk = seriesKey(e.parsed.episodeTitle ?? "");
      if (tk !== lastTitle) next++;
      lastTitle = tk;
      e.parsed = { ...e.parsed, episode: next };
    }
    const bySE = new Map<string, { parsed: Parsed; item: ArchiveCandidate }>();
    for (const e of entries) {
      const k = `${e.parsed.season}x${e.parsed.episode}`;
      const prev = bySE.get(k);
      if (!prev || QRANK[e.item.qualityLabel] > QRANK[prev.item.qualityLabel]) bySE.set(k, e);
    }
    if (bySE.size < 2) {
      entries.forEach((e) => leftover.push(e.item.identifier));
      continue;
    }
    const sorted = [...bySE.values()].sort(
      (a, b) => a.parsed.season - b.parsed.season || a.parsed.episode - b.parsed.episode,
    );
    const episodes: Episode[] = sorted.map(({ parsed, item }) => {
      const source = {
        type: "archive" as const,
        identifier: item.identifier,
        fileUrl: item.fileUrl,
        videoHeight: item.height,
        videoBitrate: item.bitrate,
        qualityLabel: item.qualityLabel,
        license: item.license,
      };
      return {
        id: `archive-${item.identifier}`,
        season: parsed.season,
        episode: parsed.episode,
        // "William Tell - 1x01" has no episode title of its own: "Episode 1", not the series name
        title:
          parsed.episodeTitle === undefined
            ? item.title
            : parsed.episodeTitle || `Episode ${parsed.episode}`,
        overview: item.description,
        airDate: null,
        runtimeMinutes: item.runtimeMinutes,
        sources: [source],
        primarySource: source,
      };
    });
    const first = sorted[0];
    const spellings = new Map<string, number>();
    for (const e of sorted) spellings.set(e.parsed.name, (spellings.get(e.parsed.name) ?? 0) + 1);
    series.push({
      name: [...spellings].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0][0],
      year: first.item.year ?? extractYear(first.item.title),
      description: first.item.description,
      thumb: first.item.thumb,
      isDoc: false,
      popularity: sorted.reduce((n, e) => n + e.item.downloads, 0) / 1e4,
      collections: ["classic_tv"],
      episodes,
    });
  }
  return { series, leftover };
}
