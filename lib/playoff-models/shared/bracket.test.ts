import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSeededBracket, quadrants, type SeedSlot } from "./bracket";

const confs = (m: Record<number, string | null>) => (seed: number) => m[seed] ?? `X${seed}`; // default: unique conference

const label = (s: SeedSlot, firstRound: { host: number; slot: number }[]) =>
  "seed" in s ? String(s.seed) : `W${s.host}/${firstRound.find((g) => g.host === s.host)!.slot}`;

test("24-team slot mapping: round 2 pairs, quadrants, semifinal sides", () => {
  const b = buildSeededBracket(24, 8, confs({}), { avoid: true, maxDistance: 3 });
  assert.deepEqual(
    b.firstRound.map((g) => [g.host, g.slot]),
    [
      [9, 24],
      [10, 23],
      [11, 22],
      [12, 21],
      [13, 20],
      [14, 19],
      [15, 18],
      [16, 17],
    ],
  );
  const pairs: string[][] = [];
  for (let i = 0; i < b.slots.length; i += 2) pairs.push([label(b.slots[i], b.firstRound), label(b.slots[i + 1], b.firstRound)]);
  assert.deepEqual(pairs, [
    ["1", "W16/17"],
    ["8", "W9/24"],
    ["4", "W13/20"],
    ["5", "W12/21"],
    ["2", "W15/18"],
    ["7", "W10/23"],
    ["3", "W14/19"],
    ["6", "W11/22"],
  ]);
  // Quadrants 1/8, 4/5, 2/7, 3/6; semifinals pair quadrants 1–2 and 3–4.
  assert.deepEqual(
    quadrants(b.slots).map((q) => q.filter((s) => "seed" in s).map((s) => (s as { seed: number }).seed)),
    [
      [1, 8],
      [4, 5],
      [2, 7],
      [3, 6],
    ],
  );
  assert.deepEqual(b.swapped, []);
});

test("required swap case: 14 SEC, 17–20 SEC, 21 Big 12 → 19 ↔ 21", () => {
  const conf = confs({ 14: "SEC", 17: "SEC", 18: "SEC", 19: "SEC", 20: "SEC", 21: "Big 12", 12: "ACC", 13: "Big Ten", 15: "Big Ten", 16: "ACC" });
  const b = buildSeededBracket(24, 8, conf, { avoid: true, maxDistance: 3 });
  const game = (host: number) => b.firstRound.find((g) => g.host === host)!;
  assert.equal(game(12).visitor, 19); // 12 vs 19, from the 12v21 slot
  assert.equal(game(14).visitor, 21); // 14 vs 21
  assert.ok(game(12).swapped && game(14).swapped);
  assert.deepEqual(b.swapped.sort((a, c) => a - c), [19, 21]);
  assert.ok(b.firstRound.every((g) => !g.sameConference));
  // Round 2: the swapped teams play where their slot goes (19 now in the 12/21 slot → meets 5).
  const r2 = b.slots.findIndex((s) => "host" in s && s.host === 12);
  assert.deepEqual(b.slots[r2 - 1], { seed: 5 });
});

test("no swaps when the toggle is off", () => {
  const conf = confs({ 14: "SEC", 19: "SEC" });
  const b = buildSeededBracket(24, 8, conf, { avoid: false, maxDistance: 3 });
  assert.deepEqual(b.swapped, []);
  assert.ok(b.firstRound.find((g) => g.host === 14)!.sameConference);
});

test("moves down before up at equal distance", () => {
  // 13 (ACC) v 20 (ACC): 21 and 19 are both one away and both fix it; down (21) wins.
  const b = buildSeededBracket(24, 8, confs({ 13: "ACC", 20: "ACC" }), { avoid: true, maxDistance: 3 });
  assert.equal(b.firstRound.find((g) => g.host === 13)!.visitor, 21);
  assert.equal(b.firstRound.find((g) => g.host === 12)!.visitor, 20);
});

test("no valid swap within 3 seeds: left in place and flagged", () => {
  // 16 v 17 all SEC, and every visitor within 3 seeds of 17 is SEC too (18–20); 21+ is too far.
  const b = buildSeededBracket(24, 8, confs({ 16: "SEC", 17: "SEC", 18: "SEC", 19: "SEC", 20: "SEC" }), { avoid: true, maxDistance: 3 });
  const g = b.firstRound.find((x) => x.host === 16)!;
  assert.equal(g.visitor, 17);
  assert.ok(g.sameConference);
});

test("a swap never creates a new same-conference game", () => {
  // 9 (Big Ten) v 24 (Big Ten). 23 is one away but 10 is Big Ten too, so it's skipped; 22 works.
  const b = buildSeededBracket(24, 8, confs({ 9: "Big Ten", 24: "Big Ten", 10: "Big Ten", 23: "SEC" }), { avoid: true, maxDistance: 3 });
  assert.equal(b.firstRound.find((g) => g.host === 9)!.visitor, 22);
  assert.equal(b.firstRound.find((g) => g.host === 11)!.visitor, 24);
  assert.ok(b.firstRound.every((g) => !g.sameConference));
});

test("16- and 32-team fields have no byes", () => {
  const b16 = buildSeededBracket(16, 0, confs({}), { avoid: true, maxDistance: 3 });
  assert.equal(b16.firstRound.length, 8);
  assert.deepEqual(b16.firstRound[0], { host: 1, slot: 16, visitor: 16, swapped: false, sameConference: false });
  assert.equal(buildSeededBracket(32, 0, confs({}), { avoid: true, maxDistance: 3 }).firstRound.length, 16);
});
