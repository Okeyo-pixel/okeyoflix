import type { Decade, LengthBucket, PlaybackSource, QualityLabel, TitleKind } from "./types";

/** "HD" >= 720p, "SD" 480–719p, "Low" < 480p. */
export function qualityFromHeight(height: number): QualityLabel {
  if (height >= 720) return "HD";
  if (height >= 480) return "SD";
  return "Low";
}

const QUALITY_RANK: Record<QualityLabel, number> = { Low: 0, SD: 1, HD: 2 };

export function bestQuality(labels: QualityLabel[]): QualityLabel | null {
  if (labels.length === 0) return null;
  return labels.reduce((a, b) => (QUALITY_RANK[b] > QUALITY_RANK[a] ? b : a));
}

export function decadeOf(year: number | null): Decade | null {
  if (year === null) return null;
  return `${Math.floor(year / 10) * 10}s`;
}

export function lengthBucketOf(
  kind: TitleKind,
  runtimeMinutes: number | null,
  seasons: number | null,
): LengthBucket | null {
  if (kind === "movie") {
    if (runtimeMinutes === null) return null;
    if (runtimeMinutes < 90) return "short";
    if (runtimeMinutes <= 120) return "standard";
    return "long";
  }
  if (seasons === null) return null;
  if (seasons <= 1) return "limited";
  if (seasons <= 3) return "few";
  return "long-running";
}

const SOURCE_PRIORITY: Record<PlaybackSource["type"], number> = {
  youtube: 0,
  archive: 1,
  direct: 1,
  external: 2,
};

/** Orders sources: YouTube (approved) first, then Archive; `external` only when nothing else. */
export function orderSources(sources: PlaybackSource[]): PlaybackSource[] {
  const playable = sources
    .filter((s) => s.type !== "external")
    .sort((a, b) => SOURCE_PRIORITY[a.type] - SOURCE_PRIORITY[b.type]);
  return playable.length > 0 ? playable : [{ type: "external" }];
}

/** Best quality across playable sources, or null for catalog-only titles. */
export function qualityOfSources(sources: PlaybackSource[]): QualityLabel | null {
  return bestQuality(sources.flatMap((s) => (s.type === "external" ? [] : [s.qualityLabel])));
}
