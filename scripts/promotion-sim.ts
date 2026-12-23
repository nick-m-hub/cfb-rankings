// Usage: npm run promotion-sim
// Writes lib/promotion/simulation.json: ratings, real games and odds for Linked Conferences' simulated schedules.
// Run it when a regular season ends, or after recomputing old seasons. Reads the database, no API calls (~1 minute).

import { writeFileSync } from "node:fs";
import { createAdminDb } from "../lib/ingest/db";
import { loadPsiSeason } from "../lib/playoff-models/psi/load";
import { FROZEN_SEASONS, START_SEASON } from "../lib/promotion/config";
import { LINKED_SWAPS } from "../lib/promotion/linked";
import { loadSeasonInput, loadSimSeason } from "../lib/promotion/load";
import { SIM, upperOdds, type SimData, type SimulationFile } from "../lib/promotion/simulate";

async function main() {
  const db = createAdminDb();
  const { data, error } = await db.from("team_seasons").select("season").order("season", { ascending: false }).limit(1);
  if (error) throw new Error(`team_seasons: ${error.message}`);
  const newest = (data as { season: number }[])[0].season;
  const years = Array.from({ length: newest - START_SEASON + 1 }, (_, i) => START_SEASON + i).filter((y) => !FROZEN_SEASONS.includes(y));
  const cfbdId: Record<number, number | null> = {};
  const sim: SimData = {};
  const loaded = await Promise.all(
    years.map(async (y) => {
      const { fbs, games, teams } = await loadPsiSeason(db, y);
      for (const t of teams.values()) cfbdId[t.id] = t.cfbd_id;
      const input = await loadSeasonInput(db, y, fbs, games);
      if (input?.final) sim[y] = await loadSimSeason(db, y, input.week, new Set(fbs.map(([id]) => id)), games);
      return input;
    }),
  );
  const seasons = loaded.filter((s) => s !== null);
  const file: SimulationFile = { data: sim, odds: {} };
  for (let swaps = LINKED_SWAPS.min; swaps <= LINKED_SWAPS.max; swaps++) {
    file.odds[swaps] = upperOdds({ seasons, cfbdId }, sim, swaps);
    console.log(`${swaps} up / ${swaps} down: ${SIM.runs} runs`);
  }
  writeFileSync(new URL("../lib/promotion/simulation.json", import.meta.url), `${JSON.stringify(file)}\n`);
  console.log(`Wrote seasons ${Object.keys(sim).join(", ")}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
