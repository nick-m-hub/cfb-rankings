// Server-side data for the NPI Playoff page: one season's regular-season games (the browser runs the engine so the
// sliders are live), FBS membership, team display info, and comparison ranks for the selected week. Cached
// indefinitely under the rankings tag like every other page (the cron route invalidates it after each ingest).

import { cacheLife, cacheTag } from "next/cache";
import { getBase, getSeasonGames, type CoefficientTeam } from "../../coefficient/data";
import { windowSeasons, type CGame } from "../../coefficient/engine";
import { createAdminDb } from "../../ingest/db";
import { RANKINGS_TAG, getWeekData } from "../../rankings/data";
import { rankTeams } from "../../rankings/rank";
import { conferenceOffsets } from "./conference";
import { CONFERENCE_PRIOR } from "./config";
import { regularWeeks } from "./run";

/** Our own and the committee's ranks for one team in the selected week; null when missing. */
export interface ComparisonRanks {
  resume: number | null;
  composite: number | null;
  committee: number | null;
}

export interface NpiPageData {
  season: number;
  week: number;
  /** Regular-season weeks with completed games, ascending. */
  weeks: number[];
  /** Seasons offered, newest first. */
  seasons: number[];
  /** This season's regular-season games (all weeks: title games are found over the whole season). */
  games: CGame[];
  fbs: [number, string | null][];
  teams: Record<number, CoefficientTeam>;
  ranks: Record<number, ComparisonRanks>;
  /** True when any committee rank exists for this week. */
  hasCommittee: boolean;
  /** Slider value used for "composite rank" (the rankings page default). */
  compositeBlend: number;
  /** Conference adjustment in points per FBS team (past seasons plus this season through `week`; see conference.ts). */
  conferenceOffsets: Record<number, number>;
  /** Each conference's offset in points, strongest first (teams without a conference left out). */
  conferenceStrength: { conference: string; points: number }[];
  /** Past seasons the adjustment was fit on, oldest first (empty for the first season of data). This season, through
   * `week`, is always included as well. */
  conferenceSeasons: number[];
}

const COMPOSITE_BLEND = 50;

export async function getCommitteeRanks(season: number, week: number): Promise<Map<number, number>> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const { data, error } = await createAdminDb().from("committee_ranks").select("team_id, rank").eq("season", season).eq("week", week);
  if (error) throw new Error(`committee_ranks: ${error.message}`);
  return new Map((data as { team_id: number; rank: number }[]).map((r) => [r.team_id, r.rank]));
}

/** Seasons with FBS membership, newest first. */
export async function getNpiSeasons(): Promise<number[]> {
  const { seasons } = await getBase();
  return [...seasons].reverse();
}

/** The season's regular-season weeks with completed games, ascending. */
export async function getNpiWeeks(season: number): Promise<number[]> {
  return regularWeeks(await getSeasonGames(season));
}

/** `week` null = the season's latest completed regular-season week. Null if the season or week has no data. */
export async function getNpiPageData(season: number, week: number | null): Promise<NpiPageData | null> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const base = await getBase();
  if (!base.seasons.includes(season)) return null;
  const all = await getSeasonGames(season);
  const games = all.filter((g) => !g.post);
  const weeks = regularWeeks(games);
  if (weeks.length === 0) return null;
  const w = week ?? weeks[weeks.length - 1];
  if (!weeks.includes(w)) return null;

  const fbs = base.fbs[season];
  const teams: Record<number, CoefficientTeam> = {};
  for (const [id] of fbs) if (base.teams[id]) teams[id] = base.teams[id];
  // FCS opponents, named in the team drill-down.
  const missing = [...new Set(games.flatMap((g) => [g.h, g.a]))].filter((id) => !teams[id]);
  if (missing.length) {
    const { data: rows, error } = await createAdminDb().from("teams").select("id, name, cfbd_id").in("id", missing);
    if (error) throw new Error(`teams: ${error.message}`);
    for (const t of rows as { id: number; name: string; cfbd_id: number | null }[]) teams[t.id] = { name: t.name, cfbdId: t.cfbd_id, color: null };
  }

  const window = windowSeasons(season, new Set(base.seasons), CONFERENCE_PRIOR.window, CONFERENCE_PRIOR.excludedSeasons);
  const [weekData, committee, pastGames] = await Promise.all([getWeekData(season, w), getCommitteeRanks(season, w), Promise.all(window.map((s) => getSeasonGames(s)))]);
  // Past seasons plus this season's games through the selected week (never later weeks).
  const offsets = conferenceOffsets(
    [...window.map((s, i) => ({ season: s, fbs: base.fbs[s], games: pastGames[i] })), { season, fbs, games: games.filter((g) => g.w <= w) }],
    fbs,
  );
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
    seasons: [...base.seasons].reverse(),
    games,
    fbs,
    teams,
    ranks,
    hasCommittee: committee.size > 0,
    compositeBlend: COMPOSITE_BLEND,
    conferenceOffsets: Object.fromEntries(offsets.team),
    conferenceStrength: [...offsets.conference]
      .filter(([k]) => !/^T\d+$/.test(k))
      .map(([conference, points]) => ({ conference, points }))
      .sort((a, b) => b.points - a.points),
    conferenceSeasons: offsets.seasons.filter((s) => s !== season),
  };
}
