import assert from "node:assert/strict";
import { test } from "node:test";
import type { CGame } from "../../coefficient/engine";
import { HOCKEY_FORMAT } from "./config";
import { bracketOrder, buildBracket, selectField, validFormat, type SelectionInput } from "./select";

// 30 teams, NPI = 1 − id/100 (team 1 best). Six 4-team conferences A–F; 24–28 and 30 are independents.
// F's champion is team 29 (it beats every F team), the lowest-rated team in the league.
const CONF: Record<string, number[]> = {
  A: [1, 7, 13, 19],
  B: [2, 8, 14, 20],
  C: [3, 9, 15, 21],
  D: [4, 10, 16, 22],
  E: [5, 11, 17, 23],
  F: [6, 12, 18, 29],
};
const fbs: [number, string | null][] = [];
for (const [c, ids] of Object.entries(CONF)) for (const id of ids) fbs.push([id, c]);
for (const id of [24, 25, 26, 27, 28, 30]) fbs.push([id, null]);
const baseNpi = () => new Map(fbs.map(([id]) => [id, 1 - id / 100]));
const win = (w: number, winner: number, loser: number): CGame => ({ s: 2025, w, h: winner, a: loser, hp: 28, ap: 10 });
const fGames = [win(1, 29, 6), win(2, 29, 12), win(3, 29, 18)];

const input = (over: Partial<SelectionInput> = {}): SelectionInput => ({
  games: fGames,
  fbs,
  npi: baseNpi(),
  format: HOCKEY_FORMAT,
  seasonComplete: false,
  minConferenceSize: 4,
  ...over,
});

test("a low-NPI champion outside the top 24 gets an automatic bid and bumps the 24th team", () => {
  const s = selectField(input());
  const f = s.champions.find((c) => c.conference === "F")!;
  assert.equal(f.teamId, 29);
  assert.equal(f.by, "leader");
  assert.equal(s.field.length, 24);
  const t29 = s.rows.find((r) => r.teamId === 29)!;
  assert.equal(t29.rank, 29); // only 30 is lower
  assert.ok(t29.autoBid && t29.inField);
  assert.equal(t29.seed, 24); // seeded strictly by NPI, not moved up for being a champion
  const t24 = s.rows.find((r) => r.teamId === 24)!;
  assert.equal(t24.inField, false);
  // At-large are 6–23; cut line is 23's NPI; 24 is first out, 0.01 short.
  assert.equal(s.cutLine, 1 - 23 / 100);
  assert.deepEqual(s.lastIn.map((b) => b.row.teamId), [20, 21, 22, 23]);
  assert.equal(s.firstOut[0].row.teamId, 24);
  assert.ok(Math.abs(s.firstOut[0].gap + 0.01) < 1e-12);
  assert.deepEqual(s.field.map((r) => r.seed), Array.from({ length: 24 }, (_, i) => i + 1));
});

test("only the top-NPI champions get automatic bids", () => {
  const s = selectField(input({ format: { fieldSize: 24, autoBids: 5, byes: 8 } }));
  const t29 = s.rows.find((r) => r.teamId === 29)!;
  assert.equal(t29.champion, true);
  assert.equal(t29.autoBid, false);
  assert.equal(t29.inField, false);
  assert.equal(s.rows.find((r) => r.teamId === 24)!.inField, true);
  assert.deepEqual(s.rows.filter((r) => r.autoBid).map((r) => r.teamId), [1, 2, 3, 4, 5]);
});

test("NPI ties go to more wins, then lower team id", () => {
  // With 5 automatic bids (1–5), the at-large spots are 6–24, so 24 is last in and 25 first out. Tie them.
  const npi = baseNpi();
  npi.set(25, npi.get(24)!);
  const fmt = { fieldSize: 24, autoBids: 5, byes: 8 };
  const rank = (s: ReturnType<typeof selectField>, id: number) => s.rows.find((r) => r.teamId === id)!;
  // Equal NPI and wins: lower id (24) ranks first and takes the last spot.
  const a = selectField(input({ npi, format: fmt }));
  assert.ok(rank(a, 24).rank < rank(a, 25).rank);
  assert.equal(rank(a, 24).inField, true);
  assert.equal(a.firstOut[0].row.teamId, 25);
  assert.equal(a.firstOut[0].gap, 0);
  // Give 25 an extra win (over an FCS team): it now ranks ahead and takes the spot.
  const b = selectField(input({ npi, format: fmt, games: [...fGames, win(1, 25, 999)] }));
  assert.ok(rank(b, 25).rank < rank(b, 24).rank);
  assert.equal(rank(b, 25).inField, true);
  assert.equal(b.firstOut[0].row.teamId, 24);
});

test("an independent can only get in at-large, even at #1", () => {
  const npi = baseNpi();
  npi.set(25, 2);
  const s = selectField(input({ npi }));
  const t25 = s.rows.find((r) => r.teamId === 25)!;
  assert.equal(t25.rank, 1);
  assert.equal(t25.seed, 1);
  assert.equal(t25.conference, null);
  assert.equal(t25.champion, false);
  assert.equal(t25.autoBid, false);
  assert.ok(s.champions.every((c) => c.teamId !== 25));
});

test("conferences below the minimum size are independents", () => {
  const s = selectField(input({ minConferenceSize: 5 }));
  assert.equal(s.champions.length, 0);
  assert.ok(s.rows.every((r) => !r.autoBid && r.conference === null));
  assert.deepEqual(s.field.map((r) => r.teamId), Array.from({ length: 24 }, (_, i) => i + 1));
});

test("champion overrides win; overrides for a non-member are ignored", () => {
  const s = selectField(input({ overrides: { F: 6, A: 2 } }));
  const f = s.champions.find((c) => c.conference === "F")!;
  assert.equal(f.teamId, 6);
  assert.equal(f.by, "override");
  assert.equal(s.champions.find((c) => c.conference === "A")!.teamId, 1);
  assert.equal(s.rows.find((r) => r.teamId === 29)!.inField, false);
  assert.equal(s.rows.find((r) => r.teamId === 24)!.inField, true);
});

test("title game winner is champion once the season is complete", () => {
  // A plays a round robin in weeks 1–3 (1 and 7 unbeaten against 13 and 19), then 19 beats 13 in a lone week-4
  // game between two teams that had finished the full schedule: that is the title game.
  const games = [
    win(1, 1, 7), win(1, 13, 19),
    win(2, 1, 13), win(2, 7, 19),
    win(3, 1, 19), win(3, 7, 13),
    win(4, 19, 13),
  ];
  const complete = selectField(input({ games, seasonComplete: true }));
  const a = complete.champions.find((c) => c.conference === "A")!;
  assert.equal(a.teamId, 19);
  assert.equal(a.by, "title game");
  // Before the title game is played, the best conference record leads (team 1, 3-0), even though the title game
  // is known from the full season.
  const partial = selectField(input({ games: games.slice(0, 6), seasonGames: games, seasonComplete: false }));
  const a3 = partial.champions.find((c) => c.conference === "A")!;
  assert.equal(a3.teamId, 1);
  assert.equal(a3.by, "leader");
  // A later non-title week doesn't hide the title game (Army–Navy a week after championship week).
  const later = selectField(input({ games: [...games, win(5, 24, 25)], seasonComplete: true }));
  assert.equal(later.champions.find((c) => c.conference === "A")!.by, "title game");
});

test("champion by record breaks conference-record ties by NPI", () => {
  // In B, 8 and 14 both go 1-0 in conference play; 8 has the higher NPI.
  const s = selectField(input({ games: [...fGames, win(1, 14, 2), win(1, 8, 20)], seasonComplete: true }));
  const b = s.champions.find((c) => c.conference === "B")!;
  assert.equal(b.teamId, 8);
  assert.equal(b.by, "record");
});

test("bracket: 24 teams, 8 byes", () => {
  const b = buildBracket(24, 8);
  assert.deepEqual(b.firstRound, [[9, 24], [10, 23], [11, 22], [12, 21], [13, 20], [14, 19], [15, 18], [16, 17]]);
  assert.deepEqual(b.slots.slice(0, 4), [{ seed: 1 }, { game: [16, 17] }, { seed: 8 }, { game: [9, 24] }]);
  assert.equal(b.slots.length, 16);
  assert.deepEqual(bracketOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  // The current CFP shape: 1 meets the 8/9 winner.
  assert.deepEqual(buildBracket(12, 4).slots.slice(0, 2), [{ seed: 1 }, { game: [8, 9] }]);
  assert.ok(validFormat({ fieldSize: 16, autoBids: 6, byes: 0 }));
  assert.ok(!validFormat({ fieldSize: 24, autoBids: 6, byes: 6 }));
  assert.throws(() => selectField(input({ format: { fieldSize: 24, autoBids: 6, byes: 6 } })));
});
