// Usage: npm run basketball-field -- --season 2026 [--week 14] [--plain] [--dump fixture.json]
// Prints the Selection Sunday Playoff field and bracket for a season. Read-only, no API calls.

import { writeFileSync } from "node:fs";
import { createAdminDb } from "../lib/ingest/db";
import { meetings } from "../lib/playoff-models/basketball/util";
import { lineOf } from "../lib/playoff-models/basketball/bracketing";
import { BASKETBALL_DEFAULTS, METRICS, REGIONS, type BasketballConfig } from "../lib/playoff-models/basketball/config";
import { loadBestRanks } from "../lib/playoff-models/basketball/load";
import { championOverrides, regularWeeks, runBasketballPlayoff } from "../lib/playoff-models/basketball/run";
import { loadResumeScores, loadResumeWeeks } from "../lib/playoff-models/pairwise/load";
import { loadPsiSeason } from "../lib/playoff-models/psi/load";

const USAGE = "Usage: npm run basketball-field -- --season 2026 [--week 14] [--plain] [--dump fixture.json]";

function arg(name: string): number | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const n = Number(process.argv[i + 1]);
  if (!Number.isFinite(n)) throw new Error(USAGE);
  return n;
}

async function main() {
  const db = createAdminDb();
  const season = arg("season");
  if (season === undefined) throw new Error(USAGE);
  const { fbs, games, teams } = await loadPsiSeason(db, season);
  const stored = new Set(await loadResumeWeeks(db, season));
  const weeks = regularWeeks(games);
  const offered = weeks.filter((w) => stored.has(w));
  const week = arg("week") ?? offered[offered.length - 1];
  if (!stored.has(week)) throw new Error(`No résumé scores stored for ${season} week ${week}. Weeks: ${offered.join(", ")}`);
  const fbsIds = new Set(fbs.map(([id]) => id));
  const [resume, bestRank] = await Promise.all([loadResumeScores(db, season, week, fbsIds), loadBestRanks(db, season, week)]);
  const config: BasketballConfig = { ...BASKETBALL_DEFAULTS, fieldMode: process.argv.includes("--plain") ? "plain" : "first-four" };
  const cfbdIds = new Map([...teams.values()].map((t) => [t.id, t.cfbd_id]));
  const teamIdByCfbd = new Map([...teams.values()].filter((t) => t.cfbd_id !== null).map((t) => [t.cfbd_id!, t.id]));
  const t0 = performance.now();
  const out = runBasketballPlayoff({
    games,
    fbs,
    week,
    lastRegularWeek: weeks[weeks.length - 1],
    resume,
    bestRank,
    cfbdIds,
    config,
    overrides: championOverrides(season, teamIdByCfbd),
  });
  const ms = performance.now() - t0;
  const dump = process.argv.indexOf("--dump");
  if (dump !== -1) {
    // Bracketing test fixture: the 24 entries, each field team's conference and meetings between field teams.
    const field = out.selection.field;
    const met = meetings(games.filter((g) => !g.post && g.w <= week));
    const pairs: [number, number, number][] = [];
    for (const a of field) for (const b of field) if (a < b && met(a, b) > 0) pairs.push([a, b, met(a, b)]);
    const fixture = { season, week, entries: out.selection.entries, conference: Object.fromEntries(field.map((id) => [id, out.selection.conference.get(id) ?? null])), meetings: pairs };
    writeFileSync(process.argv[dump + 1], JSON.stringify(fixture) + "\n");
  }
  const name = (id: number) => teams.get(id)?.name ?? `#${id}`;
  const { sheet, selection, bracket } = out;
  const row = new Map(sheet.rows.map((r) => [r.teamId, r]));
  const conf = (id: number) => selection.conference.get(id) ?? "Independent";
  const q = (id: number) => row.get(id)!.quadrants.map((x) => `${x.w}-${x.l}`).join(" ");

  console.log(`${season} through week ${week} (last regular week ${weeks[weeks.length - 1]}); ${config.fieldMode}; ${ms.toFixed(0)} ms`);
  console.log(`Quadrant cutoffs (NET rank): home ${sheet.cutoffs.home.join("/")}, neutral ${sheet.cutoffs.neutral.join("/")}, away ${sheet.cutoffs.away.join("/")}`);
  console.log(`\nSeed list (score; NET; ${METRICS.join(" / ")}; Q1 Q2 Q3 Q4):`);
  for (const [i, id] of selection.field.entries()) {
    const r = row.get(id)!;
    const ff = selection.firstFour.find((g) => g.teams.includes(id));
    console.log(
      `  ${String(i + 1).padStart(2)}. ${name(id).padEnd(20)} ${selection.bid.get(id) === "champion" ? "CH" : "  "} ${ff ? "FF" : "  "} ${`${r.wins}-${r.losses}`.padEnd(5)} ${conf(id).padEnd(18)} ${r.score!.toFixed(1).padStart(5)}  NET ${String(r.netRank).padStart(3)}  ${METRICS.map((m) => String(r.ranks[m] ?? "—").padStart(3)).join(" ")}  ${q(id)}`,
    );
  }
  console.log(`\nLast in:   ${selection.lastIn.map((id) => `${name(id)} (#${row.get(id)!.rank})`).join(", ")}`);
  console.log(`First out: ${selection.firstOut.map((id) => `${name(id)} (#${row.get(id)!.rank})`).join(", ")}`);
  if (selection.firstFour.length) {
    console.log("\nFirst Four:");
    for (const g of selection.firstFour) console.log(`  ${g.kind.padEnd(9)} ${name(g.teams[0])} v ${name(g.teams[1])} → entry ${g.seed} (line ${lineOf(g.seed)})`);
  }
  if (bracket) {
    const entry = new Map(selection.entries.map((e) => [e.seed, e]));
    const label = (s: number) => entry.get(s)!.teams.map(name).join(" / ");
    for (const [r, region] of bracket.regions.entries()) {
      console.log(`\n${REGIONS[r]}:`);
      region.forEach((s, l) => console.log(`  ${l + 1}  ${label(s).padEnd(36)} (#${s}${bracket.moved.includes(s) ? ", moved" : ""})`));
    }
    console.log(`\nSemifinals: ${bracket.semis.map(([a, b]) => `${REGIONS[a]} v ${REGIONS[b]}`).join("; ")}`);
    if (bracket.conflicts.length) console.log(`Conflicts: ${bracket.conflicts.map((c) => `${c.kind} ${label(c.a)} / ${label(c.b)}`).join("; ")}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
