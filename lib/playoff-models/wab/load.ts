// Wins above bubble with its game-by-game credits, shared by the page's cached loader (data.ts) and scripts. Server and
// scripts only (service-role client). No CFBD calls.
//
// WAB is the Resume Model's score (lib/models/resume.ts), the same number behind the rankings page's résumé rank. Only
// the totals are stored, so the credits are recomputed here with the same code (no simulations, ~0.5s a week).

import type { Db } from "../../ingest/db";
import { computeResume } from "../../models/resume";
import type { ModelGame } from "../../models/types";

/** [week, opponent, site (1 home, -1 away, 0 neutral), points for, points against, bubble team's win chance] */
export type WabCredit = [week: number, opponent: number, site: 1 | -1 | 0, pointsFor: number, pointsAgainst: number, bubbleWin: number];

export interface WabWeek {
  wab: Map<number, number>;
  credits: Map<number, WabCredit[]>;
}

interface Row {
  id: number;
  week: number;
  home_team_id: number;
  away_team_id: number;
  home_points: number | null;
  away_points: number | null;
  neutral_site: boolean;
}

export async function loadWab(db: Db, season: number, week: number, fbsIds: ReadonlySet<number>): Promise<WabWeek> {
  // Every stored game, FCS-vs-FCS included: the model rates FCS opponents from them.
  const games: ModelGame[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("games")
      .select("id, week, home_team_id, away_team_id, home_points, away_points, neutral_site")
      .eq("season", season)
      .eq("completed", true)
      .lte("week", week)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`games ${season}: ${error.message}`);
    const rows = data as Row[];
    for (const r of rows) {
      if (r.home_points === null || r.away_points === null || r.home_points === r.away_points) continue;
      games.push({ id: r.id, week: r.week, homeId: r.home_team_id, awayId: r.away_team_id, homePoints: r.home_points, awayPoints: r.away_points, neutral: r.neutral_site });
    }
    if (rows.length < 1000) break;
  }
  const { teams } = computeResume(games, fbsIds, { sims: 0 });
  const wab = new Map<number, number>();
  const credits = new Map<number, WabCredit[]>();
  for (const [id, t] of teams) {
    if (t.games.length === 0) continue;
    wab.set(id, t.score);
    credits.set(
      id,
      [...t.games]
        .sort((a, b) => a.week - b.week || a.gameId - b.gameId)
        .map((g) => [g.week, g.opponentId, g.site === "home" ? 1 : g.site === "away" ? -1 : 0, g.pointsFor, g.pointsAgainst, Math.round(g.benchmarkWinProb * 1e4) / 1e4]),
    );
  }
  return { wab, credits };
}
