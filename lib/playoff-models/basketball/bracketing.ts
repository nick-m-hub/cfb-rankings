// Selection Sunday Playoff: place the 24 seed-list entries into four regions, the way the basketball committee builds
// its bracket. Pure. Spec: docs/basketball_spec.md.
//
// Each region has seed lines 1–6: 1 and 2 have byes, round 1 is 3 v 6 and 4 v 5, round 2 is 1 v 4/5 and 2 v 3/6, then
// the regional final. Entries go in by the S-curve (line 1 left to right, line 2 right to left, …), then the bracketing
// principles move entries across regions within their line:
//   hard  conference mates never meet in round 1; if they met twice this season (title-game rematch), not before the
//         regional final (basketball: three meetings → regional final, two → regional semifinal, scaled to a bracket
//         with one fewer round); a conference's top four teams on lines 1–2 are in four different regions.
//   soft  avoid a round-1 rematch of a regular-season non-conference game.
// The search (branch and bound over the 24 orders of each line) minimizes hard breaks × 1000 + soft × 3 + moves (×4 on
// lines 1–2, ×1 below), so the top lines stay on the S-curve whenever possible. A First Four entry carries both of its
// teams. If a hard rule still breaks, entries swap with one on the next seed line (up to 3 swaps, 50 each), as the
// committee moves a team one line when it must.

import { LINES, SEPARATE_LINES } from "./config";

export interface Entry {
  /** 1-based position on the seed list (1–24). */
  seed: number;
  /** One team, or the two teams of a First Four game. */
  teams: number[];
}

export interface BracketingInput {
  entries: readonly Entry[];
  conferenceOf: (team: number) => string | null;
  /** Regular-season meetings between two teams. */
  meetings: (a: number, b: number) => number;
  /** True if the team is one of its conference's top four on the seed list. */
  topFour: (team: number) => boolean;
}

export interface Conflict {
  a: number;
  b: number;
  kind: "conference" | "top-four" | "rematch";
}

export interface Bracketing {
  /** regions[r][line − 1] = seed-list position. */
  regions: number[][];
  regionOf: Map<number, number>;
  /** Seed-list positions placed outside their S-curve region. */
  moved: number[];
  /** Seed-list positions moved up or down a seed line. */
  lineMoved: number[];
  /** Rules the search couldn't satisfy (hard) and round-1 rematches it kept (soft), by seed-list position. */
  conflicts: Conflict[];
  /** National semifinals: region indexes, the overall #1's region against the #4's, #2's against #3's. */
  semis: [[number, number], [number, number]];
}

export const REGION_COUNT = 4;
const HARD = 1000;
const SOFT = 3;

export const lineOf = (seed: number) => Math.ceil(seed / REGION_COUNT);

/** S-curve region (0-based) for a seed-list position: odd lines left to right, even lines right to left. */
export function sCurveRegion(seed: number): number {
  const k = (seed - 1) % REGION_COUNT;
  return lineOf(seed) % 2 === 1 ? k : REGION_COUNT - 1 - k;
}

/** Round in which two lines of one region can first meet: 1 = round 1, 2 = round 2, 3 = regional final. */
export function meetRound(a: number, b: number): 1 | 2 | 3 {
  const pair = `${Math.min(a, b)}${Math.max(a, b)}`;
  if (pair === "36" || pair === "45") return 1;
  const half = (l: number) => (l === 1 || l === 4 || l === 5 ? 0 : 1);
  return half(a) === half(b) ? 2 : 3;
}

function pairConflicts(input: BracketingInput, u: Entry, lu: number, v: Entry, lv: number): Conflict[] {
  const round = meetRound(lu, lv);
  const out: Conflict[] = [];
  for (const a of u.teams) {
    for (const b of v.teams) {
      const ca = input.conferenceOf(a);
      const met = input.meetings(a, b);
      if (ca !== null && ca === input.conferenceOf(b)) {
        if (round < (met >= 2 ? 3 : 2)) out.push({ a: u.seed, b: v.seed, kind: "conference" });
        else if (lu <= SEPARATE_LINES && lv <= SEPARATE_LINES && input.topFour(a) && input.topFour(b)) out.push({ a: u.seed, b: v.seed, kind: "top-four" });
      } else if (met > 0 && round === 1) out.push({ a: u.seed, b: v.seed, kind: "rematch" });
    }
  }
  return out;
}

const cost = (cs: readonly Conflict[]) => cs.reduce((s, c) => s + (c.kind === "rematch" ? SOFT : HARD), 0);

function permutations(n: number): number[][] {
  if (n === 0) return [[]];
  const out: number[][] = [];
  for (const p of permutations(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}
const PERMS = permutations(REGION_COUNT);

interface Search {
  cost: number;
  /** regions[r][line − 1] = seed-list position. */
  regions: number[][];
}

/** Best region assignment with every line's entries fixed (lines[l] sorted by seed). */
export function searchRegions(input: BracketingInput, lines: Entry[][], ceiling = Infinity): Search {
  const lineOfSeed = new Map(lines.flatMap((es, l) => es.map((e) => [e.seed, l + 1] as const)));
  const bySeed = new Map(lines.flat().map((e) => [e.seed, e]));
  const n = bySeed.size + 1;
  const memo = new Float64Array(n * n).fill(-1);
  const pairCost = (s: number, e: Entry) => {
    const k = s * n + e.seed;
    let c = memo[k];
    if (c < 0) memo[k] = c = cost(pairConflicts(input, bySeed.get(s)!, lineOfSeed.get(s)!, e, lineOfSeed.get(e.seed)!));
    return c;
  };
  // Moving an entry off its S-curve region (its place in its line's seed order) costs more on the top lines.
  const lineCost = (l: number, p: readonly number[], placed: readonly number[][]) => {
    const moveWeight = l + 1 <= SEPARATE_LINES ? 4 : 1;
    let c = 0;
    lines[l].forEach((e, k) => {
      if (p[k] !== (l % 2 === 0 ? k : REGION_COUNT - 1 - k)) c += moveWeight;
      for (const s of placed[p[k]]) c += pairCost(s, e);
    });
    return c;
  };

  // Lower bound for the lines still to place: each line's cheapest order against what's placed, plus each pair of
  // unplaced lines' cheapest relative order between themselves (every term of the total is at least its minimum).
  const pairMin: number[][] = Array.from({ length: LINES }, () => new Array<number>(LINES).fill(0));
  for (let l = 0; l < LINES; l++)
    for (let m = l + 1; m < LINES; m++) {
      let min = Infinity;
      for (const p of PERMS) {
        let c = 0;
        lines[m].forEach((e, k) => {
          const other = lines[l][p[k]];
          if (other) c += pairCost(other.seed, e);
        });
        min = Math.min(min, c);
      }
      pairMin[l][m] = min;
    }
  const placed: number[][] = Array.from({ length: REGION_COUNT }, () => []);
  // A caller with a solution already in hand passes its cost: anything not cheaper is pruned (and `regions` stays empty).
  let best: Search = { cost: ceiling, regions: [] };
  const bound = (from: number) => {
    let b = 0;
    for (let l = from; l < LINES; l++) {
      b += Math.min(...PERMS.map((p) => lineCost(l, p, placed)));
      for (let m = l + 1; m < LINES; m++) b += pairMin[l][m];
    }
    return b;
  };
  const dfs = (l: number, acc: number) => {
    if (l === LINES) {
      if (acc < best.cost) best = { cost: acc, regions: placed.map((r) => [...r]) };
      return;
    }
    const options = PERMS.map((p) => ({ p, c: lineCost(l, p, placed) })).sort((x, y) => x.c - y.c);
    for (const { p, c } of options) {
      if (acc + c >= best.cost) break;
      lines[l].forEach((e, k) => placed[p[k]].push(e.seed));
      if (acc + c + bound(l + 1) < best.cost) dfs(l + 1, acc + c);
      lines[l].forEach((_, k) => placed[p[k]].pop());
    }
  };
  dfs(0, 0);
  return best;
}

/** Cost of moving one entry up or down a seed line (more than any region move, less than one hard break). */
const LINE_MOVE = 50;
/** At most this many line swaps. */
const MAX_LINE_SWAPS = 3;

export function buildRegions(input: BracketingInput): Bracketing {
  const entries = [...input.entries].sort((a, b) => a.seed - b.seed);
  if (entries.length !== REGION_COUNT * LINES) throw new Error(`bracketing needs ${REGION_COUNT * LINES} entries, got ${entries.length}`);
  const bySeed = new Map(entries.map((e) => [e.seed, e]));
  let lines = Array.from({ length: LINES }, (_, l) => entries.slice(l * REGION_COUNT, (l + 1) * REGION_COUNT));
  let best = searchRegions(input, lines);
  // Basketball moves a team a line up or down when the principles can't be met otherwise: swap one entry with one on
  // the next line, greedily, while a hard break remains and a swap lowers the total.
  for (let swaps = 0; swaps < MAX_LINE_SWAPS && best.cost >= HARD; swaps++) {
    let next: { lines: Entry[][]; search: Search } | null = null;
    const clashing = new Set(
      best.regions.flatMap((r) =>
        r.flatMap((s, i) => r.slice(0, i).flatMap((t, j) => pairConflicts(input, bySeed.get(t)!, j + 1, bySeed.get(s)!, i + 1).filter((c) => c.kind !== "rematch").flatMap((c) => [c.a, c.b]))),
      ),
    );
    for (let l = 0; l + 1 < LINES; l++) {
      for (let i = 0; i < REGION_COUNT; i++) {
        for (let j = 0; j < REGION_COUNT; j++) {
          if (!clashing.has(lines[l][i].seed) && !clashing.has(lines[l + 1][j].seed)) continue;
          const trial = lines.map((es) => [...es]);
          [trial[l][i], trial[l + 1][j]] = [trial[l + 1][j], trial[l][i]];
          trial[l].sort((a, b) => a.seed - b.seed);
          trial[l + 1].sort((a, b) => a.seed - b.seed);
          // Must beat the current best after paying for one more line move, and any better swap found so far (costs
          // here leave out line moves: every candidate in this pass has the same number).
          const ceiling = Math.min(best.cost - LINE_MOVE, next ? next.search.cost : Infinity);
          if (ceiling <= 0) continue;
          const search = searchRegions(input, trial, ceiling);
          if (search.regions.length) next = { lines: trial, search };
        }
      }
    }
    if (!next) break;
    lines = next.lines;
    best = next.search;
  }

  const regions = best.regions;
  const lineOfSeed = new Map(lines.flatMap((es, l) => es.map((e) => [e.seed, l + 1] as const)));
  const regionOf = new Map<number, number>();
  regions.forEach((r, i) => r.forEach((s) => regionOf.set(s, i)));
  const conflicts: Conflict[] = [];
  for (const r of regions)
    for (let i = 0; i < r.length; i++)
      for (let j = 0; j < i; j++) conflicts.push(...pairConflicts(input, bySeed.get(r[j])!, j + 1, bySeed.get(r[i])!, i + 1));
  const byTop = [0, 1, 2, 3].sort((a, b) => regions[a][0] - regions[b][0]);
  return {
    regions,
    regionOf,
    moved: entries.filter((e) => regionOf.get(e.seed) !== sCurveRegion(e.seed)).map((e) => e.seed),
    lineMoved: entries.filter((e) => lineOfSeed.get(e.seed) !== lineOf(e.seed)).map((e) => e.seed),
    conflicts,
    semis: [
      [byTop[0], byTop[3]],
      [byTop[1], byTop[2]],
    ],
  };
}
