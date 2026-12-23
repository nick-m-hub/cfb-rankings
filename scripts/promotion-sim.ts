// Usage: npm run promotion-sim
// Writes lib/promotion/simulation.json: ratings, real games and odds for the promotion pages' simulated schedules.
// Run it when a regular season ends, or after recomputing old seasons. Reads the database, no API calls. Each swaps setting is
// played in a process of its own, on half the machine's cores (~1 minute).

import { fork } from "node:child_process";
import { writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { createAdminDb } from "../lib/ingest/db";
import { loadPsiSeason } from "../lib/playoff-models/psi/load";
import { FROZEN_SEASONS, LEAGUE_SWAPS, START_SEASON, type SwapRange } from "../lib/promotion/config";
import { LINKED_SWAPS } from "../lib/promotion/linked";
import type { ReplayInput } from "../lib/promotion/engine";
import { loadSeasonInput, loadSimSeason, loadStartRatings } from "../lib/promotion/load";
import { SIM, leagueOdds, upperOdds, type LeagueOdds, type SimData, type SimulationFile, type UpperOdds } from "../lib/promotion/simulate";

interface Job {
  kind: "odds" | "leagueOdds";
  swaps: number;
}
type Message = Job & { input: ReplayInput; sim: SimData };

const play = ({ kind, swaps, input, sim }: Message) => (kind === "odds" ? upperOdds(input, sim, swaps) : leagueOdds(input, sim, swaps));

const inProcess = (message: Message) =>
  new Promise<UpperOdds | LeagueOdds>((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), ["--job"]);
    child.once("message", (odds) => resolve(odds as UpperOdds | LeagueOdds));
    child.once("error", reject);
    // After a normal finish the promise is already settled.
    child.once("exit", (code) => reject(new Error(`${message.kind} at ${message.swaps} swaps stopped early (exit ${code})`)));
    child.send(message);
  });

const jobs = (kind: Job["kind"], { min, max }: SwapRange) => Array.from({ length: max - min + 1 }, (_, i): Job => ({ kind, swaps: min + i }));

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
  const input: ReplayInput = { start: await loadStartRatings(db), seasons: loaded.filter((s) => s !== null), cfbdId };
  const file: SimulationFile = { data: sim, odds: {}, leagueOdds: {} };
  // The leagues take longest, so they go first.
  const queue = [...jobs("leagueOdds", LEAGUE_SWAPS), ...jobs("odds", LINKED_SWAPS)];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const odds = await inProcess({ ...job, input, sim });
      Object.assign(file[job.kind], { [job.swaps]: odds });
      console.log(`${job.kind === "odds" ? "Linked Conferences" : "National Leagues"}, ${job.swaps} up / ${job.swaps} down: ${SIM.runs} runs`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, worker));
  writeFileSync(new URL("../lib/promotion/simulation.json", import.meta.url), `${JSON.stringify(file)}\n`);
  console.log(`Wrote seasons ${Object.keys(sim).join(", ")}`);
}

if (process.argv.includes("--job")) process.once("message", (m) => process.send!(play(m as Message), () => process.exit(0)));
else
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
