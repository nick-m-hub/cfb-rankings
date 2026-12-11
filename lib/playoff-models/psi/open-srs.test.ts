import assert from "node:assert/strict";
import { test } from "node:test";
import { openSrs, type SrsGame } from "./open-srs";

const close = (a: number, b: number, tol = 0.02) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

// Four teams with known ratings (mean 0) and 3 points of home field; a double round robin where every margin is
// exactly r_home − r_away + HFA. Least squares recovers them (the 0.01 ridge moves them by well under 0.02).
const TRUE: Record<number, number> = { 1: 9, 2: 3, 3: -4, 4: -8 };
const HFA = 3;
const roundRobin = (): SrsGame[] => {
  const out: SrsGame[] = [];
  for (const h of [1, 2, 3, 4]) for (const a of [1, 2, 3, 4]) if (h !== a) out.push({ h, a, hp: 30 + TRUE[h] - TRUE[a] + HFA, ap: 30 });
  return out;
};

test("toy 4-team round robin: recovers ratings and home field", () => {
  const r = openSrs(roundRobin(), new Set([1, 2, 3, 4]), { marginCap: 24, ridge: 0.01 });
  for (const id of [1, 2, 3, 4]) close(r.ratings.get(id)!, TRUE[id]);
  close(r.hfa, HFA);
  assert.equal(r.games, 12);
  close([...r.ratings.values()].reduce((s, v) => s + v, 0), 0, 1e-9);
});

test("single round robin with one neutral game still solves exactly", () => {
  // 1@2? no: each pair once; game 1v2 neutral.
  const games: SrsGame[] = [
    { h: 1, a: 2, hp: 30 + 6, ap: 30, n: 1 },
    { h: 3, a: 1, hp: 30 + (-4 - 9 + HFA), ap: 30 },
    { h: 1, a: 4, hp: 30 + 17 + HFA, ap: 30 },
    { h: 2, a: 3, hp: 30 + 7 + HFA, ap: 30 },
    { h: 4, a: 2, hp: 30 + (-11 + HFA), ap: 30 },
    { h: 3, a: 4, hp: 30 + 4 + HFA, ap: 30 },
  ];
  const r = openSrs(games, new Set([1, 2, 3, 4]), { marginCap: 24, ridge: 0.01 });
  for (const id of [1, 2, 3, 4]) close(r.ratings.get(id)!, TRUE[id], 0.05);
  close(r.hfa, HFA, 0.05);
});

test("margins are capped", () => {
  const blowout: SrsGame[] = [
    { h: 1, a: 2, hp: 70, ap: 0, n: 1 },
    { h: 2, a: 1, hp: 0, ap: 70, n: 1 },
  ];
  const r = openSrs(blowout, new Set([1, 2]), { marginCap: 24, ridge: 0.01 });
  close(r.ratings.get(1)! - r.ratings.get(2)!, 24, 0.1); // two games, so the ridge shrinks it slightly
});

test("FCS teams are pooled into one node; FCS vs FCS games are ignored", () => {
  const games: SrsGame[] = [
    { h: 1, a: 101, hp: 40, ap: 10, n: 1 },
    { h: 2, a: 102, hp: 40, ap: 20, n: 1 },
    { h: 101, a: 102, hp: 50, ap: 0, n: 1 }, // FCS vs FCS: not counted
    { h: 1, a: 2, hp: 24, ap: 24, n: 1 },
  ];
  const r = openSrs(games, new Set([1, 2]), { marginCap: 50, ridge: 0.01 });
  assert.equal(r.games, 3);
  assert.equal(r.ratings.size, 2);
  assert.ok(r.fcs !== null && r.fcs < -20, `FCS node ${r.fcs}`);
  close(r.ratings.get(1)!, -r.ratings.get(2)!, 1e-9);
});
