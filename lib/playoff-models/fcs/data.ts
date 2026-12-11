// Server-side data for the FCS Selection Playoff page: one season's games (the browser runs the engine so the controls
// are live), FBS membership, team display info, the selected week's stored model outputs (Resume Model score,
// Best-Team results-only rank, schedule strength rank), stadium locations and comparison ranks. Cached indefinitely
// under the rankings tag like every other page (the cron route invalidates it after ingest).

import { cacheLife, cacheTag } from "next/cache";
import { getBase, getSeasonGames, type CoefficientTeam } from "../../coefficient/data";
import type { CGame } from "../../coefficient/engine";
import { createAdminDb } from "../../ingest/db";
import { RANKINGS_TAG, getWeekData } from "../../rankings/data";
import { rankTeams } from "../../rankings/rank";
import { getCommitteeRanks, type ComparisonRanks } from "../npi/data";
import { regularWeeks } from "../npi/run";
import { loadResumeScores, loadResumeWeeks } from "../pairwise/load";
import { championOverrides } from "../shared/select";
import locationsJson from "./locations.json";

export interface FcsPageData {
  season: number;
  week: number;
  /** Regular-season weeks with completed games and stored résumé scores, ascending. */
  weeks: number[];
  lastRegularWeek: number;
  /** Seasons offered, newest first. */
  seasons: number[];
  games: CGame[];
  fbs: [number, string | null][];
  teams: Record<number, CoefficientTeam>;
  /** Resume Model score per FBS team at `week`. */
  resume: Record<number, number>;
  /** Best-Team Model results-only (no prior) rank per FBS team at `week`. */
  bestNoPriorRank: Record<number, number>;
  /** Schedule strength rank (1 = hardest) per FBS team, where stored. */
  sosRank: Record<number, number>;
  /** Home stadium [lat, lon] per FBS team id. */
  locations: Record<number, [number, number]>;
  ranks: Record<number, ComparisonRanks>;
  hasCommittee: boolean;
  compositeBlend: number;
  overrides: Record<string, number>;
}

const COMPOSITE_BLEND = 50;
const LOCATIONS = locationsJson as Record<string, number[]>;

export async function getFcsSeasons(): Promise<number[]> {
  const { seasons } = await getBase();
  return [...seasons].reverse();
}

export async function getFcsWeeks(season: number): Promise<number[]> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const stored = new Set(await loadResumeWeeks(createAdminDb(), season));
  return regularWeeks(await getSeasonGames(season)).filter((w) => stored.has(w));
}

/** `week` null = the latest offered week. Null if the season or week has no data. */
export async function getFcsPageData(season: number, week: number | null): Promise<FcsPageData | null> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const base = await getBase();
  if (!base.seasons.includes(season)) return null;
  const games = await getSeasonGames(season);
  const regular = regularWeeks(games);
  const weeks = await getFcsWeeks(season);
  if (weeks.length === 0) return null;
  const w = week ?? weeks[weeks.length - 1];
  if (!weeks.includes(w)) return null;

  const fbs = base.fbs[season];
  const fbsIds = new Set(fbs.map(([id]) => id));
  const db = createAdminDb();
  const teams: Record<number, CoefficientTeam> = {};
  for (const [id] of fbs) if (base.teams[id]) teams[id] = base.teams[id];
  const teamIdByCfbd = new Map(Object.entries(base.teams).filter(([, t]) => t.cfbdId !== null).map(([id, t]) => [t.cfbdId!, Number(id)]));
  const [resume, weekData, committee] = await Promise.all([loadResumeScores(db, season, w, fbsIds), getWeekData(season, w), getCommitteeRanks(season, w)]);

  const bestNoPriorRank: Record<number, number> = {};
  const sosRank: Record<number, number> = {};
  for (const t of weekData.teams) {
    if (!fbsIds.has(t.id) || !t.details) continue;
    bestNoPriorRank[t.id] = t.details.best.resultsOnlyRank;
    if (t.details.sos) sosRank[t.id] = t.details.sos.rank;
  }
  const locations: Record<number, [number, number]> = {};
  for (const [id] of fbs) {
    const cfbd = teams[id]?.cfbdId;
    const loc = cfbd != null ? LOCATIONS[String(cfbd)] : undefined;
    if (loc) locations[id] = [loc[0], loc[1]];
  }
  const ours = new Map(rankTeams(weekData.teams, COMPOSITE_BLEND).map((t) => [t.id, t]));
  const ranks: Record<number, ComparisonRanks> = {};
  for (const [id] of fbs) {
    const t = ours.get(id);
    ranks[id] = { resume: t?.resumeRank ?? null, composite: t?.rank ?? null, committee: committee.get(id) ?? null };
  }
  return {
    season,
    week: w,
    weeks,
    lastRegularWeek: regular[regular.length - 1],
    seasons: [...base.seasons].reverse(),
    games,
    fbs,
    teams,
    resume: Object.fromEntries(resume),
    bestNoPriorRank,
    sosRank,
    locations,
    ranks,
    hasCommittee: committee.size > 0,
    compositeBlend: COMPOSITE_BLEND,
    overrides: championOverrides(season, teamIdByCfbd),
  };
}
