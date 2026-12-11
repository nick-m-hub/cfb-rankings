import assert from "node:assert/strict";
import { test } from "node:test";
import type { CGame } from "../../coefficient/engine";
import fixture from "../psi/fixtures/2025-regular.json";
import { FCS_DEFAULTS, FIELD_SIZE } from "./config";
import { computePanel, eligibility, rankValues, winsNeeded } from "./engine";
import locationsJson from "./locations.json";
import { fcsBracket, miles, pairFirstRound, roundTwoConferenceFlags, type LatLon, type PairingTeam } from "./pairing";
import { runFcsPlayoff } from "./run";

test("rankValues: ties share the better rank", () => {
  const r = rankValues(new Map([[1, 5], [2, 9], [3, 5], [4, 1]]));
  assert.deepEqual([...r].sort((a, b) => a[0] - b[0]), [[1, 2], [2, 1], [3, 2], [4, 4]]);
});

test("miles: known distances", () => {
  // Ann Arbor to Columbus, about 160 miles.
  const d = miles([42.2658, -83.7487], [40.0017, -83.0197]);
  assert.ok(d > 150 && d < 170, String(d));
  assert.equal(miles([30, -90], [30, -90]), 0);
});

test("eligibility: FBS wins only, prorated before the season ends", () => {
  assert.equal(winsNeeded(7, 12, false), 7);
  assert.equal(winsNeeded(7, 6, false), 3.5);
  assert.equal(winsNeeded(7, 6, true), 7);
  const row = (fbsWins: number, wins: number, losses: number) => ({ fbsWins, wins, losses, ties: 0 });
  assert.equal(eligibility(row(7, 8, 4), 7, true), "eligible");
  // 7–5 with one FCS win: six FBS wins, one short.
  assert.equal(eligibility(row(6, 7, 5), 7, true), "fallback");
  assert.equal(eligibility(row(5, 7, 5), 7, true), "ineligible");
  // Mid-season: 4 FBS wins in 6 games is on pace (3.5 needed).
  assert.equal(eligibility(row(4, 5, 1), 7, false), "eligible");
  assert.equal(eligibility(row(3, 4, 2), 7, false), "fallback");
});

test("panel: rated teams average their four ranks; FCS wins don't count as FBS wins", () => {
  // 1 > 2 > 3 > 4 in a round robin, plus team 1 beats FCS team 99.
  const games: CGame[] = [];
  const ids = [1, 2, 3, 4];
  let w = 1;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) games.push({ s: 2025, w: w++, h: ids[i], a: ids[j], hp: 30, ap: 10, n: 1 });
  games.push({ s: 2025, w: w++, h: 1, a: 99, hp: 50, ap: 0 });
  const resume = new Map([[1, 4], [2, 3], [3, 2], [4, 1]]);
  const best = new Map([[1, 1], [2, 2], [3, 3], [4, 4]]);
  const p = computePanel({ games, fbsIds: ids, resume, bestNoPriorRank: best, cfbdIds: new Map(), config: { ...FCS_DEFAULTS, benchmarkRank: 2 } });
  assert.deepEqual(p.rows.map((r) => r.teamId), [1, 2, 3, 4]);
  const one = p.rows[0];
  assert.equal(one.fbsWins, 3);
  assert.equal(one.fcsWins, 1);
  assert.equal(one.score, 1);
});

// Toy pairing maps: hosts and visitors on a line (1 degree of longitude at the equator ≈ 69 miles).
const at = (lon: number): LatLon => [0, lon];
const team = (seed: number, lon: number, conference: string | null = null): PairingTeam => ({ seed, conference, location: at(lon) });

/** Brute force over every assignment with the same objective, for checking the search. */
function bruteForce(hosts: PairingTeam[], visitors: PairingTeam[], met: (a: number, b: number) => boolean, flightMiles: number) {
  const perms = (xs: number[]): number[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
  let best: number[] | null = null;
  for (const p of perms(visitors.map((_, i) => i))) {
    const cost = [0, 0, 0, 0];
    p.forEach((j, i) => {
      const h = hosts[i];
      const v = visitors[j];
      const d = miles(h.location!, v.location!);
      const same = h.conference !== null && h.conference === v.conference;
      cost[0] += same && met(h.seed, v.seed) ? 1 : 0;
      cost[1] += d > flightMiles ? 1 : 0;
      cost[2] += met(h.seed, v.seed) && !same ? 1 : 0;
      cost[3] += d;
    });
    const k = best ? cost.findIndex((c, i) => Math.abs(c - best![i]) > 1e-6) : -1;
    if (!best || (k >= 0 && cost[k] < best[k])) best = cost;
  }
  return best!;
}

test("pairing matches brute force on random maps", () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let trial = 0; trial < 20; trial++) {
    const confs = ["A", "B", "C", null];
    const hosts = [9, 10, 11, 12, 13, 14].map((s) => team(s, rand() * 20, confs[Math.floor(rand() * 4)]));
    const visitors = [15, 16, 17, 18, 19, 20].map((s) => team(s, rand() * 20, confs[Math.floor(rand() * 4)]));
    const metPairs = new Set<string>();
    for (const h of hosts) for (const v of visitors) if (rand() < 0.2) metPairs.add(`${h.seed}:${v.seed}`);
    const met = (a: number, b: number) => metPairs.has(`${a}:${b}`) || metPairs.has(`${b}:${a}`);
    const p = pairFirstRound({ hosts, visitors, met, flightMiles: 400 });
    const expect = bruteForce(hosts, visitors, met, 400);
    const got = [
      p.games.filter((g) => g.conferenceClash).length,
      p.flights,
      p.games.filter((g) => g.rematch).length,
      p.totalMiles,
    ];
    assert.deepEqual(got.slice(0, 3), expect.slice(0, 3), `trial ${trial}`);
    assert.ok(Math.abs(got[3] - expect[3]) < 1e-6, `trial ${trial} miles`);
  }
});

test("pairing: flights beat miles", () => {
  // Host 9 at 0 and host 10 at 10; visitors at 5.5 and 14.
  // Seeded-by-distance greed would send 5.5 → 9 (380 mi, bus) and 14 → 10 (276 mi, bus): 0 flights.
  // The alternative 14 → 9 (966 mi) is a flight, so it must lose even though nothing else forbids it.
  const p = pairFirstRound({ hosts: [team(9, 0), team(10, 10)], visitors: [team(11, 5.5), team(12, 14)], met: () => false, flightMiles: 400 });
  assert.equal(p.flights, 0);
  assert.deepEqual(p.games.map((g) => [g.host, g.visitor]), [[9, 11], [10, 12]]);
});

test("pairing: conference mates who met can't pair; ones who didn't can", () => {
  const hosts = [team(9, 0, "A"), team(10, 30, "B")];
  const visitors = [team(11, 0.5, "A"), team(12, 30.5, "B")];
  const metAll = pairFirstRound({ hosts, visitors, met: () => true, flightMiles: 400 });
  // Both nearby games are conference rematches, so the far (flight) pairing is forced.
  assert.deepEqual(metAll.games.map((g) => [g.host, g.visitor]), [[9, 12], [10, 11]]);
  assert.equal(metAll.flights, 2);
  const metNone = pairFirstRound({ hosts, visitors, met: () => false, flightMiles: 400 });
  assert.deepEqual(metNone.games.map((g) => [g.host, g.visitor]), [[9, 11], [10, 12]]);
  assert.ok(metNone.games.every((g) => g.sameConference && !g.conferenceClash));
});

test("pairing: a non-conference rematch is avoided only when it adds no flight", () => {
  const met = (a: number, b: number) => (a === 9 && b === 11) || (a === 11 && b === 9);
  // Both visitors within bus range of host 9: avoid the rematch.
  const close = pairFirstRound({ hosts: [team(9, 0), team(10, 2)], visitors: [team(11, 0.1), team(12, 1)], met, flightMiles: 400 });
  assert.deepEqual(close.games.map((g) => [g.host, g.visitor]), [[9, 12], [10, 11]]);
  // Avoiding it would need a flight: keep the rematch.
  const far = pairFirstRound({ hosts: [team(9, 0), team(10, 20)], visitors: [team(11, 0.1), team(12, 20.1)], met, flightMiles: 400 });
  assert.deepEqual(far.games.map((g) => [g.host, g.visitor]), [[9, 11], [10, 12]]);
  assert.ok(far.games[0].rematch);
});

test("bracket: round 2 fixed by seed, conference flags", () => {
  const hosts = [9, 10, 11, 12, 13, 14, 15, 16].map((s) => team(s, s));
  const visitors = [17, 18, 19, 20, 21, 22, 23, 24].map((s) => team(s, 41 - s));
  const p = pairFirstRound({ hosts, visitors, met: () => false, flightMiles: 400 });
  const b = fcsBracket(p, 16, 8);
  assert.deepEqual(b.slots.slice(0, 4), [{ seed: 1 }, { host: 16 }, { seed: 8 }, { host: 9 }]);
  // Seed 1 and the 16-seed's game share a conference.
  const conf = (s: number) => (s === 1 || s === 16 ? "X" : null);
  assert.deepEqual(roundTwoConferenceFlags(b, conf), [{ seed: 1, opponent: 16 }]);
});

test("2025 final week: every champion in, at-large teams have 7 FBS wins, 16 seeds, 8 round-1 games", () => {
  const fbs = fixture.fbs as [number, string | null][];
  const games: CGame[] = (fixture.games as number[][]).map(([w, h, a, hp, ap, n]) => ({ s: 2025, w, h, a, hp, ap, ...(n ? { n: 1 as const } : {}) }));
  const lastWeek = Math.max(...games.map((g) => g.w));
  // Stand-in model inputs: win % for résumé, team id order for the no-prior rank. Locations: real stadiums by
  // position in the JSON (the fixture has no CFBD ids), which is enough to exercise the pairing.
  const fbsIds = fbs.map(([id]) => id);
  const pct = new Map(fbsIds.map((id) => {
    const mine = games.filter((g) => g.h === id || g.a === id);
    const wins = mine.filter((g) => (g.h === id ? g.hp > g.ap : g.ap > g.hp)).length;
    return [id, wins / Math.max(1, mine.length)];
  }));
  const coords = Object.values(locationsJson as Record<string, number[]>);
  const locations = new Map(fbsIds.map((id, i) => [id, [coords[i % coords.length][0], coords[i % coords.length][1]] as LatLon]));
  const out = runFcsPlayoff({
    games,
    fbs,
    week: lastWeek,
    lastRegularWeek: lastWeek,
    resume: pct,
    bestNoPriorRank: new Map([...fbsIds].sort((a, b) => a - b).map((id, i) => [id, i + 1])),
    cfbdIds: new Map(),
    locations,
  });
  const s = out.selection;
  assert.equal(s.field.length, FIELD_SIZE);
  assert.equal(s.champions.length, 9);
  for (const c of s.champions) assert.equal(s.bid.get(c.teamId), "champion");
  const rows = new Map(out.panel.rows.map((r) => [r.teamId, r]));
  for (const id of s.field) if (s.bid.get(id) === "at-large") assert.ok(rows.get(id)!.fbsWins >= 7);
  assert.equal(out.pairing!.games.length, 8);
  assert.deepEqual(out.pairing!.games.map((g) => g.visitor).sort((a, b) => a - b), [17, 18, 19, 20, 21, 22, 23, 24]);
  assert.ok(out.pairing!.games.every((g) => !g.conferenceClash));
  assert.ok(out.pairing!.flights <= out.seededPairing!.flights);
});
