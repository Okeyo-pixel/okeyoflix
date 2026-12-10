import favouritesFile from "../../data/channels.json" with { type: "json" };
import type { RowRule, Sport } from "../lib/types.ts";

/** Favourite sports channels (data/channels.json): each gets its own "More from <league>" row. */
const FAVOURITE_LEAGUES = new Set(
  (favouritesFile.channels as { section: string; name: string; league?: string }[])
    .filter((c) => c.section === "sports")
    .map((c) => c.league ?? c.name),
);

/**
 * /sports (BUILD_PLAN Phase 6c): one page per sport with a switcher. Rows are resolved at
 * export (scope `sports:<sport>`). Leagues match `league` in data/youtube-sources.json.
 */
export interface SportSpec {
  id: Sport;
  label: string;
  leagues: string[];
}

export const SPORTS: SportSpec[] = [
  {
    id: "football",
    label: "Football",
    leagues: [
      "Premier League",
      "LaLiga",
      "Bundesliga",
      "Serie A",
      "Ligue 1",
      "UEFA",
      "FIFA",
      "CAF",
      "FKF / Harambee Stars",
      "MLS",
      "Concacaf",
      "CONMEBOL",
      "ESPN FC",
      ...FAVOURITE_LEAGUES,
    ],
  },
  { id: "basketball", label: "Basketball", leagues: ["NBA", "EuroLeague", "FIBA", "BAL"] },
  {
    id: "combat",
    label: "Combat",
    leagues: ["UFC", "PFL", "ONE", "Matchroom", "Top Rank", "Bellator", "DAZN Boxing", "BKFC"],
  },
  {
    id: "rugby",
    label: "Rugby",
    leagues: [
      "World Rugby / HSBC SVNS",
      "Six Nations",
      "Premiership Rugby",
      "URC",
      "Super Rugby Pacific",
      "Springboks",
      "All Blacks",
    ],
  },
];

export interface SportRowSpec {
  id: string;
  label: string;
  rule: Omit<RowRule, "limit">;
}

/** Latest Highlights, Full Matches & Replays, one row per league/promotion, Documentaries. */
export function sportRows(s: SportSpec): SportRowSpec[] {
  const base: Pick<RowRule, "sports" | "playable"> = { sports: [s.id], playable: true };
  return [
    {
      id: "latest-highlights",
      label: "Latest Highlights",
      rule: { ...base, videoKinds: ["highlights"], sort: "newest" },
    },
    {
      id: "full-matches",
      label: s.id === "combat" ? "Full Fights & Replays" : "Full Matches & Replays",
      rule: { ...base, videoKinds: ["full-match"], sort: "newest" },
    },
    ...s.leagues.map((l) => ({
      id: `league-${l.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      label: FAVOURITE_LEAGUES.has(l) ? `More from ${l}` : l,
      rule: { ...base, leagues: [l], sort: "newest" as const },
    })),
    {
      id: "documentaries",
      label: "Documentaries",
      rule: { ...base, videoKinds: ["documentary"], sort: "popularity" },
    },
  ];
}
