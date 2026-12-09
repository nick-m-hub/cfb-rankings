import assert from "node:assert/strict";
import { test } from "node:test";
import type { CGame } from "../../coefficient/engine";
import { NPI_DEFAULTS, type NpiConfig } from "./config";
import { adjustedMargin, computeNpi, conferenceAdjustment, gameResult, npiWithExclusions } from "./engine";

/** Home team `h` scores `hp`, away `a` scores `ap`; `neutral` for a neutral site. */
const g = (w: number, h: number, hp: number, a: number, ap: number, neutral = false): CGame => ({ s: 2025, w, h, a, hp, ap, ...(neutral ? { n: 1 as const } : {}) });
// The hand-worked examples use the original scale 14 / result weight 0.65 (round numbers); the defaults are tuned.
const cfg = (over: Partial<NpiConfig> = {}): NpiConfig => ({ ...NPI_DEFAULTS, marginScale: 14, resultWeight: 0.65, conferenceWeight: 1, minWins: 0, winShare: 0, ...over });
const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

// tanh(1) = 0.7615941559557649, so a 14-point neutral win at scale 14 has result
// 0.5 + 0.5·0.761594 = 0.880797 and the loser 0.119203.
const WIN14 = 0.8807970779778823;
const LOSS14 = 0.11920292202211769;

test("adjusted margin: home gives back home field, away gains it, neutral unchanged", () => {
  assert.equal(adjustedMargin(10, "home", 2.5), 7.5);
  assert.equal(adjustedMargin(10, "away", 2.5), 12.5);
  assert.equal(adjustedMargin(10, "neutral", 2.5), 10);
  assert.equal(adjustedMargin(-3, "away", 2.5), -0.5);
  close(gameResult(14, 14), WIN14);
  close(gameResult(0, 14), 0.5);
});

test("site adjustments reach each game row", () => {
  // Team 1 wins 24-10 at home (adj 11.5); team 2 loses on the road (adj -14 + 2.5 = -11.5).
  const r = computeNpi([g(1, 1, 24, 2, 10), g(2, 3, 20, 4, 20, true)], new Set([1, 2, 3, 4]), cfg());
  const home = r.games.get(1)![0];
  const away = r.games.get(2)![0];
  assert.equal(home.site, "home");
  assert.equal(home.adjMargin, 11.5);
  assert.equal(away.site, "away");
  assert.equal(away.adjMargin, -11.5);
  close(home.result + away.result, 1);
  const tie = r.games.get(3)![0];
  assert.equal(tie.site, "neutral");
  assert.equal(tie.outcome, "T");
  assert.equal(tie.result, 0.5);
});

test("two teams, one neutral 14-point game: closed form", () => {
  // A = .65·WIN14 + .35·B and B = .65·LOSS14 + .35·A. Adding: A + B = 1. Subtracting:
  // A − B = .65·(WIN14 − LOSS14) / 1.35 = .65·0.761594 / 1.35 = 0.366693. So A = 0.683347, B = 0.316653.
  const r = computeNpi([g(1, 1, 21, 2, 7, true)], new Set([1, 2]), cfg());
  assert.ok(r.converged);
  const diff = (0.65 * (WIN14 - LOSS14)) / 1.35;
  close(r.npi.get(1)!, 0.5 + diff / 2);
  close(r.npi.get(2)!, 0.5 - diff / 2);
  close(r.npi.get(1)!, 0.683347, 1e-5);
});

test("four teams, first pass by hand", () => {
  // All neutral, 14-point margins. A(1) beats B(2) and C(3), loses to D(4). B beats C.
  // Pass 1 (every opponent at 0.5): win value = .65·WIN14 + .175 = 0.747518; loss = .65·LOSS14 + .175 = 0.252482.
  //   A: loss 0.252482, then wins 0.747518 (≥ 0.252482) and 0.747518 (≥ 0.5) → (0.252482 + 2·0.747518)/3 = 0.582506
  //   B: loss to A 0.252482, win over C 0.747518 → 0.5
  //   C: two losses → 0.252482.   D: one win → 0.747518.
  const games = [g(1, 1, 21, 2, 7, true), g(2, 1, 21, 3, 7, true), g(3, 4, 21, 1, 7, true), g(4, 2, 21, 3, 7, true)];
  const one = computeNpi(games, new Set([1, 2, 3, 4]), cfg({ maxPasses: 1 }));
  const win = 0.65 * WIN14 + 0.175;
  const loss = 0.65 * LOSS14 + 0.175;
  close(one.npi.get(1)!, (loss + 2 * win) / 3);
  close(one.npi.get(1)!, 0.582506, 1e-6);
  close(one.npi.get(2)!, 0.5);
  close(one.npi.get(3)!, loss);
  close(one.npi.get(4)!, win);
  assert.equal(one.passes, 1);

  // Full run: converges, and every team's NPI is the mean of its counted games at the final NPIs.
  const full = computeNpi(games, new Set([1, 2, 3, 4]), cfg());
  assert.ok(full.converged);
  assert.ok(full.passes > 1 && full.passes < 100);
  for (const [t, rows] of full.games) {
    const counted = rows.filter((x) => !x.excluded);
    close(full.npi.get(t)!, counted.reduce((s, x) => s + x.value, 0) / counted.length, 1e-5);
  }
  // Order is sensible: D (beat A) > A > B > C.
  const n = (t: number) => full.npi.get(t)!;
  assert.ok(n(4) > n(1) && n(1) > n(2) && n(2) > n(3));
});

test("FCS opponents count at a fixed NPI and are never rated", () => {
  // 1 beats FCS 99 by 14 at home; 2 loses to 1. 99 is not FBS.
  const r = computeNpi([g(1, 1, 24, 99, 10), g(2, 1, 21, 2, 7, true)], new Set([1, 2]), cfg({ fcsRating: 0.2 }));
  assert.equal(r.npi.has(99), false);
  assert.equal(r.games.has(99), false);
  const fcsGame = r.games.get(1)!.find((x) => x.opponent === 99)!;
  assert.equal(fcsGame.opponentFbs, false);
  assert.equal(fcsGame.opponentNpi, 0.2);
  close(fcsGame.value, 0.65 * gameResult(11.5, 14) + 0.35 * 0.2);
  // Changing the FCS rating changes only games against FCS teams.
  const r2 = computeNpi([g(1, 1, 24, 99, 10), g(2, 1, 21, 2, 7, true)], new Set([1, 2]), cfg({ fcsRating: 0.4 }));
  assert.equal(r2.games.get(1)!.find((x) => x.opponent === 99)!.opponentNpi, 0.4);
  // Games with no FBS team are ignored entirely.
  const r3 = computeNpi([g(1, 98, 30, 99, 0)], new Set([1, 2]), cfg());
  assert.equal(r3.npi.size, 0);
});

test("a win can't hurt: a weak win is left out, a loss never is", () => {
  // Team 1 loses by 1 to team 2 (neutral) and beats FCS 99 by 1 (neutral). Pass 1, every FBS team at 0.5:
  //   loss value = .65·gameResult(-1) + .35·.5 = .65·0.464346 + .175 = 0.476825
  //   win value  = .65·gameResult(+1) + .35·.2 = .65·0.535654 + .07  = 0.418175 < 0.476825 → left out
  const games = [g(1, 2, 21, 1, 20, true), g(2, 1, 21, 99, 20, true)];
  const one = computeNpi(games, new Set([1, 2]), cfg({ maxPasses: 1 }));
  const loss = 0.65 * gameResult(-1, 14) + 0.175;
  close(loss, 0.476825, 1e-6);
  close(one.npi.get(1)!, loss);
  const rows = one.games.get(1)!;
  assert.equal(rows.find((x) => x.outcome === "W")!.excluded, true);
  assert.equal(rows.find((x) => x.outcome === "L")!.excluded, false);

  // Converged: still excluded, and no counted win is below the team's NPI.
  const full = computeNpi(games, new Set([1, 2]), cfg());
  assert.equal(full.games.get(1)!.find((x) => x.outcome === "W")!.excluded, true);
  for (const [t, list] of full.games)
    for (const x of list) if (x.outcome === "W" && !x.excluded) assert.ok(x.value >= full.npi.get(t)! - 1e-6);
});

test("npiWithExclusions keeps the best wins while they are at least the running mean", () => {
  // Loss .5; wins .9, .6, .55, .3. Mean .5 → +.9 = .7 → .6 < .7 stop. Excluded: .6, .55, .3. NPI .7.
  const r = npiWithExclusions([0.5, 0.9, 0.6, 0.55, 0.3], [false, true, true, true, true]);
  close(r.npi, 0.7);
  assert.deepEqual(r.excluded, [false, false, true, true, true]);
  // All wins: the best always counts.
  const w = npiWithExclusions([0.4, 0.8], [true, true]);
  close(w.npi, 0.8);
  // Losses always count, however low.
  const l = npiWithExclusions([0.1, 0.9], [false, false]);
  close(l.npi, 0.5);
});

test("minimum wins: the best N wins always count, later ones still face the running mean", () => {
  // Loss .5; wins .9, .6, .55, .3, minWins 2. .9 and .6 count regardless → mean (.5+.9+.6)/3 = .6667;
  // .55 < .6667 stop. Excluded: .55, .3.
  const r = npiWithExclusions([0.5, 0.9, 0.6, 0.55, 0.3], [false, true, true, true, true], 2);
  close(r.npi, 2 / 3);
  assert.deepEqual(r.excluded, [false, false, false, true, true]);
  // Unbeaten: the pure rule keeps only the best win; minWins 3 keeps the best three.
  const unbeaten = [0.7, 0.9, 0.6, 0.8, 0.5];
  const wins = unbeaten.map(() => true);
  assert.deepEqual(npiWithExclusions(unbeaten, wins).excluded, [true, false, true, true, true]);
  const three = npiWithExclusions(unbeaten, wins, 3);
  assert.deepEqual(three.excluded, [false, false, true, false, true]);
  close(three.npi, 0.8);
  // Fewer wins than the minimum: every win counts.
  close(npiWithExclusions([0.2, 0.9], [true, true], 3).npi, 0.55);
  // computeNpi passes the setting through: team 1 beats FCS 99 and team 2 (both neutral, by 1); with the pure
  // rule the FCS win (below its NPI) is left out, with minWins 2 both count.
  const games = [g(1, 1, 21, 2, 20, true), g(2, 1, 21, 99, 20, true)];
  const pure = computeNpi(games, new Set([1, 2]), cfg());
  assert.equal(pure.games.get(1)!.filter((x) => x.excluded).length, 1);
  const kept = computeNpi(games, new Set([1, 2]), cfg({ minWins: 2 }));
  assert.equal(kept.games.get(1)!.filter((x) => x.excluded).length, 0);
});

/** Deterministic pseudo-random schedule: `teams` FBS teams (1..teams) plus FCS teams 900+, `games` each. */
function league(teams: number, perTeam: number, seed: number): CGame[] {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const strength = Array.from({ length: teams + 1 }, () => rnd() * 30);
  const out: CGame[] = [];
  for (let w = 1; w <= perTeam; w++) {
    const order = Array.from({ length: teams }, (_, i) => i + 1).sort(() => rnd() - 0.5);
    for (let i = 0; i + 1 < order.length; i += 2) {
      const [h, a] = [order[i], order[i + 1]];
      const m = Math.round(strength[h] - strength[a] + 3 + (rnd() - 0.5) * 28);
      out.push(g(w, h, 20 + Math.max(m, 0), a, 20 + Math.max(-m, 0) + (m === 0 ? 3 : 0), rnd() < 0.1));
    }
    if (w === 1) for (let t = 1; t <= teams; t += 3) out.push(g(w, t, 45, 900 + t, 7));
  }
  return out;
}

test("converges on a full-size league well inside the pass limit, with or without the freeze", () => {
  const fbs = new Set(Array.from({ length: 130 }, (_, i) => i + 1));
  for (const seed of [1, 7, 42]) {
    const games = league(130, 12, seed);
    const r = computeNpi(games, fbs);
    assert.ok(r.converged, `seed ${seed}`);
    assert.ok(r.passes < 60, `seed ${seed}: ${r.passes} passes`);
    assert.equal(r.frozen, false);
    for (const v of r.npi.values()) assert.ok(v > 0 && v < 1);
    // Freezing early still converges, to nearly the same answer.
    const f = computeNpi(games, fbs, { ...NPI_DEFAULTS, freezeAfter: 5 });
    assert.ok(f.converged && f.frozen);
    for (const [t, v] of r.npi) assert.ok(Math.abs(f.npi.get(t)! - v) < 0.02);
  }
});

test("conference adjustment: added to FBS opponents only, scaled like a result, 0 turns it off", () => {
  // Neutral 14-point game, 1 beats 2; 1 also beats FCS 99. Team 2's conference is 14 points above average.
  const games = [g(1, 1, 21, 2, 7, true), g(2, 1, 35, 99, 7, true)];
  const fbs = new Set([1, 2]);
  const offsets = new Map([
    [1, -14],
    [2, 14],
  ]);
  assert.equal(conferenceAdjustment(14, cfg()), 0.5 * Math.tanh(1));
  assert.equal(conferenceAdjustment(14, cfg({ conferenceWeight: 0.5 })), 0.25 * Math.tanh(1));
  const on = computeNpi(games, fbs, cfg(), undefined, offsets);
  const off = computeNpi(games, fbs, cfg(), undefined, new Map());
  const zero = computeNpi(games, fbs, cfg({ conferenceWeight: 0 }), undefined, offsets);
  const row = on.games.get(1)!.find((x) => x.opponent === 2)!;
  close(row.conferenceAdj, 0.5 * Math.tanh(1));
  close(row.value, 0.65 * WIN14 + 0.35 * (row.opponentNpi + row.conferenceAdj));
  assert.equal(on.games.get(1)!.find((x) => x.opponent === 99)!.conferenceAdj, 0);
  // Beating a team from a stronger conference is worth more; team 2 played a weaker conference's team.
  assert.ok(on.npi.get(1)! > off.npi.get(1)!);
  assert.ok(on.npi.get(2)! < off.npi.get(2)!);
  for (const [t, v] of off.npi) close(zero.npi.get(t)!, v);
});

test("win/loss share: the result blends the outcome with the margin curve", () => {
  // Team 1 beats 2 by 1 at a neutral site; team 2 loses by 1. winShare .75, scale 14:
  //   winner result = .75·1 + .25·gameResult(+1) ; loser = .75·0 + .25·gameResult(−1)
  const games = [g(1, 1, 21, 2, 20, true)];
  const r = computeNpi(games, new Set([1, 2]), cfg({ winShare: 0.75, maxPasses: 1 }));
  close(r.games.get(1)![0].result, 0.75 + 0.25 * gameResult(1, 14));
  close(r.games.get(2)![0].result, 0.25 * gameResult(-1, 14));
  // Pure hockey: margin ignored, a tie is ½.
  const tie = computeNpi([g(1, 1, 20, 2, 20, true)], new Set([1, 2]), cfg({ winShare: 1, maxPasses: 1 }));
  close(tie.games.get(1)![0].result, 0.5);
  const blowout = computeNpi([g(1, 1, 70, 2, 0, true)], new Set([1, 2]), cfg({ winShare: 1, maxPasses: 1 }));
  close(blowout.games.get(1)![0].result, 1);
  close(blowout.games.get(2)![0].result, 0);
});
