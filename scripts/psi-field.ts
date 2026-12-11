// Usage: npm run psi-field -- --season 2026 [--week 14] [--resume 0.6] [--benchmark 24] [--no-avoid]
// Prints the PSI 24 ("No Committee") field for a season. Read-only, no API calls.

import { createAdminDb } from "../lib/ingest/db";
import { PSI_DEFAULTS, type PanelModel, type PsiConfig } from "../lib/playoff-models/psi/config";
import { loadPsiCoverage, loadPsiRatings, loadPsiSeason } from "../lib/playoff-models/psi/load";
import { championOverrides, regularWeeks, runPsiPlayoff } from "../lib/playoff-models/psi/run";
import { quadrants } from "../lib/playoff-models/shared/bracket";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main() {
  const db = createAdminDb();
  const season = Number(arg("season"));
  if (!Number.isInteger(season)) throw new Error("Usage: npm run psi-field -- --season 2026 [--week 14]");
  const { fbs, games, teams } = await loadPsiSeason(db, season);
  const weeks = regularWeeks(games);
  const coverage = await loadPsiCoverage(db, season);
  const week = arg("week") ? Number(arg("week")) : weeks[weeks.length - 1];
  const fbsIds = new Set(fbs.map(([id]) => id));
  const { ratings } = await loadPsiRatings(db, season, week, fbsIds);
  const config: PsiConfig = {
    ...PSI_DEFAULTS,
    resumeWeight: arg("resume") ? Number(arg("resume")) : PSI_DEFAULTS.resumeWeight,
    avoidConference: !process.argv.includes("--no-avoid"),
    benchmarkRank: arg("benchmark") ? Number(arg("benchmark")) : PSI_DEFAULTS.benchmarkRank,
  };
  const cfbdIds = new Map(fbs.map(([id]) => [id, teams.get(id)?.cfbd_id ?? null]));
  const teamIdByCfbd = new Map([...teams.values()].filter((t) => t.cfbd_id !== null).map((t) => [t.cfbd_id!, t.id]));
  const t0 = performance.now();
  const out = runPsiPlayoff({
    games,
    fbs,
    week,
    lastRegularWeek: weeks[weeks.length - 1],
    ratings: new Map(Object.entries(ratings).map(([m, r]) => [m as PanelModel, new Map(Object.entries(r).map(([id, v]) => [Number(id), v]))])),
    cfbdIds,
    config,
    overrides: championOverrides(season, teamIdByCfbd),
  });
  const ms = performance.now() - t0;
  const name = (id: number) => teams.get(id)?.name ?? `#${id}`;
  const { psi, selection, bracket } = out;
  const row = new Map(psi.rows.map((r) => [r.teamId, r]));
  const conf = (id: number) => selection.conference.get(id) ?? "Independent";
  const f = (v: number | null, d = 2) => (v === null ? "—" : v.toFixed(d));

  console.log(`${season} through week ${week} (last regular week ${weeks[weeks.length - 1]}); résumé ${config.resumeWeight}, benchmark #${config.benchmarkRank}; ${ms.toFixed(0)} ms`);
  console.log(`CFBD models stored this week: ${(coverage.get(week) ?? []).join(", ") || "none"}`);
  console.log(`Panel used: ${psi.models.join(", ")}${psi.unavailable.length ? `; no data: ${psi.unavailable.join(", ")}` : ""}`);
  console.log(`Open SRS HFA ${psi.hfa.toFixed(2)}, FCS node ${f(psi.fcsRating)}, benchmark (#${config.benchmarkRank} power_pts) ${f(psi.benchmark)}`);
  if (psi.partialPower.length) console.log(`Power from fewer models: ${psi.partialPower.map((id) => `${name(id)} (missing ${row.get(id)!.power.missing.join(", ")})`).join("; ")}`);

  console.log("\nChampions (PSI order):");
  for (const c of [...selection.champions].sort((a, b) => (row.get(a.teamId)?.rank ?? 999) - (row.get(b.teamId)?.rank ?? 999))) {
    console.log(`  ${c.conference.padEnd(20)} ${name(c.teamId).padEnd(22)} by ${c.by.padEnd(10)} PSI #${row.get(c.teamId)?.rank ?? "—"}${selection.championBids.has(c.teamId) ? "  CHAMPION BID" : ""}`);
  }

  console.log("\nField:");
  for (const id of selection.field) {
    const r = row.get(id)!;
    const s = selection.seed.get(id)!;
    console.log(
      `  ${String(s).padStart(2)}. ${name(id).padEnd(20)} ${selection.championBids.has(id) ? "CH" : "  "}  PSI ${f(r.psi, 3).padStart(6)}  ${r.wins}-${r.losses}  ${conf(id).padEnd(18)} SOR ${r.sor?.toExponential(2)} (#${r.resumeRank})  power z ${f(r.power.powerZ)} (#${r.powerRank})  PSI #${r.rank}`,
    );
  }
  console.log(`\nLast in:   ${selection.lastIn.map((id) => `${name(id)} (#${row.get(id)!.rank})`).join(", ")}`);
  console.log(`First out: ${selection.firstOut.map((id) => `${name(id)} (#${row.get(id)!.rank})`).join(", ")}`);

  if (bracket) {
    const team = (seed: number) => `${seed} ${name(selection.field[seed - 1])}`;
    console.log("\nRound 1 (at the higher seed):");
    for (const g of bracket.firstRound) {
      console.log(`  ${team(g.host)} v ${team(g.visitor)}${g.swapped ? `  [swapped into the ${g.host}v${g.slot} slot]` : ""}${g.sameConference ? "  [SAME CONFERENCE, no valid swap]" : ""}`);
    }
    console.log("\nQuadrants:");
    for (const q of quadrants(bracket.slots)) {
      console.log("  " + q.map((s) => ("seed" in s ? team(s.seed) : `W(${s.host}/${bracket.firstRound.find((g) => g.host === s.host)!.visitor})`)).join("  |  "));
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
