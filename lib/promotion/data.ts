// Server-side data for the National Leagues page: every season's records and résumé scores, small enough (~1,700
// rows) to ship whole so the browser can replay the full history when the swaps slider moves.

import { cacheLife, cacheTag } from "next/cache";
import { getBase, getSeasonGames, type CoefficientTeam } from "../coefficient/data";
import { createAdminDb } from "../ingest/db";
import { RANKINGS_TAG } from "../rankings/data";
import { FROZEN_SEASONS, START_SEASON } from "./config";
import type { ReplayInput, SeasonInput } from "./engine";
import { loadSeasonInput, loadStartRatings, loadStrength } from "./load";
import type { Strength } from "./playoff";
import type { SimData, SimulationFile } from "./simulate";

export interface PromotionData extends Omit<ReplayInput, "cfbdId"> {
  teams: Record<number, CoefficientTeam>;
  /** Outside-ratings strength by season, for playoff seeds. A season without enough ratings is left out. */
  strength: Record<number, Strength>;
}

/**
 * One season's input. Past seasons never change, so only the newest (`live`) carries the rankings tag; otherwise
 * every refresh would recompute twelve finished seasons.
 */
async function getSeasonInput(season: number, live: boolean): Promise<SeasonInput | null> {
  "use cache";
  cacheLife("max");
  if (live) cacheTag(RANKINGS_TAG);
  const { fbs } = await getBase();
  return loadSeasonInput(createAdminDb(), season, fbs[season], await getSeasonGames(season));
}

async function getStrength(season: number, week: number, live: boolean): Promise<Strength | null> {
  "use cache";
  cacheLife("max");
  if (live) cacheTag(RANKINGS_TAG);
  const { fbs } = await getBase();
  return loadStrength(createAdminDb(), season, week, fbs[season].map(([id]) => id));
}

export async function getPromotionData(): Promise<PromotionData | null> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const base = await getBase();
  const wanted = base.seasons.filter((s) => s >= START_SEASON && !FROZEN_SEASONS.includes(s));
  if (wanted[0] !== START_SEASON) return null;
  const newest = wanted[wanted.length - 1];
  const [start, ...inputs] = await Promise.all([loadStartRatings(createAdminDb()), ...wanted.map((s) => getSeasonInput(s, s === newest))]);
  // The newest season is left out until its first game.
  const seasons = inputs.filter((s) => s !== null);
  const teams: Record<number, CoefficientTeam> = {};
  for (const s of seasons) for (const [id] of s.teams) if (base.teams[id]) teams[id] = base.teams[id];
  const strengths = await Promise.all(seasons.map((s) => getStrength(s.season, s.week, s.season === newest)));
  const strength: Record<number, Strength> = {};
  seasons.forEach((s, i) => {
    const v = strengths[i];
    if (v) strength[s.season] = v;
  });
  return { start, seasons, teams, strength };
}

/** Seasons with a page, newest first, frozen ones included. */
export async function getPromotionSeasons(): Promise<number[]> {
  const data = await getPromotionData();
  if (!data) return [];
  const last = data.seasons[data.seasons.length - 1].season;
  return [...data.seasons.map((s) => s.season), ...FROZEN_SEASONS.filter((s) => s > START_SEASON && s < last)].sort((a, b) => b - a);
}

/** What a page needs to simulate schedules, and the odds for its season. */
export interface Simulation<T> {
  /** Finished seasons only. */
  data: SimData;
  /** By swaps setting, then team. */
  odds: Record<number, Record<number, T>>;
}

/** From simulation.json (npm run promotion-sim): finished seasons don't change, and the odds take many seconds. */
const readSimulation = async () => (await import("./simulation.json")).default as unknown as SimulationFile;
const forSeason = <T,>(odds: Record<number, Record<number, Record<number, T>>>, season: number) =>
  Object.fromEntries(Object.entries(odds).map(([swaps, seasons]) => [swaps, seasons[season] ?? {}]));

/** Linked Conferences: odds are the share of runs each team spent in its pair's upper conference. */
export async function getLinkedSimulation(season: number): Promise<Simulation<number>> {
  "use cache";
  cacheLife("max");
  const { data, odds } = await readSimulation();
  return { data, odds: forSeason(odds, season) };
}

/** National Leagues: odds are the share of runs each team spent in each league, top league first. */
export async function getLeagueSimulation(season: number): Promise<Simulation<number[]>> {
  "use cache";
  cacheLife("max");
  const { data, leagueOdds } = await readSimulation();
  return { data, odds: forSeason(leagueOdds, season) };
}
