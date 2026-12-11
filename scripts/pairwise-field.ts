// Usage: npm run pairwise-field -- --season 2026 [--week 14] [--h2h 2] [--min-common 2] [--quality 40] [--min-quality 2]
// Prints the Pairwise Playoff field for a season. Read-only, no API calls.

import { createAdminDb } from "../lib/ingest/db";
import { PAIRWISE_DEFAULTS, type PairwiseConfig } from "../lib/playoff-models/pairwise/config";
import { findCycles } from "../lib/playoff-models/pairwise/engine";
import { loadResumeScores, loadResumeWeeks } from "../lib/playoff-models/pairwise/load";
import { championOverrides, regularWeeks, runPairwisePlayoff } from "../lib/playoff-models/pairwise/run";
import { loadPsiSeason } from "../lib/playoff-models/psi/load";
import { quadrants } from "../lib/playoff-models/shared/bracket";

function arg(name: string): number | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const n = Number(process.argv[i + 1]);
  if (!Number.isFinite(n)) throw new Error("Usage: npm run pairwise-field -- --season 2026 [--week 14] [--h2h 2] [--min-common 2] [--quality 40] [--min-quality 2]");
  return n;
}

async function main() {
  const db = createAdminDb();
  const season = arg("season");
  if (season === undefined) throw new Error("Usage: npm run pairwise-field -- --season 2026 [--week 14]");
  const { fbs, games, teams } = await loadPsiSeason(db, season);
  const stored = new Set(await loadResumeWeeks(db, season));
  const weeks = regularWeeks(games);
  const offered = weeks.filter((w) => stored.has(w));
  const week = arg("week") ?? offered[offered.length - 1];
  if (!stored.has(week)) throw new Error(`No résumé scores stored for ${season} week ${week}. Weeks: ${offered.join(", ")}`);
  const rating = await loadResumeScores(db, season, week, new Set(fbs.map(([id]) => id)));
  const config: PairwiseConfig = {
    ...PAIRWISE_DEFAULTS,
    h2hPoints: arg("h2h") ?? PAIRWISE_DEFAULTS.h2hPoints,
    minCommon: arg("min-common") ?? PAIRWISE_DEFAULTS.minCommon,
    minQuality: arg("min-quality") ?? PAIRWISE_DEFAULTS.minQuality,
    qualityN: arg("quality") ?? PAIRWISE_DEFAULTS.qualityN,
  };
  const teamIdByCfbd = new Map([...teams.values()].filter((t) => t.cfbd_id !== null).map((t) => [t.cfbd_id!, t.id]));
  const t0 = performance.now();
  const out = runPairwisePlayoff({ games, fbs, week, lastRegularWeek: weeks[weeks.length - 1], rating, config, overrides: championOverrides(season, teamIdByCfbd) });
  const ms = performance.now() - t0;
  const name = (id: number) => teams.get(id)?.name ?? `#${id}`;
  const { pairwise, selection, bracket } = out;
  const row = new Map(pairwise.rows.map((r) => [r.teamId, r]));
  const conf = (id: number) => selection.conference.get(id) ?? "Independent";
  const rec = (r: { wins: number; losses: number }) => `${r.wins}-${r.losses}`;

  console.log(
    `${season} through week ${week} (last regular week ${weeks[weeks.length - 1]}); h2h ${config.h2hPoints}, min common ${config.minCommon}, quality top ${pairwise.qualityN}; ${ms.toFixed(0)} ms`,
  );

  console.log("\nChampions (Pairwise order):");
  for (const c of [...selection.champions].sort((a, b) => (row.get(a.teamId)?.rank ?? 999) - (row.get(b.teamId)?.rank ?? 999))) {
    console.log(`  ${c.conference.padEnd(20)} ${name(c.teamId).padEnd(22)} by ${c.by.padEnd(10)} #${row.get(c.teamId)?.rank ?? "—"}${selection.championBids.has(c.teamId) ? "  CHAMPION BID" : ""}`);
  }

  console.log("\nField:");
  for (const id of selection.field) {
    const r = row.get(id)!;
    console.log(
      `  ${String(selection.seed.get(id)).padStart(2)}. ${name(id).padEnd(20)} ${selection.championBids.has(id) ? "CH" : "  "}  ${String(r.won).padStart(5)}-${String(r.lost).padEnd(5)} ${rec(r.record).padEnd(5)} ${conf(id).padEnd(18)} résumé #${String(r.ratingRank).padEnd(3)} quality ${rec(r.quality).padEnd(4)} h2h +${r.h2hWon}/−${r.h2hLost}`,
    );
  }
  console.log(`\nLast in:   ${selection.lastIn.map((id) => `${name(id)} (#${row.get(id)!.rank}, résumé #${row.get(id)!.ratingRank})`).join(", ")}`);
  console.log(`First out: ${selection.firstOut.map((id) => `${name(id)} (#${row.get(id)!.rank}, résumé #${row.get(id)!.ratingRank})`).join(", ")}`);

  const moved = pairwise.rows.filter((r) => r.ratingRank !== null && r.rank <= 30 && Math.abs(r.rank - r.ratingRank) >= 3);
  console.log(`\nTop 30 moved 3+ spots from résumé order: ${moved.map((r) => `${name(r.teamId)} ${r.ratingRank}→${r.rank}`).join(", ") || "none"}`);
  const cycles = findCycles(pairwise, 30, 5);
  console.log(`Cycles in the top 30: ${cycles.map((c) => [...c, c[0]].map(name).join(" > ")).join("; ") || "none"}`);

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
