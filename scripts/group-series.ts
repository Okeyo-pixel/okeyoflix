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
    if (name.length < 3) continue;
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

/** Groups classic TV episodes into series. Groups need at least 2 distinct episodes. */
export function groupSeries(items: ArchiveCandidate[]): {
  series: SeriesGroup[];
  leftover: string[];
} {
  const byName = new Map<string, { parsed: Parsed; item: ArchiveCandidate }[]>();
  const leftover: string[] = [];
  for (const item of items) {
    const parsed = parseEpisode(item.identifier);
    if (!parsed) {
      leftover.push(item.identifier);
      continue;
    }
    const key = parsed.name.toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), { parsed, item }]);
  }
  const series: SeriesGroup[] = [];
  for (const entries of byName.values()) {
    // one copy per (season, episode): best quality wins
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
        title: item.title,
        overview: item.description,
        airDate: null,
        runtimeMinutes: item.runtimeMinutes,
        sources: [source],
        primarySource: source,
      };
    });
    const first = sorted[0];
    series.push({
      name: first.parsed.name,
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
