// Database reads for the National Leagues replay, shared by the page's cached loader (data.ts) and
// scripts/promotion-table.ts. Server and scripts only (service-role client). No CFBD calls.
//
// Résumé scores are recomputed from the season's games (loadWab: the Resume Model without simulations, ~0.5s a
// season) instead of read from `ratings`. The stored last regular week has missed Army–Navy before (2026), and
// a stale score would silently change every later season.

import type { CGame } from "../coefficient/engine";
import type { Db } from "../ingest/db";
import { CFBD_PANEL, PSI_DEFAULTS } from "../playoff-models/psi/config";
import { loadPsiCoverage, loadPsiRatings } from "../playoff-models/psi/load";
import { powerScores } from "../playoff-models/psi/power";
import { loadWab } from "../playoff-models/wab/load";
import { START_SEASON } from "./config";
import type { SeasonInput, SeasonTeam } from "./engine";
import type { Strength } from "./playoff";

/** End-of-season FPI from the season before the first one, which sets the first leagues. */
export async function loadStartRatings(db: Db): Promise<[number, number][]> {
  const { data: system, error: systemError } = await db.from("systems").select("id").eq("name", "FPI").single();
  if (systemError) throw new Error(`systems (FPI): ${systemError.message}`);
  const { data, error } = await db
    .from("ratings")
    .select("team_id, raw_value")
    .eq("system_id", (system as { id: number }).id)
    .eq("season", START_SEASON - 1)
    .order("team_id");
  if (error) throw new Error(`ratings ${START_SEASON - 1}: ${error.message}`);
  const rows = (data as { team_id: number; raw_value: number | null }[]).filter((r) => r.raw_value !== null);
  if (rows.length === 0) throw new Error(`No ${START_SEASON - 1} FPI ratings stored; run npm run prior-fpi -- --season ${START_SEASON - 1}`);
  return rows.map((r) => [r.team_id, r.raw_value!]);
}

/** Whether every regular-season game has been played (always true once a bowl has). */
async function regularSeasonOver(db: Db, season: number, games: readonly CGame[]): Promise<boolean> {
  if (games.some((g) => g.post)) return true;
  const { count, error } = await db
    .from("games")
    .select("id", { count: "exact", head: true })
    .eq("season", season)
    .eq("postseason", false)
    .eq("completed", false);
  if (error) throw new Error(`games ${season}: ${error.message}`);
  return count === 0;
}

/** One season's regular-season records and résumé scores. Null before the season's first completed game. */
export async function loadSeasonInput(db: Db, season: number, fbs: readonly [number, string | null][], games: readonly CGame[]): Promise<SeasonInput | null> {
  const regular = games.filter((g) => !g.post);
  if (regular.length === 0) return null;
  const week = regular.reduce((w, g) => Math.max(w, g.w), 0);
  const [{ wab }, final] = await Promise.all([loadWab(db, season, week, new Set(fbs.map(([id]) => id))), regularSeasonOver(db, season, games)]);
  const record = new Map(fbs.map(([id]) => [id, { w: 0, l: 0, t: 0 }]));
  for (const g of regular) {
    const h = record.get(g.h);
    const a = record.get(g.a);
    if (g.hp === g.ap) {
      if (h) h.t++;
      if (a) a.t++;
      continue;
    }
    const [win, loss] = g.hp > g.ap ? [h, a] : [a, h];
    if (win) win.w++;
    if (loss) loss.l++;
  }
  const teams = fbs.map(([id, conference]): SeasonTeam => {
    const r = record.get(id)!;
    const score = wab.get(id);
    return [id, conference, score === undefined ? null : Math.round(score * 1e6) / 1e6, r.w, r.l, r.t];
  });
  return { season, week, final, teams };
}

/**
 * Each FBS team's strength for the playoff's lower seeds: the median z-score of the stored outside ratings (SP+, FPI,
 * Elo, SRS, CORE) in the newest week up to `week` with enough of them. Null when no week has enough.
 */
export async function loadStrength(db: Db, season: number, week: number, fbsIds: readonly number[]): Promise<Strength | null> {
  const { minModels } = PSI_DEFAULTS;
  const coverage = await loadPsiCoverage(db, season);
  const weeks = [...coverage].filter(([w, models]) => w <= week && models.length >= minModels).map(([w]) => w);
  if (weeks.length === 0) return null;
  const { ratings } = await loadPsiRatings(db, season, Math.max(...weeks), new Set(fbsIds));
  const panel = new Map(CFBD_PANEL.filter((m) => ratings[m]).map((m) => [m, new Map(Object.entries(ratings[m]!).map(([id, v]) => [Number(id), v]))]));
  const { teams } = powerScores(fbsIds, panel, CFBD_PANEL, new Map(), minModels);
  return Object.fromEntries([...teams].filter(([, t]) => t.powerZ !== null).map(([id, t]) => [id, Math.round(t.powerZ! * 1e4) / 1e4]));
}
