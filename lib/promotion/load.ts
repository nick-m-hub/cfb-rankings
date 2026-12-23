// Database reads for the National Leagues replay, shared by the page's cached loader (data.ts) and
// scripts/promotion-table.ts. Server and scripts only (service-role client). No CFBD calls.
//
// Résumé scores are recomputed from the season's games (loadWab: the Resume Model without simulations, ~0.5s a
// season) instead of read from `ratings`. The stored last regular week has missed Army–Navy before (2026), and
// a stale score would silently change every later season.

import type { CGame } from "../coefficient/engine";
import type { Db } from "../ingest/db";
import { loadWab } from "../playoff-models/wab/load";
import { START_SEASON } from "./config";
import type { SeasonInput, SeasonTeam } from "./engine";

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
