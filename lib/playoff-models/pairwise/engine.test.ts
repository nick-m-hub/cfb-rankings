import assert from "node:assert/strict";
import { test } from "node:test";
import type { CGame } from "../../coefficient/engine";
import fixture from "../psi/fixtures/2025-regular.json";
import { PAIRWISE_DEFAULTS, QUALITY_REFERENCE_FBS, type PairwiseConfig } from "./config";
import { computePairwise, findCycles, qualityCount } from "./engine";
import { runPairwisePlayoff } from "./run";

const g = (w: number, h: number, a: number, hp: number, ap: number): CGame => ({ s: 2026, w, h, a, hp, ap });
/** Rating = list position: first is best. */
const ratings = (...ids: number[]) => new Map(ids.map((id, i) => [id, ids.length - i]));
/** Config whose quality cutoff is `n` teams in a league of `fbs` teams. */
const withQuality = (n: number, fbs: number, extra: Partial<PairwiseConfig> = {}): PairwiseConfig => ({ ...PAIRWISE_DEFAULTS, qualityN: (n * QUALITY_REFERENCE_FBS) / fbs, poolN: null, minQuality: 1, ...extra });

test("quality cutoff scales with the FBS count", () => {
  assert.equal(qualityCount(40, 136), 40);
  assert.equal(qualityCount(40, 133), 39);
  assert.equal(qualityCount(40, 3), 1);
});

test("head-to-head beats a higher rating when nothing else is awarded", () => {
  const r = computePairwise({ games: [g(1, 2, 1, 21, 14)], fbsIds: [1, 2], rating: ratings(1, 2), config: withQuality(1, 2) });
  const c = r.compare(1, 2);
  assert.equal(c.winner, 2);
  assert.deepEqual([c.points[0].total, c.points[1].total], [1, 2]);
  assert.equal(c.h2hDecided, true);
  assert.deepEqual(c.h2h, [0, 1, 0]);
  assert.deepEqual(
    r.rows.map((x) => [x.teamId, x.won, x.h2hWon, x.h2hLost]),
    [
      [2, 1, 1, 0],
      [1, 0, 0, 1],
    ],
  );
});

test("equal points are a tied comparison, half a win each (no résumé tiebreak)", () => {
  // 2 beat 1, but 1 is 2-0 and 2 is 1-1 against common opponents 3 and 4: 2–2 on points.
  const games = [g(1, 2, 1, 24, 17), g(2, 1, 3, 30, 10), g(3, 1, 4, 28, 20), g(2, 2, 3, 21, 7), g(3, 4, 2, 14, 10)];
  const r = computePairwise({ games, fbsIds: [1, 2, 3, 4], rating: ratings(1, 2, 3, 4), config: withQuality(2, 4) });
  const c = r.compare(2, 1);
  assert.equal(c.a, 2);
  assert.deepEqual(c.points.map((p) => [p.rating, p.h2h, p.common, p.quality, p.total]), [
    [0, 2, 0, 0, 2],
    [1, 0, 1, 0, 2],
  ]);
  assert.deepEqual(c.common, { opponents: 2, records: [{ wins: 1, losses: 1 }, { wins: 2, losses: 0 }], counted: true });
  assert.equal(c.winner, null);
  // Without head-to-head, 1 would win 2–0, so head-to-head turned a loss into a tie for 2.
  assert.equal(c.h2hDecided, true);
  const row = (id: number) => r.rows.find((x) => x.teamId === id)!;
  // 2 vs 4 is also 2–2: 4's head-to-head win against 2's résumé and quality points (2 beat 1, 4 lost to 1).
  assert.equal(row(1).tied, 1);
  assert.equal(row(2).tied, 2);
  assert.equal(r.compare(2, 4).winner, null);
  assert.deepEqual([row(2).h2hWon, row(2).h2hLost], [0.5, 0.5]);
  assert.equal(row(1).h2hLost, 0.5);
  assert.equal(r.rows.reduce((s, x) => s + x.won, 0), 6);
  for (const x of r.rows) assert.equal(x.won + x.lost, 3);
});

test("the other team needs both remaining criteria to beat the head-to-head winner", () => {
  // 2 beat 1; 1 is 2-0 vs common opponents 3 and 4 (2 is 1-1) and 1-0 vs quality opponent 5 (2 is 0-1).
  const games = [g(1, 2, 1, 24, 17), g(2, 1, 3, 30, 10), g(3, 1, 4, 28, 20), g(2, 2, 3, 21, 7), g(3, 4, 2, 14, 10), g(4, 1, 5, 20, 17), g(4, 5, 2, 20, 17)];
  const r = computePairwise({ games, fbsIds: [1, 2, 3, 4, 5], rating: ratings(5, 1, 2, 3, 4), config: withQuality(1, 5) });
  const c = r.compare(1, 2);
  assert.deepEqual([c.points[0].total, c.points[1].total], [3, 2]);
  assert.equal(c.winner, 1);
});

test("common opponents: a twice-played opponent counts twice, A-vs-B games are excluded, minimum enforced", () => {
  // 1: beat 7 (FCS), lost to 7, beat 8; beat 2. 2: beat 7, beat 8. Common {7, 8}: 1 is 2-1, 2 is 2-0.
  const games = [g(1, 1, 7, 20, 10), g(2, 7, 1, 30, 20), g(3, 1, 8, 20, 10), g(4, 1, 2, 20, 17), g(1, 2, 7, 35, 0), g(2, 2, 8, 35, 0)];
  const fbsIds = [1, 2, 8];
  const r = computePairwise({ games, fbsIds, rating: ratings(2, 1, 8), config: withQuality(1, 3) });
  const c = r.compare(1, 2);
  assert.deepEqual(c.common, { opponents: 2, records: [{ wins: 2, losses: 1 }, { wins: 2, losses: 0 }], counted: true });
  assert.deepEqual([c.points[0].total, c.points[1].total], [2, 2]);
  assert.equal(c.winner, null);

  const strict = computePairwise({ games, fbsIds, rating: ratings(2, 1, 8), config: withQuality(1, 3, { minCommon: 3 }) });
  const s = strict.compare(1, 2);
  assert.equal(s.common.counted, false);
  assert.equal(s.points[1].common, 0);
  assert.equal(s.winner, 1);
  assert.equal(s.h2hDecided, true);
});

test("quality record leaves out the two teams compared and needs games on both sides", () => {
  // Quality = top 2 by rating = {1, 2}. 3 beat 1; 4 lost to 1 and beat 2.
  const games = [g(1, 3, 1, 20, 10), g(2, 1, 4, 20, 10), g(3, 4, 2, 20, 10)];
  const r = computePairwise({ games, fbsIds: [1, 2, 3, 4], rating: ratings(1, 2, 3, 4), config: withQuality(2, 4) });
  assert.deepEqual([...r.quality].sort(), [1, 2]);
  const c34 = r.compare(3, 4);
  assert.deepEqual(c34.quality, [
    { wins: 1, losses: 0 },
    { wins: 1, losses: 1 },
  ]);
  assert.equal(c34.points[0].quality, 1);
  // 1 vs 4: 1 is excluded, so 4's quality games are only vs 2 (1-0); 1 has no quality games left.
  const c14 = r.compare(1, 4);
  assert.deepEqual(c14.quality, [
    { wins: 0, losses: 0 },
    { wins: 1, losses: 0 },
  ]);
  assert.equal(c14.points[1].quality, 0);
  assert.deepEqual(
    r.rows.find((x) => x.teamId === 4)!.quality,
    { wins: 1, losses: 1 },
  );
});

test("a scoreboard tie splits head-to-head points and is skipped in win %", () => {
  const games = [g(1, 1, 2, 17, 17)];
  const r = computePairwise({ games, fbsIds: [1, 2], rating: ratings(1, 2), config: withQuality(1, 2) });
  const c = r.compare(1, 2);
  assert.deepEqual(c.h2h, [0, 0, 1]);
  assert.deepEqual([c.points[0].h2h, c.points[1].h2h], [1, 1]);
  assert.equal(c.winner, 1);
  assert.deepEqual(r.rows[0].record, { wins: 0, losses: 0, ties: 1 });
});

test("two teams tied on comparisons won are ordered by their own comparison", () => {
  // Won: 1 and 2 have 2 each, 3 and 4 have 1 each; 4 beat 3, so 4 ranks ahead despite the lower rating.
  const games = [g(1, 4, 3, 20, 10), g(2, 3, 1, 20, 10)];
  const r = computePairwise({ games, fbsIds: [1, 2, 3, 4], rating: ratings(1, 2, 3, 4), config: withQuality(1, 4) });
  assert.deepEqual(
    r.rows.map((x) => [x.teamId, x.won]),
    [
      [1, 2],
      [2, 2],
      [4, 1],
      [3, 1],
    ],
  );
  const total = r.rows.reduce((s, x) => s + x.won, 0);
  assert.equal(total, 6);
  for (const x of r.rows) assert.equal(x.won + x.lost, 3);
});

test("a three-team cycle is ranked by rating and reported", () => {
  // 1 beat 2, 2 beat 3, 3 beat 1.
  const games = [g(1, 1, 2, 20, 10), g(2, 2, 3, 20, 10), g(3, 3, 1, 20, 10)];
  const r = computePairwise({ games, fbsIds: [1, 2, 3], rating: ratings(1, 2, 3), config: withQuality(1, 3) });
  assert.equal(r.compare(1, 2).winner, 1);
  assert.equal(r.compare(2, 3).winner, 2);
  assert.equal(r.compare(3, 1).winner, 3);
  assert.deepEqual(
    r.rows.map((x) => x.teamId),
    [1, 2, 3],
  );
  assert.deepEqual(findCycles(r, 30, 5), [[1, 2, 3]]);
});

test("compare is symmetric", () => {
  const games = [g(1, 2, 1, 24, 17), g(2, 1, 3, 30, 10), g(3, 1, 4, 28, 20), g(2, 2, 3, 21, 7), g(3, 4, 2, 14, 10)];
  const r = computePairwise({ games, fbsIds: [1, 2, 3, 4], rating: ratings(1, 2, 3, 4), config: withQuality(2, 4) });
  for (const [a, b] of [
    [1, 2],
    [2, 4],
    [3, 1],
  ]) {
    const x = r.compare(a, b);
    const y = r.compare(b, a);
    assert.equal(x.winner, y.winner);
    assert.deepEqual(x.points, [y.points[1], y.points[0]]);
    assert.deepEqual(x.quality, [y.quality[1], y.quality[0]]);
    assert.deepEqual(x.common.records, [y.common.records[1], y.common.records[0]]);
  }
});

test("2025 regular season: a full 24-team field whose champion bids are real champions", () => {
  const fbs = fixture.fbs as [number, string | null][];
  const games: CGame[] = (fixture.games as number[][]).map(([w, h, a, hp, ap, n]) => ({ s: 2025, w, h, a, hp, ap, ...(n ? { n: 1 as const } : {}) }));
  const lastWeek = Math.max(...games.map((x) => x.w));
  // Any rating works here; use win % so the test needs no stored model output.
  const rec = new Map<number, [number, number]>();
  for (const x of games) {
    for (const [t, won] of [
      [x.h, x.hp > x.ap],
      [x.a, x.ap > x.hp],
    ] as const) {
      const r = rec.get(t) ?? [0, 0];
      r[won ? 0 : 1]++;
      rec.set(t, r);
    }
  }
  const rating = new Map(fbs.map(([id]) => [id, (rec.get(id)?.[0] ?? 0) / Math.max(1, (rec.get(id)?.[0] ?? 0) + (rec.get(id)?.[1] ?? 0))]));
  const out = runPairwisePlayoff({ games, fbs, week: lastWeek, lastRegularWeek: lastWeek, rating });
  assert.equal(out.selection.field.length, 24);
  assert.ok(out.bracket);
  assert.equal(out.selection.championBids.size, 6);
  const champs = new Set(out.selection.champions.map((c) => c.teamId));
  for (const id of out.selection.championBids) {
    assert.ok(champs.has(id));
    assert.ok(out.selection.seed.has(id));
  }
  assert.equal(out.pairwise.rows.length, fbs.length);
});

test("a contender pool compares only the top teams; the rest follow in rating order", () => {
  // Pool = top 3 of 4 by rating. 3 beat 1 and 2 beat 3; 4 beat 2 but is outside the pool.
  const games = [g(1, 3, 1, 20, 10), g(2, 2, 3, 20, 10), g(3, 4, 2, 20, 10)];
  const config = withQuality(1, 4, { poolN: (3 * QUALITY_REFERENCE_FBS) / 4 });
  const r = computePairwise({ games, fbsIds: [1, 2, 3, 4], rating: ratings(1, 2, 3, 4), config });
  assert.deepEqual(
    r.rows.map((x) => [x.teamId, x.inPool, x.won, x.lost]),
    [
      [1, true, 1, 1],
      [2, true, 1, 1],
      [3, true, 1, 1],
      [4, false, 0, 0],
    ],
  );
});

test("minQuality: the quality point needs enough quality games for both teams", () => {
  // Quality = top 2 (teams 1, 2). Team 3 beat 1 (1-0); team 4 lost to 1 and beat 2 (1-1).
  const games = [g(1, 3, 1, 20, 10), g(2, 1, 4, 20, 10), g(3, 4, 2, 20, 10)];
  const run = (minQuality: number) =>
    computePairwise({ games, fbsIds: [1, 2, 3, 4], rating: ratings(1, 2, 3, 4), config: withQuality(2, 4, { minQuality }) }).compare(3, 4);
  assert.equal(run(1).points[0].quality, 1);
  assert.equal(run(2).points[0].quality + run(2).points[1].quality, 0);
});
