import assert from "node:assert/strict";
import { test } from "node:test";
import { bracketOrder } from "../npi/select";
import { layoutBracket, type LayoutSlot } from "./bracket-layout";

/** Slots for a field with byes: host k meets fieldSize + byes + 1 − k. */
const slots = (fieldSize: number, byes: number): LayoutSlot[] =>
  bracketOrder(byes + (fieldSize - byes) / 2).map((k) => (k <= byes ? { seed: k } : { host: k, visitor: fieldSize + byes + 1 - k }));

const dims = { line: 26, gap: 12 };
const box = 2 * 26 + 2;

test("24 teams, 8 byes: five columns, first-round boxes line up with their round-2 line", () => {
  const l = layoutBracket(slots(24, 8), dims);
  assert.deepEqual(
    l.columns.map((c) => [c.kind, c.games]),
    [
      ["first", 8],
      ["round", 8],
      ["round", 4],
      ["round", 2],
      ["round", 1],
    ],
  );
  assert.equal(l.boxes.length, 8 + 8 + 4 + 2 + 1);
  assert.equal(l.height, 8 * (box + 12) - 12 + 26 / 2); // the last first-round box sits half a line low
  // Every connector into round 2 is straight (first-round game centred on its target line).
  for (const c of l.connectors.filter((c) => c.col === 0)) assert.equal(c.y1, c.y2);
  // Round 2 lines: bye seed on top, first-round winner below.
  const r2 = l.boxes.filter((b) => b.col === 1);
  assert.deepEqual(r2[0].lines, [
    { kind: "team", seed: 1 },
    { kind: "placeholder", label: "Winner 16/17" },
  ]);
  const qf = l.boxes.filter((b) => b.col === 2);
  assert.deepEqual(qf[0].lines[0], { kind: "placeholder", label: "Winner 1 v 16/17" });
  assert.deepEqual(qf[0].lines[1], { kind: "placeholder", label: "Winner 8 v 9/24" });
  // Nothing overlaps within a column, and the layout starts at 0.
  assert.equal(Math.min(...l.boxes.map((b) => b.y)), 0);
  for (let c = 0; c < l.columns.length; c++) {
    const ys = l.boxes.filter((b) => b.col === c).map((b) => b.y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= box, `column ${c} overlaps`);
  }
});

test("32 teams, no byes: two first-round games stacked per round-2 game, no overlaps", () => {
  const l = layoutBracket(slots(32, 0), dims);
  assert.deepEqual(
    l.columns.map((c) => c.games),
    [16, 8, 4, 2, 1],
  );
  const first = l.boxes.filter((b) => b.col === 0).map((b) => b.y).sort((a, b) => a - b);
  for (let i = 1; i < first.length; i++) assert.ok(first[i] - first[i - 1] >= box);
  assert.deepEqual(l.boxes.find((b) => b.col === 1)!.lines[0], { kind: "placeholder", label: "Winner 1/32" });
});

test("12 teams, 4 byes, and an all-bye bracket", () => {
  const l = layoutBracket(slots(12, 4), dims);
  assert.deepEqual(
    l.columns.map((c) => [c.kind, c.games]),
    [
      ["first", 4],
      ["round", 4],
      ["round", 2],
      ["round", 1],
    ],
  );
  const all = layoutBracket([{ seed: 1 }, { seed: 4 }, { seed: 2 }, { seed: 3 }], dims);
  assert.deepEqual(
    all.columns.map((c) => [c.kind, c.games]),
    [
      ["round", 2],
      ["round", 1],
    ],
  );
  assert.equal(all.connectors.length, 2);
});

test("first-round games on mixed sides get room to shift without colliding", () => {
  const l = layoutBracket([{ host: 3, visitor: 6 }, { seed: 2 }, { seed: 1 }, { host: 4, visitor: 5 }], dims);
  const first = l.boxes.filter((b) => b.col === 0).map((b) => b.y).sort((a, b) => a - b);
  assert.ok(first[1] - first[0] >= box);
  for (const c of l.connectors.filter((c) => c.col === 0)) assert.equal(c.y1, c.y2);
});
