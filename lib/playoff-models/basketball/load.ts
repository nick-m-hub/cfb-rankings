// Database reads for scripts/basketball-field.ts (the page reads the same values through getWeekData). Server and
// scripts only (service-role client). No CFBD calls.

import type { Db } from "../../ingest/db";
import type { ModelDetails } from "../../models/run";

/** Best-Team rank per team, from `model_details` for one stored week. */
export async function loadBestRanks(db: Db, season: number, week: number): Promise<Map<number, number>> {
  const bestRank = new Map<number, number>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("model_details")
      .select("team_id, details")
      .eq("season", season)
      .eq("week", week)
      .order("team_id")
      .range(from, from + 999);
    if (error) throw new Error(`model_details: ${error.message}`);
    const rows = data as { team_id: number; details: ModelDetails }[];
    for (const r of rows) bestRank.set(r.team_id, r.details.best.rank);
    if (rows.length < 1000) return bestRank;
  }
}
