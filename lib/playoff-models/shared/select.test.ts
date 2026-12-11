import assert from "node:assert/strict";
import { test } from "node:test";
import type { CGame } from "../../coefficient/engine";
import fixture from "../psi/fixtures/2025-regular.json";
import { selectSeededField } from "./select";

// Real 2025 regular season (title games included), exported from the database. Games are
// [week, home, away, homePoints, awayPoints, neutral].
const fbs = fixture.fbs as [number, string | null][];
const names = fixture.names as Record<string, string>;
const games: CGame[] = (fixture.games as number[][]).map(([w, h, a, hp, ap, n]) => ({ s: 2025, w, h, a, hp, ap, ...(n ? { n: 1 as const } : {}) }));
const lastWeek = Math.max(...games.map((g) => g.w));
const idOf = (name: string) => Number(Object.entries(names).find(([, n]) => n === name)![0]);
// Any order works for champion detection; use team id.
const order = fbs.map(([id]) => id).sort((a, b) => a - b);

test("2025 conference champions come from the title games", () => {
  const s = selectSeededField({ games, fbs, order, fieldSize: 24, championBids: 6, seasonComplete: true });
  const champs = Object.fromEntries(s.champions.map((c) => [c.conference, [names[c.teamId], c.by]]));
  assert.deepEqual(champs, {
    ACC: ["Duke", "title game"],
    "American Athletic": ["Tulane", "title game"],
    "Big 12": ["Texas Tech", "title game"],
    "Big Ten": ["Indiana", "title game"],
    "Conference USA": ["Kennesaw State", "title game"],
    "Mid-American": ["Western Michigan", "title game"],
    "Mountain West": ["Boise State", "title game"],
    SEC: ["Georgia", "title game"],
    "Sun Belt": ["James Madison", "title game"],
  });
  // The two-team 2025 Pac-12 is not a conference for bids (under 8 FBS members).
  assert.ok(!s.champions.some((c) => c.conference === "Pac-12"));
});

test("before the title games, the conference leader by record (the order breaks ties)", () => {
  // Title games are the week before Army–Navy (the season's last regular week).
  const early = games.filter((g) => g.w < lastWeek - 1);
  const s = selectSeededField({ games: early, seasonGames: games, fbs, order, fieldSize: 24, championBids: 6, seasonComplete: false });
  for (const c of s.champions) assert.equal(c.by, "leader");
});

test("overrides beat the title game", () => {
  const s = selectSeededField({ games, fbs, order, fieldSize: 24, championBids: 6, seasonComplete: true, overrides: { SEC: idOf("Alabama") } });
  const sec = s.champions.find((c) => c.conference === "SEC")!;
  assert.equal(names[sec.teamId], "Alabama");
  assert.equal(sec.by, "override");
});

test("champion bids guarantee entry, not seeding; at-large fill by order", () => {
  // Order = team id; the six champions with the lowest ids get bids, everyone else at-large.
  const s = selectSeededField({ games, fbs, order, fieldSize: 24, championBids: 6, seasonComplete: true });
  assert.equal(s.field.length, 24);
  assert.equal(s.championBids.size, 6);
  for (const id of s.championBids) assert.ok(s.field.includes(id));
  // Seeds follow the order exactly.
  assert.deepEqual(s.field, [...s.field].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
  assert.equal(s.lastIn.length, 4);
  assert.equal(s.firstOut.length, 4);
  for (const id of s.firstOut) assert.ok(!s.field.includes(id));
  // Zero champion bids = pure top 24.
  const none = selectSeededField({ games, fbs, order, fieldSize: 24, championBids: 0, seasonComplete: true });
  assert.deepEqual(none.field, order.slice(0, 24));
});
