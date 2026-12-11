import assert from "node:assert/strict";
import { test } from "node:test";
import { atLeast, benchmarkWinProbs, sorScore, sorValue, type ScheduleGame } from "./sor";
import { median, normalCdf, poissonBinomial } from "./stats";

const close = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test("normal CDF", () => {
  close(normalCdf(0), 0.5, 1e-7);
  close(normalCdf(1.96), 0.975, 1e-4);
  close(normalCdf(-1), 0.158655, 1e-5);
});

test("median", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
});

test("Poisson-binomial DP matches brute force", () => {
  const ps = [0.9, 0.3, 0.55, 0.1, 0.72];
  const brute = new Array(ps.length + 1).fill(0);
  for (let mask = 0; mask < 1 << ps.length; mask++) {
    let p = 1;
    let k = 0;
    ps.forEach((q, i) => {
      const win = (mask >> i) & 1;
      p *= win ? q : 1 - q;
      k += win;
    });
    brute[k] += p;
  }
  const dp = poissonBinomial(ps);
  assert.equal(dp.length, ps.length + 1);
  dp.forEach((v, k) => close(v, brute[k], 1e-12));
  close(dp.reduce((s, v) => s + v, 0), 1, 1e-12);
  assert.deepEqual(poissonBinomial([0.5, 0.5]), [0.25, 0.5, 0.25]);
  assert.deepEqual(poissonBinomial([]), [1]);
});

test("P(at least k)", () => {
  close(atLeast([0.5, 0.5], 0), 1);
  close(atLeast([0.5, 0.5], 1), 0.75);
  close(atLeast([0.5, 0.5], 2), 0.25);
  close(atLeast([0.5, 0.5], 3), 0);
});

test("benchmark win chances use site: home helps, away hurts", () => {
  const [home, neutral, away] = benchmarkWinProbs(
    [
      { opponent: 10, site: "home" },
      { opponent: 10, site: "neutral" },
      { opponent: 10, site: "away" },
    ],
    10,
    3,
    14,
  );
  close(neutral, 0.5, 1e-7);
  assert.ok(home > neutral && neutral > away);
  close(home, normalCdf(3 / 14), 1e-12);
});

test("SOR monotonicity: a harder schedule with the same record gives a lower SOR value", () => {
  const bench = 12;
  const easy: ScheduleGame[] = [-10, -5, 0, 2, 5, 8, -3, 1, -8, 4, 0, -6].map((o) => ({ opponent: o, site: "home" }));
  const hard: ScheduleGame[] = easy.map((g) => ({ ...g, opponent: g.opponent + 8 }));
  for (const wins of [12, 11, 10, 8]) {
    const e = sorValue(easy, wins, bench, 2.5, 14);
    const h = sorValue(hard, wins, bench, 2.5, 14);
    assert.ok(h < e, `${wins} wins: hard ${h} should be < easy ${e}`);
  }
  // Same schedule: more wins is never worse.
  assert.ok(sorValue(hard, 12, bench, 2.5, 14) < sorValue(hard, 11, bench, 2.5, 14));
  // Road games are harder than home games.
  const road = easy.map((g) => ({ ...g, site: "away" as const }));
  assert.ok(sorValue(road, 11, bench, 2.5, 14) < sorValue(easy, 11, bench, 2.5, 14));
});

test("SOR score clamps at 1e-6", () => {
  assert.equal(sorScore(0), 6);
  assert.equal(sorScore(1e-9), 6);
  close(sorScore(0.01), 2);
});
