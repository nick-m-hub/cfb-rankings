// Usage: npm run fcs-field -- --season 2026 [--week 14] [--min-wins 7] [--flight 400] [--results 0.5]
// Prints the FCS Selection Playoff field for a season. Read-only, no API calls.

import { createAdminDb } from "../lib/ingest/db";
import { FCS_DEFAULTS, METRICS, SEEDS, type FcsConfig } from "../lib/playoff-models/fcs/config";
import { loadModelRanks } from "../lib/playoff-models/fcs/load";
import locationsJson from "../lib/playoff-models/fcs/locations.json";
import type { LatLon } from "../lib/playoff-models/fcs/pairing";
import { championOverrides, regularWeeks, runFcsPlayoff } from "../lib/playoff-models/fcs/run";
import { loadResumeScores, loadResumeWeeks } from "../lib/playoff-models/pairwise/load";
import { loadPsiSeason } from "../lib/playoff-models/psi/load";

const USAGE = "Usage: npm run fcs-field -- --season 2026 [--week 14] [--min-wins 7] [--flight 400] [--results 0.5]";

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
  const [resume, { bestNoPriorRank }] = await Promise.all([loadResumeScores(db, season, week, fbsIds), loadModelRanks(db, season, week)]);
  const config: FcsConfig = {
    ...FCS_DEFAULTS,
    minFbsWins: arg("min-wins") ?? FCS_DEFAULTS.minFbsWins,
    flightMiles: arg("flight") ?? FCS_DEFAULTS.flightMiles,
    resultsWeight: arg("results") ?? FCS_DEFAULTS.resultsWeight,
  };
  const loc = locationsJson as Record<string, number[]>;
  const locations = new Map<number, LatLon>();
  for (const id of fbsIds) {
    const c = teams.get(id)?.cfbd_id;
    const l = c != null ? loc[String(c)] : undefined;
    if (l) locations.set(id, [l[0], l[1]]);
    else console.warn(`no stadium location: ${teams.get(id)?.name ?? id} (run npm run sync-locations)`);
  }
  const cfbdIds = new Map([...teams.values()].map((t) => [t.id, t.cfbd_id]));
  const teamIdByCfbd = new Map([...teams.values()].filter((t) => t.cfbd_id !== null).map((t) => [t.cfbd_id!, t.id]));
  const t0 = performance.now();
  const out = runFcsPlayoff({
    games,
    fbs,
    week,
    lastRegularWeek: weeks[weeks.length - 1],
    resume,
    bestNoPriorRank,
    cfbdIds,
    locations,
    config,
    overrides: championOverrides(season, teamIdByCfbd),
  });
  const ms = performance.now() - t0;
  const name = (id: number) => teams.get(id)?.name ?? `#${id}`;
  const { panel, selection, pairing, seededPairing, roundTwoFlags } = out;
  const row = new Map(panel.rows.map((r) => [r.teamId, r]));
  const conf = (id: number) => selection.conference.get(id) ?? "Independent";

  console.log(
    `${season} through week ${week} (last regular week ${weeks[weeks.length - 1]}); ${config.minFbsWins} FBS wins, flights over ${config.flightMiles} mi, results weight ${config.resultsWeight}; ${ms.toFixed(0)} ms`,
  );
  console.log("\nChampions (committee order):");
  for (const c of [...selection.champions].sort((a, b) => (row.get(a.teamId)?.rank ?? 999) - (row.get(b.teamId)?.rank ?? 999))) {
    console.log(`  ${c.conference.padEnd(20)} ${name(c.teamId).padEnd(22)} by ${c.by.padEnd(10)} #${row.get(c.teamId)?.rank ?? "—"}`);
  }
  console.log(`\nField (avg rank; ${METRICS.join(" / ")}):`);
  for (const id of selection.field) {
    const r = row.get(id)!;
    const s = selection.seed.get(id)!;
    const bid = selection.bid.get(id)!;
    console.log(
      `  ${s <= SEEDS ? String(s).padStart(2) : " U"}. ${name(id).padEnd(20)} ${bid === "champion" ? "CH" : bid === "at-large" ? "  " : "6W"}  ${`${r.wins}-${r.losses}`.padEnd(5)} FBS W ${String(r.fbsWins).padEnd(2)} ${conf(id).padEnd(18)} avg ${r.score!.toFixed(2).padStart(6)}  ${METRICS.map((m) => String(r.ranks[m] ?? "—").padStart(3)).join(" ")}  #${r.rank}`,
    );
  }
  console.log(`\nLast in:   ${selection.lastIn.map((id) => `${name(id)} (#${row.get(id)!.rank})`).join(", ")}`);
  console.log(`First out: ${selection.firstOut.map((id) => `${name(id)} (#${row.get(id)!.rank})`).join(", ")}`);
  console.log(`Kept out by the win minimum: ${selection.keptOut.map((id) => `${name(id)} (#${row.get(id)!.rank}, ${row.get(id)!.fbsWins} FBS W)`).join(", ") || "none"}`);

  if (pairing && seededPairing) {
    const team = (seed: number) => `${seed} ${name(selection.field[seed - 1])}`;
    console.log(`\nRound 1 (${pairing.flights} flights, ${Math.round(pairing.totalMiles)} mi; by seed: ${seededPairing.flights} flights, ${Math.round(seededPairing.totalMiles)} mi):`);
    for (const g of pairing.games) {
      const notes = [g.sameConference && !g.conferenceClash && "same conf, didn't meet", g.conferenceClash && "CONFERENCE REMATCH", g.rematch && "rematch"].filter(Boolean);
      console.log(`  ${team(g.host).padEnd(26)} v ${team(g.visitor).padEnd(26)} ${String(Math.round(g.miles ?? NaN)).padStart(5)} mi ${g.flight ? "FLIGHT" : "bus   "} ${notes.join(", ")}`);
    }
    if (roundTwoFlags.length) console.log(`Possible round-2 conference games: ${roundTwoFlags.map((f) => `${team(f.seed)} v ${team(f.opponent)}`).join("; ")}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
