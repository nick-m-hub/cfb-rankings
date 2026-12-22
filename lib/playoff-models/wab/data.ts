// Server-side data for the Bubble Playoff page: one season's games (the browser runs the engine so the controls are
// live), FBS membership, team display info, the week's wins above bubble with game credits, the stored panel ratings and
// committee ranks. Cached indefinitely under the rankings tag (the cron route invalidates it after ingest).

import { cacheLife, cacheTag } from "next/cache";
import { getBase, getSeasonGames, type CoefficientTeam } from "../../coefficient/data";
import type { CGame } from "../../coefficient/engine";
import { createAdminDb } from "../../ingest/db";
import { RANKINGS_TAG } from "../../rankings/data";
import { getCommitteeRanks } from "../npi/data";
import type { PanelModel } from "../psi/config";
import { loadPsiCoverage, loadPsiRatings } from "../psi/load";
import { championOverrides } from "../shared/select";
import { selectionWeeks } from "./army-navy";
import { ARMY_CFBD_ID, NAVY_CFBD_ID, PANEL } from "./config";
import { loadWab, type WabCredit } from "./load";

export interface WabPageData {
  season: number;
  week: number;
  /** Weeks before Army–Navy day with completed games and enough stored panel models, ascending. */
  weeks: number[];
  /** The last week before the field is set (whether or not it's offered). */
  lastRegularWeek: number;
  /** Seasons offered, newest first. */
  seasons: number[];
  /** The whole season's completed games (postseason flagged; the engine ignores it). */
  games: CGame[];
  fbs: [number, string | null][];
  teams: Record<number, CoefficientTeam>;
  wab: Record<number, number>;
  credits: Record<number, WabCredit[]>;
  ratings: Partial<Record<PanelModel, Record<number, number>>>;
  /** Committee rank per team this week (empty when there's none). */
  committee: Record<number, number>;
  /** True for past seasons: SP+, FPI, SRS and CORE are end-of-season values in every week. */
  lookAhead: boolean;
  /** Champion overrides from champion-overrides.json, resolved to team ids. */
  overrides: Record<string, number>;
  /** Team ids of Army and Navy, to flag a play-in clash with their game. */
  armyNavy: number[];
}

const byCfbd = (teams: Record<number, CoefficientTeam>) => new Map(Object.entries(teams).filter(([, t]) => t.cfbdId !== null).map(([id, t]) => [t.cfbdId!, Number(id)]));

/** Seasons with FBS membership, newest first. */
export async function getWabSeasons(): Promise<number[]> {
  const { seasons } = await getBase();
  return [...seasons].reverse();
}

async function allWeeks(season: number): Promise<number[]> {
  const ids = byCfbd((await getBase()).teams);
  return selectionWeeks(await getSeasonGames(season), ids.get(ARMY_CFBD_ID), ids.get(NAVY_CFBD_ID));
}

/** Weeks offered for a season (see WabPageData.weeks). */
export async function getWabWeeks(season: number): Promise<number[]> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const coverage = await loadPsiCoverage(createAdminDb(), season);
  // Open SRS always has data, so the stored models only need to supply the rest of the minimum.
  return (await allWeeks(season)).filter((w) => (coverage.get(w)?.length ?? 0) >= PANEL.minModels - 1);
}

/** `week` null = the latest offered week. Null if the season or week has no data. */
export async function getWabPageData(season: number, week: number | null): Promise<WabPageData | null> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const base = await getBase();
  if (!base.seasons.includes(season)) return null;
  const [games, regular, weeks] = await Promise.all([getSeasonGames(season), allWeeks(season), getWabWeeks(season)]);
  if (weeks.length === 0) return null;
  const w = week ?? weeks[weeks.length - 1];
  if (!weeks.includes(w)) return null;

  const fbs = base.fbs[season];
  const fbsIds = new Set(fbs.map(([id]) => id));
  const db = createAdminDb();
  const teams: Record<number, CoefficientTeam> = {};
  for (const id of fbsIds) if (base.teams[id]) teams[id] = base.teams[id];
  // FCS opponents, named in the team view.
  const missing = [...new Set(games.flatMap((g) => [g.h, g.a]))].filter((id) => !teams[id]);
  if (missing.length) {
    const { data: rows, error } = await db.from("teams").select("id, name, cfbd_id").in("id", missing);
    if (error) throw new Error(`teams: ${error.message}`);
    for (const t of rows as { id: number; name: string; cfbd_id: number | null }[]) teams[t.id] = { name: t.name, cfbdId: t.cfbd_id, color: null };
  }
  const ids = byCfbd(base.teams);
  const [{ wab, credits }, { ratings }, committee] = await Promise.all([loadWab(db, season, w, fbsIds), loadPsiRatings(db, season, w, fbsIds), getCommitteeRanks(season, w)]);
  return {
    season,
    week: w,
    weeks,
    lastRegularWeek: regular[regular.length - 1],
    seasons: [...base.seasons].reverse(),
    games,
    fbs,
    teams,
    wab: Object.fromEntries(wab),
    credits: Object.fromEntries(credits),
    ratings,
    committee: Object.fromEntries(committee),
    lookAhead: season < base.seasons[base.seasons.length - 1],
    overrides: championOverrides(season, ids),
    armyNavy: [ARMY_CFBD_ID, NAVY_CFBD_ID].flatMap((c) => ids.get(c) ?? []),
  };
}
