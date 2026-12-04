// Verifies Live TV and sports channel candidates (NEXT_STEPS §9.4 Part A) with the YouTube
// Data API and writes the evidence to data/channel-audit.json. Changes no source lists.
//   npm run verify-channels
// Quota: channels.list 1 unit per call; search.list (live check, or channel lookup when no
// handle resolves) 100 units; playlistItems / videos.list 1 unit per 50 items.
import fs from "node:fs";
import { counters, fetchJson } from "./lib/util.ts";

const KEY = process.env.YOUTUBE_API_KEY;
if (!KEY) throw new Error("YOUTUBE_API_KEY is not set (.env.local)");
const API = "https://www.googleapis.com/youtube/v3";

type Group = { kind: "live"; region: string } | { kind: "sport"; sport: string };
interface Candidate {
  name: string;
  /** Known channel id (from earlier lists) or handles to try, best first. */
  id?: string;
  handles?: string[];
  /** Search query if nothing resolves. */
  q?: string;
  group: Group;
}

const live = (region: string, name: string, x: Omit<Candidate, "name" | "group">): Candidate => ({
  name,
  group: { kind: "live", region },
  ...x,
});
const sport = (s: string, name: string, x: Omit<Candidate, "name" | "group">): Candidate => ({
  name,
  group: { kind: "sport", sport: s },
  ...x,
});

const CANDIDATES: Candidate[] = [
  // ---- Live TV (§9.1)
  live("kenya", "Citizen TV Kenya", { id: "UChBQgieUidXV1CmDxSdRm3g" }),
  live("kenya", "NTV Kenya", { id: "UCqBJ47FjJcl61fmSbcadAVg" }),
  live("kenya", "KTN News Kenya", { id: "UCKVsdeoHExltrWMuK0hOWmg" }),
  live("kenya", "K24 TV", { id: "UCt3SE-Mvs3WwP7UW-PiFdqQ" }),
  live("kenya", "KBC Channel 1", { id: "UCypNjM5hP1qcUqQZe57jNfg" }),
  live("kenya", "TV47 Kenya", { id: "UC_zA9UIWE1fB-jfFk_DBSYw" }),
  live("kenya", "Inooro TV", { id: "UCZlNMLTVNxzwB0axilK-rDw" }),
  live("africa", "Africanews", { id: "UC1_E8NeF5QHY2dtdLRBCCLA" }),
  live("africa", "SABC News", { id: "UC8yH-uI81UUtEMDsowQyx1g" }),
  live("africa", "eNCA", { handles: ["eNCA", "encanews"], q: "eNCA news South Africa" }),
  live("africa", "Channels Television", { id: "UCEXGDNclvmg6RW0vipJYsTQ" }),
  live("africa", "Arise News", { id: "UCyEJX-kSj0kOOCS7Qlq2G7g" }),
  live("africa", "TVC News", {
    handles: ["TVCNewsNigeria", "tvcnewsng", "TVCNews"],
    q: "TVC News Nigeria",
  }),
  live("africa", "CGTN Africa", { id: "UCMeYPU1YfXjxsUa6QXWsfjg" }),
  live("africa", "NTV Uganda", { id: "UCwga1dPCqBddbtq5KYRii2g" }),
  live("europe", "DW News", { id: "UCknLrEdhRCp1aegoMqRaCZg" }),
  live("europe", "FRANCE 24 English", { id: "UCQfwfsi5VrQ8yKZ-UWmAEFg" }),
  live("europe", "Euronews", { id: "UCSrZ3UV4jOidv8ppoVuvW9Q" }),
  live("europe", "Sky News", { id: "UCoMdktPbSTixAyNGwb-UYkQ" }),
  live("europe", "TRT World", { id: "UC7fWeaHhqgM4Ry-RMpM2YYw" }),
  live("europe", "GB News", { handles: ["GBNewsOnline", "GBNews"], q: "GB News" }),
  live("china", "CGTN", { id: "UCgrNz-aDmcr2uuto8_DL2jg" }),
  live("china", "CGTN America", { handles: ["CGTNAmerica"], q: "CGTN America" }),
  live("usa", "ABC News", { handles: ["ABCNews"] }),
  live("usa", "NBC News", { handles: ["NBCNews"] }),
  live("usa", "CBS News", { handles: ["CBSNews"] }),
  live("usa", "Bloomberg Television", { id: "UCIALMKvObZNtJ6AmdCLP7Lg" }),
  live("usa", "LiveNOW from FOX", { handles: ["LiveNOWFOX", "livenowfox"], q: "LiveNOW from FOX" }),
  live("usa", "NASA", { id: "UCLA_DiR1FfKNvjuUpBHmylQ" }),
  live("new-york", "PIX11 News", { handles: ["PIX11News", "pix11"], q: "PIX11 News" }),
  live("new-york", "ABC7 New York", { handles: ["abc7ny", "ABC7NY"], q: "ABC7 New York" }),
  live("new-york", "NBC New York", { handles: ["NBCNewYork", "nbcnewyork"], q: "NBC New York" }),
  live("new-york", "CBS New York", {
    handles: ["CBSNewYork", "cbsnewyork"],
    q: "CBS News New York",
  }),
  live("world", "Al Jazeera English", { id: "UCNye-wNBqNL5ZzHSJj3l8Bg" }),
  live("world", "WION", { id: "UC_gUM8rL-Lrg6O3adPW9K1g" }),
  live("world", "NDTV", { handles: ["NDTV", "ndtv"], q: "NDTV 24x7" }),
  live("world", "NHK WORLD-JAPAN", { id: "UCSPEjw8F2nQDtmUKPFNF7_A" }),
  live("world", "Arirang TV", {
    handles: ["arirangtv", "ArirangTV", "arirangnews"],
    q: "Arirang TV",
  }),
  live("world", "Reuters", { handles: ["Reuters", "reuters"] }),
  live("world", "CNA", { id: "UC83jt4dlz1Gjl58fzQrrKZg" }),
  live("world", "ABC News Australia", { id: "UCVgO39Bk5sMo66-6o6Spn6Q" }),
  live("world", "European Space Agency", { id: "UCIBaDdAbGlFDeS33shmlD0A" }),

  // ---- Sports (§9.2): football, basketball, combat, rugby only
  sport("football", "Premier League", { handles: ["premierleague"] }),
  sport("football", "LALIGA", { handles: ["LaLiga"] }),
  sport("football", "Bundesliga", { handles: ["bundesliga"] }),
  sport("football", "Serie A", { handles: ["SerieA"] }),
  sport("football", "Ligue 1", { handles: ["ligue1"] }),
  sport("football", "FIFA", { handles: ["FIFA"] }),
  sport("football", "UEFA", { handles: ["UEFA"] }),
  sport("football", "CAF", {
    handles: ["CAFTV", "cafonline", "CAF_Online"],
    q: "CAF TV Confederation of African Football",
  }),
  sport("football", "Football Kenya Federation", {
    handles: ["FKFOfficial", "footballkenyafederation", "FKF_Official"],
    q: "Football Kenya Federation official",
  }),
  sport("football", "Major League Soccer", { handles: ["mls"] }),
  sport("football", "Concacaf", { handles: ["CONCACAF"] }),
  sport("football", "CONMEBOL", { handles: ["CONMEBOL"] }),
  sport("football", "ESPN FC", { handles: ["ESPNFC"] }),
  sport("football", "beIN SPORTS", { handles: ["beINSPORTS"] }),
  sport("basketball", "NBA", { handles: ["NBA"] }),
  sport("basketball", "EuroLeague", { handles: ["euroleague"] }),
  sport("basketball", "FIBA", { handles: ["FIBA"] }),
  sport("basketball", "Basketball Africa League", {
    handles: ["theBAL", "BAL", "basketballafricaleague"],
    q: "Basketball Africa League BAL official",
  }),
  sport("combat", "UFC", { handles: ["UFC"] }),
  sport("combat", "PFL MMA", { handles: ["PFLMMA"] }),
  sport("combat", "ONE Championship", { handles: ["onechampionship"] }),
  sport("combat", "Matchroom Boxing", { handles: ["matchroomboxing"] }),
  sport("combat", "Top Rank Boxing", { handles: ["toprank"] }),
  sport("combat", "Bellator MMA", { handles: ["BellatorMMA", "bellator"] }),
  sport("combat", "DAZN Boxing", { handles: ["DAZNBoxing", "daznboxing"], q: "DAZN Boxing" }),
  sport("combat", "Bare Knuckle Fighting Championship", { handles: ["BKFC"] }),
  sport("rugby", "World Rugby", { handles: ["worldrugby"] }),
  sport("rugby", "Six Nations Rugby", {
    handles: ["SixNationsRugby", "sixnations"],
    q: "Six Nations Rugby official",
  }),
  sport("rugby", "Premiership Rugby", {
    handles: ["PremiershipRugby", "premiershiprugby"],
    q: "Gallagher Premiership Rugby",
  }),
  sport("rugby", "United Rugby Championship", {
    handles: ["URCOfficial", "UnitedRugbyChampionship", "urc"],
    q: "United Rugby Championship URC",
  }),
  sport("rugby", "Super Rugby", {
    handles: ["superrugby", "SuperRugbyPacific"],
    q: "Super Rugby Pacific official",
  }),
  sport("rugby", "Springboks", {
    handles: ["Springboks", "springbokrugby", "SARugby"],
    q: "Springboks SA Rugby official",
  }),
  sport("rugby", "All Blacks", { handles: ["AllBlacks", "allblacks"], q: "All Blacks official" }),
  sport("rugby", "Kenya Rugby Union", {
    handles: ["KenyaRugbyUnion", "kenyarugby", "KRUOfficial"],
    q: "Kenya Rugby Union Shujaa official",
  }),
];

interface ChannelInfo {
  id: string;
  title: string;
  handle: string | null;
  country: string | null;
  subscribers: number | null;
  videos: number | null;
  uploads: string | null;
}

async function yt<T>(path: string, params: Record<string, string>, units: number): Promise<T> {
  counters.youtubeUnits += units;
  const u = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set("key", KEY as string);
  return fetchJson<T>(u, { retries: 2 });
}

type ChannelsRes = {
  items?: {
    id: string;
    snippet: { title: string; customUrl?: string; country?: string };
    statistics: { subscriberCount?: string; videoCount?: string; hiddenSubscriberCount?: boolean };
    contentDetails: { relatedPlaylists: { uploads: string } };
  }[];
};
const toInfo = (c: NonNullable<ChannelsRes["items"]>[number]): ChannelInfo => ({
  id: c.id,
  title: c.snippet.title,
  handle: c.snippet.customUrl ?? null,
  country: c.snippet.country ?? null,
  subscribers: c.statistics.hiddenSubscriberCount
    ? null
    : Number(c.statistics.subscriberCount ?? 0),
  videos: Number(c.statistics.videoCount ?? 0),
  uploads: c.contentDetails.relatedPlaylists.uploads ?? null,
});
const PARTS = "snippet,statistics,contentDetails";

async function resolve(
  c: Candidate,
): Promise<{ info: ChannelInfo | null; via: string; options?: ChannelInfo[] }> {
  if (c.id) {
    const r = await yt<ChannelsRes>("channels", { part: PARTS, id: c.id }, 1);
    return { info: r.items?.[0] ? toInfo(r.items[0]) : null, via: "id" };
  }
  for (const h of c.handles ?? []) {
    const r = await yt<ChannelsRes>("channels", { part: PARTS, forHandle: `@${h}` }, 1);
    if (r.items?.[0]) return { info: toInfo(r.items[0]), via: `@${h}` };
  }
  if (!c.q) return { info: null, via: "none" };
  const s = await yt<{ items?: { id: { channelId: string } }[] }>(
    "search",
    { part: "snippet", type: "channel", q: c.q, maxResults: "3" },
    100,
  );
  const ids = (s.items ?? []).map((i) => i.id.channelId);
  if (ids.length === 0) return { info: null, via: "search (no results)" };
  const r = await yt<ChannelsRes>("channels", { part: PARTS, id: ids.join(",") }, 1);
  const options = (r.items ?? [])
    .map(toInfo)
    .sort((a, b) => (b.subscribers ?? 0) - (a.subscribers ?? 0));
  return { info: options[0] ?? null, via: "search", options };
}

type VideosRes = {
  items?: {
    id: string;
    snippet: { title: string; liveBroadcastContent: string; publishedAt: string };
    contentDetails: {
      duration: string;
      regionRestriction?: { allowed?: string[]; blocked?: string[] };
    };
    status: { embeddable: boolean; privacyStatus: string };
  }[];
};
const blockedInKE = (rr?: { allowed?: string[]; blocked?: string[] }): boolean =>
  !!rr &&
  ((rr.allowed !== undefined && !rr.allowed.includes("KE")) || !!rr.blocked?.includes("KE"));
const seconds = (iso: string): number => {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso);
  return m ? +(m[1] ?? 0) * 86400 + +(m[2] ?? 0) * 3600 + +(m[3] ?? 0) * 60 + +(m[4] ?? 0) : 0;
};

async function liveCheck(channelId: string) {
  const s = await yt<{ items?: { id: { videoId: string } }[] }>(
    "search",
    { part: "id", channelId, eventType: "live", type: "video", maxResults: "5" },
    100,
  );
  const ids = (s.items ?? []).map((i) => i.id.videoId);
  if (ids.length === 0) return { isOnline: false, streams: [] };
  const v = await yt<VideosRes>(
    "videos",
    { part: "snippet,contentDetails,status", id: ids.join(",") },
    1,
  );
  const streams = (v.items ?? []).map((x) => ({
    videoId: x.id,
    title: x.snippet.title,
    embeddable: x.status.embeddable,
    blockedInKE: blockedInKE(x.contentDetails.regionRestriction),
  }));
  return { isOnline: streams.length > 0, streams };
}

async function sportCheck(uploads: string) {
  const p = await yt<{ items?: { contentDetails: { videoId: string } }[] }>(
    "playlistItems",
    { part: "contentDetails", playlistId: uploads, maxResults: "50" },
    1,
  );
  const ids = (p.items ?? []).map((i) => i.contentDetails.videoId);
  if (ids.length === 0)
    return { recent: 0, usable: 0, blockedKE: 0, notEmbeddable: 0, short: 0, newest: null };
  const v = await yt<VideosRes>(
    "videos",
    { part: "snippet,contentDetails,status", id: ids.join(",") },
    1,
  );
  const items = v.items ?? [];
  const blocked = items.filter((x) => blockedInKE(x.contentDetails.regionRestriction)).length;
  const noEmbed = items.filter((x) => !x.status.embeddable).length;
  const short = items.filter((x) => seconds(x.contentDetails.duration) < 120).length;
  const usable = items.filter(
    (x) =>
      !blockedInKE(x.contentDetails.regionRestriction) &&
      x.status.embeddable &&
      seconds(x.contentDetails.duration) >= 120,
  ).length;
  const newest =
    items
      .map((x) => x.snippet.publishedAt)
      .sort()
      .reverse()[0] ?? null;
  return {
    recent: items.length,
    usable,
    blockedKE: blocked,
    notEmbeddable: noEmbed,
    short,
    newest,
  };
}

const results = [];
for (const c of CANDIDATES) {
  try {
    const r = await resolve(c);
    const base = { name: c.name, group: c.group, via: r.via, channel: r.info, options: r.options };
    if (!r.info) {
      results.push({ ...base, error: "not found" });
    } else if (c.group.kind === "live") {
      results.push({ ...base, live: await liveCheck(r.info.id) });
    } else {
      results.push({ ...base, sport: r.info.uploads ? await sportCheck(r.info.uploads) : null });
    }
  } catch (err) {
    results.push({ name: c.name, group: c.group, error: String(err).slice(0, 200) });
  }
  process.stdout.write(".");
}
fs.writeFileSync(
  "data/channel-audit.json",
  JSON.stringify(
    { checkedAt: new Date().toISOString(), units: counters.youtubeUnits, results },
    null,
    2,
  ),
);
console.log(`\nchecked ${results.length} candidates, ~${counters.youtubeUnits} YouTube units`);
