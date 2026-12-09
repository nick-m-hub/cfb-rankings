// Server-side data for the Coefficient Playoff page: every completed game with an FBS team, FBS membership per
// season, and team display info, trimmed to what the engine needs so the browser can recompute live.
// Cached indefinitely under the rankings tag (the cron route invalidates it after each ingest).

import { cacheLife, cacheTag } from "next/cache";
import { createAdminDb, type Db } from "../ingest/db";
import { RANKINGS_TAG } from "../rankings/data";
import { accentColor } from "../teams/colors";
import { SCORING_CONFIG, FIRST_DATA_SEASON } from "./config";
import { membership, type CGame, type Dataset } from "./engine";

export interface CoefficientTeam {
  name: string;
  cfbdId: number | null;
  color: string | null;
}

export interface CoefficientData {
  season: number;
  dataset: Dataset;
  teams: Record<number, CoefficientTeam>;
  /** Latest regular-season week with a completed game this season. */
  throughWeek: number;
  /** True until the season's postseason has a completed game. */
  inProgress: boolean;
}

interface GameRow {
  season: number;
  week: number;
  home_team_id: number;
  away_team_id: number;
  home_points: number | null;
  away_points: number | null;
  postseason: boolean;
  cfp_round: string | null;
  neutral_site: boolean;
}

async function paged<T>(label: string, query: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(from, from + 999);
    if (error) throw new Error(`${label}: ${error.message}`);
    const rows = data as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

const gamesFor = (db: Db, season: number) =>
  paged<GameRow>(`games ${season}`, (from, to) =>
    db
      .from("games")
      .select("season, week, home_team_id, away_team_id, home_points, away_points, postseason, cfp_round, neutral_site")
      .eq("season", season)
      .eq("completed", true)
      .order("id")
      .range(from, to),
  );

/** Every season with stored games (ascending), FBS membership, and team info. */
export async function getBase() {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const db = createAdminDb();
  const memberRows = await paged<{ season: number; team_id: number; conference: string | null }>("team_seasons", (from, to) =>
    db.from("team_seasons").select("season, team_id, conference").eq("division", "fbs").order("season").order("team_id").range(from, to),
  );
  const fbs: Record<number, [number, string | null][]> = {};
  for (const r of memberRows) (fbs[r.season] ??= []).push([r.team_id, r.conference]);
  const seasons = Object.keys(fbs).map(Number).filter((s) => s >= FIRST_DATA_SEASON).sort((a, b) => a - b);

  const ids = [...new Set(memberRows.map((r) => r.team_id))];
  const { data: teamRows, error } = await db.from("teams").select("id, name, cfbd_id, color, alt_color").in("id", ids);
  if (error) throw new Error(`teams: ${error.message}`);
  const teams: Record<number, CoefficientTeam> = {};
  for (const t of teamRows as { id: number; name: string; cfbd_id: number | null; color: string | null; alt_color: string | null }[]) {
    teams[t.id] = { name: t.name, cfbdId: t.cfbd_id, color: accentColor(t.color, t.alt_color) };
  }
  return { seasons, fbs, teams };
}

/** Seasons the page offers: those with a full coefficient window. */
export async function getCoefficientSeasons(): Promise<number[]> {
  const { seasons } = await getBase();
  return seasons.filter((s) => s >= FIRST_DATA_SEASON + SCORING_CONFIG.window).reverse();
}

/** Games for one season: completed, at least one FBS team. */
export async function getSeasonGames(season: number): Promise<CGame[]> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const { fbs } = await getBase();
  const fbsIds = new Set((fbs[season] ?? []).map(([id]) => id));
  const rows = await gamesFor(createAdminDb(), season);
  const out: CGame[] = [];
  for (const r of rows) {
    if (r.home_points === null || r.away_points === null) continue;
    if (!fbsIds.has(r.home_team_id) && !fbsIds.has(r.away_team_id)) continue;
    const g: CGame = { s: r.season, w: r.week, h: r.home_team_id, a: r.away_team_id, hp: r.home_points, ap: r.away_points };
    if (r.postseason) g.post = 1;
    if (r.cfp_round) g.cfp = r.cfp_round;
    if (r.neutral_site) g.n = 1;
    out.push(g);
  }
  return out;
}

/**
 * Everything the engine needs for `season`: all earlier seasons' games that can score (conference games
 * dropped, since they never count), plus every game of `season` itself (standings need conference games).
 */
export async function getCoefficientData(season: number): Promise<CoefficientData | null> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const base = await getBase();
  if (!base.seasons.includes(season)) return null;
  const seasons = base.seasons.filter((s) => s <= season);
  const perSeason = await Promise.all(seasons.map((s) => getSeasonGames(s)));
  const games: CGame[] = [];
  seasons.forEach((s, i) => {
    if (s === season) {
      games.push(...perSeason[i]);
      return;
    }
    const m = membership(base.fbs[s], SCORING_CONFIG.minConferenceSize);
    for (const g of perSeason[i]) {
      const hc = m.conf.get(g.h);
      if (!g.cfp && hc && hc === m.conf.get(g.a)) continue;
      games.push(g);
    }
  });
  const fbs: Record<number, [number, string | null][]> = {};
  for (const s of seasons) fbs[s] = base.fbs[s];

  // Only teams that can appear on the page: FBS this season, plus anyone in a real CFP game.
  const teams: Record<number, CoefficientTeam> = {};
  const shown = new Set(base.fbs[season].map(([id]) => id));
  const current = perSeason[seasons.length - 1];
  for (const g of current) if (g.cfp) shown.add(g.h).add(g.a);
  for (const id of shown) if (base.teams[id]) teams[id] = base.teams[id];

  const regular = current.filter((g) => !g.post);
  return {
    season,
    dataset: { seasons, fbs, games },
    teams,
    throughWeek: regular.reduce((w, g) => Math.max(w, g.w), 0),
    inProgress: !current.some((g) => g.post),
  };
}
