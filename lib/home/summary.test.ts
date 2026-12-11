import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPARE_TOP, LEFT_OUT_SHOWN, PREVIEW_BUBBLE, PREVIEW_SEEDS, summarizeField, type SummaryInput } from "./summary";

const ids = Array.from({ length: 40 }, (_, i) => i + 1);
const teams = Object.fromEntries(ids.map((id) => [id, { name: id === 30 ? "UConn" : `T${id}`, cfbdId: id, color: null }]));
const base: SummaryInput = {
  slug: "psi",
  season: 2026,
  week: 14,
  seeds: ids.slice(0, 24),
  field: ids.slice(0, 24),
  byes: 4,
  champions: new Set([2, 5]),
  lastIn: [21, 22, 23, 24],
  firstOut: [25, 26, 27, 28],
  teams,
  fbs: ids.map((id) => [id, id === 3 || id === 20 ? "Sun Belt" : "SEC"]),
  committee: new Map(),
  resume: new Map(),
};

test("seeds, byes, champions and bubble are trimmed for the preview", () => {
  const s = summarizeField(base);
  assert.equal(s.seeds.length, PREVIEW_SEEDS);
  assert.deepEqual(s.seeds.map((l) => [l.seed, l.team.id, l.bye, l.champion]).slice(0, 5), [
    [1, 1, true, false],
    [2, 2, true, true],
    [3, 3, true, false],
    [4, 4, true, false],
    [5, 5, false, true],
  ]);
  assert.deepEqual(s.lastIn.map((t) => t.id), [23, 24]);
  assert.deepEqual(s.firstOut.map((t) => t.id), [25, 26]);
  assert.equal(s.lastIn.length, PREVIEW_BUBBLE);
  assert.equal(s.fieldSize, 24);
  assert.equal(s.g6, 2);
  assert.equal(s.compare, null);
});

test("compares with the committee when it has ranks, else résumé", () => {
  // Committee ranks teams 1..25 in reverse id order from 36: 36 is #1 … 12 is #25.
  const committee = new Map(Array.from({ length: 25 }, (_, i) => [36 - i, i + 1] as [number, number]));
  const resume = new Map(ids.map((id) => [id, id] as [number, number]));
  const withCommittee = summarizeField({ ...base, committee, resume });
  assert.equal(withCommittee.compare?.against, "committee");
  // Committee top 12 = ids 36..25: none in the field (1..24).
  assert.equal(withCommittee.compare?.topIn, 0);
  // Committee top 25 = 36..12; missing from the field = 36..25 (12 teams), best first.
  assert.equal(withCommittee.compare?.leftOutCount, 12);
  assert.deepEqual(withCommittee.compare?.leftOut.map((t) => t.id), [36, 35, 34].slice(0, LEFT_OUT_SHOWN));

  const withResume = summarizeField({ ...base, resume });
  assert.equal(withResume.compare?.against, "résumé");
  assert.equal(withResume.compare?.topIn, COMPARE_TOP);
  assert.equal(withResume.compare?.leftOutCount, 1);
  assert.deepEqual(withResume.compare?.leftOut.map((t) => t.id), [25]);
});
