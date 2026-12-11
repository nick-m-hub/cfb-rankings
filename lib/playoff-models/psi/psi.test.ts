import assert from "node:assert/strict";
import { test } from "node:test";
import type { CGame } from "../../coefficient/engine";
import { PSI_DEFAULTS, type PanelModel, type PsiConfig } from "./config";
import { computePsi } from "./psi";

// 16 FBS teams (1 best … 16 worst by every model), round robin-ish schedule where the better team always wins.
const ids = Array.from({ length: 16 }, (_, i) => i + 1);
const games: CGame[] = [];
for (const a of ids) for (const b of ids) if (a < b && (b - a) % 3 === 1) games.push({ s: 2026, w: 1, h: a, a: b, hp: 30, ap: 30 - (b - a) });
const rating = (scale: number) => new Map(ids.map((id) => [id, (17 - id) * scale]));
const ratings = new Map<PanelModel, Map<number, number>>([
  ["SP+", rating(2)],
  ["FPI", rating(1.5)],
  ["Elo", rating(30)],
  ["SRS", rating(1)],
]);
const cfbdIds = new Map(ids.map((id) => [id, 1000 - id]));
const run = (config: Partial<PsiConfig> = {}) => computePsi({ games, fbsIds: ids, ratings, cfbdIds, config: { ...PSI_DEFAULTS, benchmarkRank: 4, ...config } });

test("power is the median panel z and needs 3 models", () => {
  const r = run();
  assert.deepEqual(r.models, ["SP+", "FPI", "Elo", "SRS", "Open SRS"]);
  assert.deepEqual(r.unavailable, ["CORE"]);
  const top = r.rows.find((x) => x.teamId === 1)!;
  assert.equal(top.powerRank, 1);
  assert.ok(top.power.powerZ! > 1.5);
  // Two models only: nobody has a power score, so nobody is rated.
  const two = run({ models: ["SP+", "FPI"] });
  assert.ok(two.rows.every((x) => x.power.powerZ === null && x.rank === null));
});

test("PSI = w_r · résumé z + w_p · power z; the clear best team is first", () => {
  const r = run();
  assert.equal(r.rows[0].teamId, 1);
  assert.equal(r.rows[0].rank, 1);
  for (const x of r.rows.filter((y) => y.rank !== null)) {
    assert.ok(Math.abs(x.psi! - (0.6 * x.resumeZ! + 0.4 * x.power.powerZ!)) < 1e-12);
  }
  // Higher PSI always ranks first.
  const rated = r.rows.filter((x) => x.rank !== null);
  for (let i = 1; i < rated.length; i++) assert.ok(rated[i - 1].psi! >= rated[i].psi!);
});

test("ties: compare is deterministic and antisymmetric", () => {
  const r = run({ resumeWeight: 0.5 });
  const rated = r.rows.filter((x) => x.rank !== null).map((x) => x.teamId);
  for (const a of rated) for (const b of rated) if (a !== b) assert.equal(Math.sign(r.compare(a, b)), -Math.sign(r.compare(b, a)));
});
