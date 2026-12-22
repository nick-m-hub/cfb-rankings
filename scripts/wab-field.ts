// Usage: npm run wab-field -- --season 2026 [--week 14] [--teams 28] [--champions 6] [--mean] [--no-avoid]
// Prints the Bubble Playoff field (WAB selects, a ratings panel seeds) for a season. Read-only, no API calls.

import { createAdminDb } from "../lib/ingest/db";
import type { PanelModel } from "../lib/playoff-models/psi/config";
import { loadPsiRatings, loadPsiSeason } from "../lib/playoff-models/psi/load";
import { championOverrides } from "../lib/playoff-models/shared/select";
import { armyNavyDate, selectionWeeks } from "../lib/playoff-models/wab/army-navy";
import { ARMY_CFBD_ID, NAVY_CFBD_ID, WAB_DEFAULTS, type WabConfig } from "../lib/playoff-models/wab/config";
import { loadWab } from "../lib/playoff-models/wab/load";
import { runWabPlayoff } from "../lib/playoff-models/wab/run";

const USAGE = "Usage: npm run wab-field -- --season 2026 [--week 14] [--teams 28] [--champions 6] [--mean] [--no-avoid]";

function arg(name: string): number | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const n = Number(process.argv[i + 1]);
  if (!Number.isInteger(n)) throw new Error(USAGE);
  return n;
}

async function main() {
  const db = createAdminDb();
  const season = arg("season");
  const teamsArg = arg("teams") ?? WAB_DEFAULTS.fieldSize;
  if (season === undefined || (teamsArg !== 24 && teamsArg !== 28)) throw new Error(USAGE);
  const { fbs, games, teams } = await loadPsiSeason(db, season);
  const byCfbd = new Map([...teams.values()].filter((t) => t.cfbd_id !== null).map((t) => [t.cfbd_id!, t.id]));
  const weeks = selectionWeeks(games, byCfbd.get(ARMY_CFBD_ID), byCfbd.get(NAVY_CFBD_ID));
  const lastRegularWeek = weeks[weeks.length - 1];
  const week = arg("week") ?? lastRegularWeek;
  const fbsIds = new Set(fbs.map(([id]) => id));
  const [{ wab }, { ratings }] = await Promise.all([loadWab(db, season, week, fbsIds), loadPsiRatings(db, season, week, fbsIds)]);
  const config: WabConfig = {
    fieldSize: teamsArg,
    championBids: arg("champions") ?? WAB_DEFAULTS.championBids,
    seedBy: process.argv.includes("--mean") ? "mean" : "median",
    avoidConference: !process.argv.includes("--no-avoid"),
  };
  const out = runWabPlayoff({
    games,
    fbs,
    week,
    lastRegularWeek,
    wab,
    ratings: new Map(Object.entries(ratings).map(([m, r]) => [m as PanelModel, new Map(Object.entries(r).map(([id, v]) => [Number(id), v]))])),
    config,
    overrides: championOverrides(season, byCfbd),
  });
  const { selection, lines, playIn, bracket, power } = out;
  const row = new Map(out.rows.map((r) => [r.teamId, r]));
  const name = (id: number) => teams.get(id)?.name ?? `#${id}`;
  const conf = (id: number) => selection.conference.get(id) ?? "Independent";
  const line = (id: number) => {
    const r = row.get(id)!;
    return `${name(id).padEnd(20)} ${selection.championBids.has(id) ? "CH" : "  "}  ${`${r.wins}-${r.losses}`.padEnd(5)} ${conf(id).padEnd(18)} WAB ${r.wab.toFixed(2).padStart(6)} (#${r.wabRank})  power z ${r.powerZ?.toFixed(2) ?? "—"} (#${r.powerRank ?? "—"})`;
  };

  console.log(`${season} through week ${week} (field set after week ${lastRegularWeek}); ${config.fieldSize} teams, ${config.championBids} champion bids, seeds by ${config.seedBy} of ${power.models.join(", ")}`);
  if (!bracket) return console.log(`Only ${selection.field.length} teams rated; no bracket.`);
  console.log("\nField:");
  lines.forEach((ids, i) => ids.forEach((id, k) => console.log(`  ${k === 0 ? String(i + 1).padStart(2) + "." : "  v"} ${line(id)}`)));
  if (playIn.length) {
    console.log(`\nPlay-in (${armyNavyDate(season).toISOString().slice(0, 10)}, better WAB hosts):`);
    for (const g of playIn) console.log(`  line ${g.seed}: ${name(g.visitor)} at ${name(g.host)}${g.sameConference ? "  [SAME CONFERENCE]" : ""}`);
  }
  const label = (seed: number) => `${seed} ${lines[seed - 1].map(name).join("/")}`;
  console.log("\nRound 1 (at the higher seed):");
  for (const g of bracket.firstRound) console.log(`  ${label(g.visitor)} at ${label(g.host)}${g.swapped ? `  [swapped into the ${g.host}v${g.slot} slot]` : ""}${g.sameConference ? "  [possible conference game]" : ""}`);
  console.log(`\nFirst out: ${selection.firstOut.map((id) => `${name(id)} (WAB ${row.get(id)!.wab.toFixed(2)})`).join(", ")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
