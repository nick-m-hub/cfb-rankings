// Database reads for the Pairwise Playoff, shared by the page's cached loader (data.ts) and scripts. Server and
// scripts only (service-role client). No CFBD calls: the résumé score is our own Resume Model output in `ratings`.

import type { Db } from "../../ingest/db";
import { MODEL_SYSTEMS } from "../../models/run";

async function resumeSystemId(db: Db): Promise<number> {
  const { data, error } = await db.from("systems").select("id").eq("name", MODEL_SYSTEMS.resume).single();
  if (error) throw new Error(`systems (${MODEL_SYSTEMS.resume}): ${error.message}`);
  return (data as { id: number }).id;
}

/** Résumé scores (Resume Model raw values) for FBS teams in one stored week. Empty if the week wasn't computed. */
export async function loadResumeScores(db: Db, season: number, week: number, fbsIds: ReadonlySet<number>): Promise<Map<number, number>> {
  const system = await resumeSystemId(db);
  const out = new Map<number, number>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("ratings")
      .select("team_id, raw_value")
      .eq("system_id", system)
      .eq("season", season)
      .eq("week", week)
      .order("team_id")
      .range(from, from + 999);
    if (error) throw new Error(`ratings: ${error.message}`);
    const rows = data as { team_id: number; raw_value: number | null }[];
    for (const r of rows) if (r.raw_value !== null && fbsIds.has(r.team_id)) out.set(r.team_id, r.raw_value);
    if (rows.length < 1000) return out;
  }
}

/** Weeks of a season with stored résumé scores, ascending. */
export async function loadResumeWeeks(db: Db, season: number): Promise<number[]> {
  const system = await resumeSystemId(db);
  const weeks = new Set<number>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("ratings")
      .select("week")
      .eq("system_id", system)
      .eq("season", season)
      .order("week")
      .order("team_id")
      .range(from, from + 999);
    if (error) throw new Error(`ratings weeks: ${error.message}`);
    const rows = data as { week: number }[];
    for (const r of rows) weeks.add(r.week);
    if (rows.length < 1000) return [...weeks].sort((a, b) => a - b);
  }
}
