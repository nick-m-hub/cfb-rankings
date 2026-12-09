import assert from "node:assert/strict";
import { test } from "node:test";
import type { CGame } from "../../coefficient/engine";
import { conferenceOffsets, fitConferenceStrength, type PastSeason } from "./conference";

const g = (s: number, h: number, hp: number, a: number, ap: number, neutral = true): CGame => ({ s, w: 1, h, a, hp, ap, ...(neutral ? { n: 1 as const } : {}) });
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

// One past season: conference A (1, 2) beats conference B (3, 4) by 10 in all four meetings, at neutral sites.
// Ridge 3: (4 + 3)·a − 4·b = 40 and −4·a + (4 + 3)·b = −40, so a = −b = 40/11.
const A = 40 / 11;
const past: PastSeason = {
  season: 2024,
  fbs: [
    [1, "A"],
    [2, "A"],
    [3, "B"],
    [4, "B"],
  ],
  games: [
    g(2024, 1, 20, 3, 10),
    g(2024, 1, 20, 4, 10),
    g(2024, 2, 20, 3, 10),
    g(2024, 2, 20, 4, 10),
    // Ignored: a conference game, and a game against FCS team 99.
    g(2024, 1, 50, 2, 0),
    g(2024, 3, 70, 99, 0),
  ],
};

test("fit: non-conference FBS games only, margins shrunk by the ridge", () => {
  const s = fitConferenceStrength([past]);
  close(s.get("2024|A")!, A);
  close(s.get("2024|B")!, -A);
  assert.equal(s.size, 2);
  // Margins are capped: a 60-point win counts as 28.
  const capped = fitConferenceStrength([{ ...past, games: [g(2024, 1, 60, 3, 0)] }]);
  // 1 game, ridge 3: 4a − b = 28, −a + 4b = −28 → a = 28/5.
  close(capped.get("2024|A")!, 28 / 5);
});

test("fit: home field is fitted, not credited to the home conference", () => {
  // A hosts B twice and wins by 3; B hosts A twice and loses by... nothing: B wins by 3. Pure home field.
  const s = fitConferenceStrength([
    {
      ...past,
      games: [g(2024, 1, 13, 3, 10, false), g(2024, 2, 13, 4, 10, false), g(2024, 3, 13, 1, 10, false), g(2024, 4, 13, 2, 10, false)],
    },
  ]);
  close(s.get("2024|A")!, 0, 1e-6);
  close(s.get("2024|B")!, 0, 1e-6);
});

test("offsets follow members, not labels, and are centered", () => {
  // This season team 1 moved to new conference C with team 5 (new to FBS, no history).
  const o = conferenceOffsets([past], [
    [1, "C"],
    [5, "C"],
    [2, "A"],
    [3, "B"],
    [4, "B"],
  ]);
  // Raw: C = mean(team 1's history) = A (team 5 doesn't count); A = A; B = −A. Every member gets its
  // conference's value, including team 5; centered over the five teams.
  const center = (A + A + A - A - A) / 5;
  close(o.conference.get("C")!, A - center);
  close(o.team.get(5)!, A - center);
  close(o.team.get(1)!, A - center);
  close(o.team.get(3)!, -A - center);
  close([...o.team.values()].reduce((s, v) => s + v, 0), 0);
  assert.deepEqual(o.seasons, [2024]);
});

test("a null conference is the team alone; no history means no offset", () => {
  const o = conferenceOffsets(
    [
      {
        ...past,
        fbs: [...past.fbs, [6, null]],
        games: [...past.games, g(2024, 6, 30, 3, 0)],
      },
    ],
    [
      [6, null],
      [3, "B"],
      [7, "D"],
    ],
  );
  assert.ok(o.conference.has("T6"));
  assert.ok(o.team.get(6)! > o.team.get(3)!);
  assert.equal(o.team.has(7), false);
  // No past seasons at all: nothing to adjust.
  assert.equal(conferenceOffsets([], [[1, "A"]]).team.size, 0);
});

test("this season counts as one more season in each member's history", () => {
  // 2025 so far: B (3, 4) beats A (1, 2) by 10 everywhere, the mirror of 2024. Fit together, each season gets its
  // own columns (2024|A = A, 2025|A = −A), so each team's history averages to 0 and nothing is adjusted.
  const now: PastSeason = { ...past, season: 2025, games: past.games.map((x) => ({ ...x, s: 2025, hp: x.ap, ap: x.hp })) };
  const o = conferenceOffsets([past, now], past.fbs);
  close(o.team.get(1)!, 0, 1e-9);
  close(o.team.get(3)!, 0, 1e-9);
  assert.deepEqual(o.seasons, [2024, 2025]);
  // This season alone (the first season of data) still gives an adjustment.
  close(conferenceOffsets([now], past.fbs).team.get(1)!, -A);
});
