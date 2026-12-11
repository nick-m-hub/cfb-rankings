// Server-side data for the PSI 24 page: one season's games (the browser runs the engine so the controls are
// live), FBS membership, team display info, and every stored rating the panel can use for the selected week.
// Cached indefinitely under the rankings tag like every other page (the cron route invalidates it after ingest).
// Nothing here calls CFBD: the shared ingest stores the ratings, and the API key never reaches the browser.

import { cacheLife, cacheTag } from "next/cache";
import { getBase, getSeasonGames, type CoefficientTeam } from "../../coefficient/data";
import type { CGame } from "../../coefficient/engine";
import { createAdminDb } from "../../ingest/db";
import { RANKINGS_TAG } from "../../rankings/data";
import { regularWeeks } from "../npi/run";
import { PSI_DEFAULTS, type PanelModel } from "./config";
import { loadPsiCoverage, loadPsiRatings } from "./load";
import { championOverrides } from "./run";

export interface PsiPageData {
  season: number;
  week: number;
  /** Regular-season weeks offered: completed games and enough stored models for a power score. Ascending. */
  weeks: number[];
  /** The season's last regular-season week with games (whether or not it's offered). */
  lastRegularWeek: number;
  seasons: number[];
  /** The whole season's completed games (postseason flagged; the engine ignores it). */
  games: CGame[];
  fbs: [number, string | null][];
  teams: Record<number, CoefficientTeam>;
  /** Raw stored ratings for this week per CFBD panel model (FBS teams). */
  ratings: Partial<Record<PanelModel, Record<number, number>>>;
  /** True for past seasons: SP+, FPI, SRS and CORE are end-of-season values in every week. */
  lookAhead: boolean;
  /** Champion overrides from champion-overrides.json, resolved to team ids. */
  overrides: Record<string, number>;
}

/** CFBD models needed besides Open SRS for the default minimum. */
const MIN_CFBD = PSI_DEFAULTS.minModels - 1;

/** Seasons with FBS membership, newest first. */
export async function getPsiSeasons(): Promise<number[]> {
  const { seasons } = await getBase();
  return [...seasons].reverse();
}

/** Weeks offered for a season (see PsiPageData.weeks). */
export async function getPsiWeeks(season: number): Promise<number[]> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const weeks = regularWeeks(await getSeasonGames(season));
  const coverage = await loadPsiCoverage(createAdminDb(), season);
  return weeks.filter((w) => (coverage.get(w)?.length ?? 0) >= MIN_CFBD);
}

/** `week` null = the latest offered week. Null if the season or week has no data. */
export async function getPsiPageData(season: number, week: number | null): Promise<PsiPageData | null> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const base = await getBase();
  if (!base.seasons.includes(season)) return null;
  const games = await getSeasonGames(season);
  const regular = regularWeeks(games);
  const weeks = await getPsiWeeks(season);
  if (weeks.length === 0) return null;
  const w = week ?? weeks[weeks.length - 1];
  if (!weeks.includes(w)) return null;

  const fbs = base.fbs[season];
  const db = createAdminDb();
  const teams: Record<number, CoefficientTeam> = {};
  for (const [id] of fbs) if (base.teams[id]) teams[id] = base.teams[id];
  const missing = [...new Set(games.flatMap((g) => [g.h, g.a]))].filter((id) => !teams[id]);
  if (missing.length) {
    const { data: rows, error } = await db.from("teams").select("id, name, cfbd_id").in("id", missing);
    if (error) throw new Error(`teams: ${error.message}`);
    for (const t of rows as { id: number; name: string; cfbd_id: number | null }[]) teams[t.id] = { name: t.name, cfbdId: t.cfbd_id, color: null };
  }
  const teamIdByCfbd = new Map(Object.entries(base.teams).filter(([, t]) => t.cfbdId !== null).map(([id, t]) => [t.cfbdId!, Number(id)]));
  const { ratings } = await loadPsiRatings(db, season, w, new Set(fbs.map(([id]) => id)));
  return {
    season,
    week: w,
    weeks,
    lastRegularWeek: regular[regular.length - 1],
    seasons: [...base.seasons].reverse(),
    games,
    fbs,
    teams,
    ratings,
    lookAhead: season < base.seasons[base.seasons.length - 1],
    overrides: championOverrides(season, teamIdByCfbd),
  };
}
