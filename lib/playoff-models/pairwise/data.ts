// Server-side data for the Pairwise Playoff page: one season's games (the browser runs the engine so the controls are
// live), FBS membership, team display info, the selected week's résumé scores, and comparison ranks. Cached
// indefinitely under the rankings tag like every other page (the cron route invalidates it after ingest).

import { cacheLife, cacheTag } from "next/cache";
import { getBase, getSeasonGames, type CoefficientTeam } from "../../coefficient/data";
import type { CGame } from "../../coefficient/engine";
import { createAdminDb } from "../../ingest/db";
import { RANKINGS_TAG, getWeekData } from "../../rankings/data";
import { rankTeams } from "../../rankings/rank";
import { getCommitteeRanks, type ComparisonRanks } from "../npi/data";
import { regularWeeks } from "../npi/run";
import { championOverrides } from "../shared/select";
import { loadResumeScores, loadResumeWeeks } from "./load";

export interface PairwisePageData {
  season: number;
  week: number;
  /** Regular-season weeks with completed games and stored résumé scores, ascending. */
  weeks: number[];
  /** The season's last regular-season week with games (whether or not it's offered). */
  lastRegularWeek: number;
  /** Seasons offered, newest first. */
  seasons: number[];
  /** The whole season's completed games (postseason flagged; the engine ignores it). */
  games: CGame[];
  fbs: [number, string | null][];
  teams: Record<number, CoefficientTeam>;
  /** Résumé score per FBS team at `week`. */
  rating: Record<number, number>;
  ranks: Record<number, ComparisonRanks>;
  hasCommittee: boolean;
  /** Slider value used for "ours" (the rankings page default). */
  compositeBlend: number;
  /** Champion overrides from champion-overrides.json, resolved to team ids. */
  overrides: Record<string, number>;
}

const COMPOSITE_BLEND = 50;

/** Seasons with FBS membership, newest first. */
export async function getPairwiseSeasons(): Promise<number[]> {
  const { seasons } = await getBase();
  return [...seasons].reverse();
}

/** Weeks offered for a season (see PairwisePageData.weeks). */
export async function getPairwiseWeeks(season: number): Promise<number[]> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const stored = new Set(await loadResumeWeeks(createAdminDb(), season));
  return regularWeeks(await getSeasonGames(season)).filter((w) => stored.has(w));
}

/** `week` null = the latest offered week. Null if the season or week has no data. */
export async function getPairwisePageData(season: number, week: number | null): Promise<PairwisePageData | null> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const base = await getBase();
  if (!base.seasons.includes(season)) return null;
  const games = await getSeasonGames(season);
  const regular = regularWeeks(games);
  const weeks = await getPairwiseWeeks(season);
  if (weeks.length === 0) return null;
  const w = week ?? weeks[weeks.length - 1];
  if (!weeks.includes(w)) return null;

  const fbs = base.fbs[season];
  const db = createAdminDb();
  const teams: Record<number, CoefficientTeam> = {};
  for (const [id] of fbs) if (base.teams[id]) teams[id] = base.teams[id];
  // FCS opponents, named in the comparisons view.
  const missing = [...new Set(games.flatMap((g) => [g.h, g.a]))].filter((id) => !teams[id]);
  if (missing.length) {
    const { data: rows, error } = await db.from("teams").select("id, name, cfbd_id").in("id", missing);
    if (error) throw new Error(`teams: ${error.message}`);
    for (const t of rows as { id: number; name: string; cfbd_id: number | null }[]) teams[t.id] = { name: t.name, cfbdId: t.cfbd_id, color: null };
  }
  const teamIdByCfbd = new Map(Object.entries(base.teams).filter(([, t]) => t.cfbdId !== null).map(([id, t]) => [t.cfbdId!, Number(id)]));
  const [rating, weekData, committee] = await Promise.all([loadResumeScores(db, season, w, new Set(fbs.map(([id]) => id))), getWeekData(season, w), getCommitteeRanks(season, w)]);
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
    rating: Object.fromEntries(rating),
    ranks,
    hasCommittee: committee.size > 0,
    compositeBlend: COMPOSITE_BLEND,
    overrides: championOverrides(season, teamIdByCfbd),
  };
}
