// Database reads for the PSI model, shared by the page's cached loader (data.ts) and scripts/psi-field.ts.
// Server and scripts only (service-role client). No CFBD calls: ratings come from the `ratings` table the shared
// ingest fills (see CLAUDE.md for which systems are weekly snapshots and which are end-of-season values).

import type { CGame } from "../../coefficient/engine";
import type { Db } from "../../ingest/db";
import { CFBD_PANEL, type PanelModel } from "./config";

async function paged<T>(label: string, query: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(from, from + 999);
    if (error) throw new Error(`${label}: ${error.message}`);
    out.push(...(data as T[]));
    if ((data as T[]).length < 1000) return out;
  }
}

async function systemIds(db: Db): Promise<Map<string, number>> {
  const { data, error } = await db.from("systems").select("id, name");
  if (error) throw new Error(`systems: ${error.message}`);
  return new Map((data as { id: number; name: string }[]).map((s) => [s.name, s.id]));
}

export interface PsiRatings {
  /** Raw values per CFBD panel model for FBS teams (only models with rows this week). */
  ratings: Partial<Record<PanelModel, Record<number, number>>>;
}

/** Every CFBD panel model's raw ratings for one stored week. */
export async function loadPsiRatings(db: Db, season: number, week: number, fbsIds: ReadonlySet<number>): Promise<PsiRatings> {
  const ids = await systemIds(db);
  const wanted = CFBD_PANEL.filter((n) => ids.has(n));
  const nameOf = new Map(wanted.map((n) => [ids.get(n)!, n]));
  const rows = await paged<{ system_id: number; team_id: number; raw_value: number | null }>("ratings", (f, t) =>
    db
      .from("ratings")
      .select("system_id, team_id, raw_value")
      .eq("season", season)
      .eq("week", week)
      .in("system_id", [...nameOf.keys()])
      .order("system_id")
      .order("team_id")
      .range(f, t),
  );
  const ratings: PsiRatings["ratings"] = {};
  for (const r of rows) {
    if (r.raw_value === null || !fbsIds.has(r.team_id)) continue;
    (ratings[nameOf.get(r.system_id)!] ??= {})[r.team_id] = r.raw_value;
  }
  return { ratings };
}

/** For each stored week of the season, the CFBD panel models with any rows. */
export async function loadPsiCoverage(db: Db, season: number): Promise<Map<number, PanelModel[]>> {
  const ids = await systemIds(db);
  const panel = CFBD_PANEL.filter((n) => ids.has(n));
  const nameOf = new Map(panel.map((n) => [ids.get(n)!, n]));
  const rows = await paged<{ system_id: number; week: number }>("ratings weeks", (f, t) =>
    db
      .from("ratings")
      .select("system_id, week")
      .eq("season", season)
      .in("system_id", [...nameOf.keys()])
      .order("system_id")
      .order("week")
      .order("team_id")
      .range(f, t),
  );
  const out = new Map<number, Set<PanelModel>>();
  for (const r of rows) {
    const set = out.get(r.week) ?? new Set();
    set.add(nameOf.get(r.system_id)!);
    out.set(r.week, set);
  }
  return new Map([...out].map(([w, s]) => [w, CFBD_PANEL.filter((m) => s.has(m))]));
}

/** One season's FBS membership, completed games with an FBS team, and team info (for scripts). */
export async function loadPsiSeason(db: Db, season: number) {
  const members = await paged<{ team_id: number; conference: string | null }>("team_seasons", (f, t) =>
    db.from("team_seasons").select("team_id, conference").eq("season", season).eq("division", "fbs").order("team_id").range(f, t),
  );
  const fbs: [number, string | null][] = members.map((r) => [r.team_id, r.conference]);
  const fbsIds = new Set(fbs.map(([id]) => id));
  const rows = await paged<{ week: number; home_team_id: number; away_team_id: number; home_points: number | null; away_points: number | null; postseason: boolean; neutral_site: boolean }>(
    "games",
    (f, t) =>
      db
        .from("games")
        .select("week, home_team_id, away_team_id, home_points, away_points, postseason, neutral_site")
        .eq("season", season)
        .eq("completed", true)
        .order("id")
        .range(f, t),
  );
  const games: CGame[] = [];
  for (const r of rows) {
    if (r.home_points === null || r.away_points === null) continue;
    if (!fbsIds.has(r.home_team_id) && !fbsIds.has(r.away_team_id)) continue;
    const g: CGame = { s: season, w: r.week, h: r.home_team_id, a: r.away_team_id, hp: r.home_points, ap: r.away_points };
    if (r.postseason) g.post = 1;
    if (r.neutral_site) g.n = 1;
    games.push(g);
  }
  const teamRows = await paged<{ id: number; name: string; cfbd_id: number | null }>("teams", (f, t) =>
    db.from("teams").select("id, name, cfbd_id").order("id").range(f, t),
  );
  const teams = new Map(teamRows.map((t) => [t.id, t]));
  return { fbs, games, teams };
}
