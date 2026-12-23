// Usage: npm run promotion-table -- [--season 2026] [--swaps 6]
// Prints one season of the National Leagues replay plus all-time notes. Read-only, no API calls.

import { createAdminDb } from "../lib/ingest/db";
import { loadPsiSeason } from "../lib/playoff-models/psi/load";
import { DEFAULT_SWAPS, FROZEN_SEASONS, LEAGUE_NAMES, MAX_SWAPS, MIN_SWAPS, START_SEASON } from "../lib/promotion/config";
import { replay, type DivisionRow } from "../lib/promotion/engine";
import { loadSeasonInput, loadStartRatings } from "../lib/promotion/load";

const USAGE = `Usage: npm run promotion-table -- [--season 2026] [--swaps ${MIN_SWAPS}-${MAX_SWAPS}]`;

function arg(name: string): number | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const n = Number(process.argv[i + 1]);
  if (!Number.isInteger(n)) throw new Error(USAGE);
  return n;
}

async function main() {
  const db = createAdminDb();
  const swaps = arg("swaps") ?? DEFAULT_SWAPS;
  if (swaps < MIN_SWAPS || swaps > MAX_SWAPS) throw new Error(USAGE);
  const { data, error } = await db.from("team_seasons").select("season").order("season", { ascending: false }).limit(1);
  if (error) throw new Error(`team_seasons: ${error.message}`);
  const newest = (data as { season: number }[])[0].season;
  const years = Array.from({ length: newest - START_SEASON + 1 }, (_, i) => START_SEASON + i).filter((y) => !FROZEN_SEASONS.includes(y));

  const [start, ...loaded] = await Promise.all([
    loadStartRatings(db),
    ...years.map(async (y) => {
      const { fbs, games, teams } = await loadPsiSeason(db, y);
      return { input: await loadSeasonInput(db, y, fbs, games), teams };
    }),
  ]);
  const teams = loaded[0].teams;
  const name = (id: number) => teams.get(id)?.name ?? `#${id}`;
  const cfbdId = Object.fromEntries([...teams.values()].map((t) => [t.id, t.cfbd_id]));
  const result = replay({ start, seasons: loaded.map((l) => l.input).filter((s) => s !== null), cfbdId }, { swaps });

  const last = result.seasons[result.seasons.length - 1];
  const season = arg("season") ?? last.season;
  const shown = result.seasons.find((s) => s.season === season);
  if (!shown) throw new Error(`No table for ${season}. Seasons: ${result.seasons.map((s) => s.season).join(", ")}`);

  const rec = (r: DivisionRow) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}`;
  console.log(`${season} through week ${shown.week}${shown.final ? "" : " (season in progress)"}, ${swaps} up / ${swaps} down`);
  shown.divisions.forEach((rows, d) => {
    console.log(`\n${LEAGUE_NAMES[d]} (${rows.length})`);
    for (const r of rows) {
      const mark = r.move === "up" ? "UP  " : r.move === "down" ? "DOWN" : "    ";
      console.log(`${mark} ${String(r.finish).padStart(2)} ${name(r.teamId).padEnd(24)} ${rec(r).padEnd(6)} résumé #${r.nationalRank}${r.arrival ? `  (${r.arrival})` : ""}`);
    }
  });

  const histories = [...result.history];
  const top = histories.filter(([, h]) => h.some((r) => r.division === 0));
  const always = histories.filter(([, h]) => h.length === result.seasons.length && h.every((r) => r.division === 0));
  let promoted = 0;
  let straightBack = 0;
  for (const [, h] of histories)
    for (const r of h) {
      if (r.arrival !== "promoted") continue;
      promoted++;
      if (r.move === "down") straightBack++;
    }
  console.log(`\n${top.length} teams have played in the ${LEAGUE_NAMES[0]}; always there: ${always.map(([id]) => name(id)).join(", ")}`);
  console.log(`${Math.round((straightBack / promoted) * 100)}% of promoted teams went straight back down`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
