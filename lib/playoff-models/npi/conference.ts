// Conference strength from past seasons, UEFA style (Nick, 2026-12-08). One season of results can't tell
// conferences apart (each team plays only 3–4 non-conference games), so a results-only NPI overrates Group of Five
// teams. This rates each conference from the non-conference games of the previous seasons (the Coefficient
// Playoff's window: 5 seasons, 2020 skipped) plus this season's games so far (the caller passes this season,
// through the selected week, as one more season), and the engine adds that to every FBS opponent's NPI.
// This season alone was tested and rejected (2026-12-08): bowl log loss 0.009–0.012 worse at every shrinkage.
//
// 1. Fit: ridge regression on capped margins of FBS-vs-FBS games between different conferences in the window
//    (postseason included), one column per (season, conference) plus home field. A conference label of null is
//    the team alone. Points above or below an average group.
// 2. Members, not labels: a conference's offset is the mean, over its current FBS members, of each member's own
//    history (the strength of whatever conference it was in each past season). So a conference that took in
//    another league's teams inherits their history, like the Coefficient Playoff's member-based coefficient.
//    Teams with no FBS history in the window don't count toward the mean.
// 3. Centered so the average current FBS team is 0. Every member of a conference gets the conference's offset.
//
// Results only (scores), no models. Pure, so the script and page share it.

import type { CGame } from "../../coefficient/engine";
import { CONFERENCE_PRIOR } from "./config";

export interface PastSeason {
  season: number;
  fbs: readonly (readonly [number, string | null])[];
  games: readonly CGame[];
}

export interface ConferenceOffsets {
  /** Offset in points per current FBS team (its conference's). Missing = no history (treated as 0). */
  team: Map<number, number>;
  /** Offset in points per current conference label (null-conference teams are keyed `T<id>`). */
  conference: Map<string, number>;
  /** Seasons used, oldest first. */
  seasons: number[];
}

const group = (team: number, conference: string | null) => conference ?? `T${team}`;

/** Strength in points per `${season}|${group}`, from non-conference FBS-vs-FBS games. */
export function fitConferenceStrength(
  past: readonly PastSeason[],
  marginCap = CONFERENCE_PRIOR.marginCap,
  ridge = CONFERENCE_PRIOR.ridge,
): Map<string, number> {
  const cols = new Map<string, number>();
  const rows: { h: number; a: number; y: number; home: boolean }[] = [];
  for (const p of past) {
    const conf = new Map(p.fbs);
    for (const g of p.games) {
      if (!conf.has(g.h) || !conf.has(g.a)) continue;
      const gh = `${p.season}|${group(g.h, conf.get(g.h)!)}`;
      const ga = `${p.season}|${group(g.a, conf.get(g.a)!)}`;
      if (gh === ga) continue;
      for (const k of [gh, ga]) if (!cols.has(k)) cols.set(k, cols.size);
      rows.push({ h: cols.get(gh)!, a: cols.get(ga)!, y: Math.max(-marginCap, Math.min(marginCap, g.hp - g.ap)), home: g.n !== 1 });
    }
  }
  const G = cols.size;
  if (G === 0) return new Map();
  const n = G + 1; // last column = home field (not shrunk)
  const A = Array.from({ length: n }, () => new Float64Array(n));
  const b = new Float64Array(n);
  for (const r of rows) {
    const x: [number, number][] = [
      [r.h, 1],
      [r.a, -1],
    ];
    if (r.home) x.push([G, 1]);
    for (const [i, xi] of x) {
      b[i] += xi * r.y;
      for (const [j, xj] of x) A[i][j] += xi * xj;
    }
  }
  for (let i = 0; i < G; i++) A[i][i] += ridge;
  A[G][G] += 1e-6;
  const x = solve(A, b);
  return new Map([...cols].map(([k, i]) => [k, x[i]]));
}

/** Gaussian elimination with partial pivoting (small dense systems). Mutates its inputs. */
function solve(A: Float64Array[], b: Float64Array): Float64Array {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}

/** Offsets for the current season's FBS teams from `past` (the window's seasons, any order). */
export function conferenceOffsets(past: readonly PastSeason[], current: readonly (readonly [number, string | null])[]): ConferenceOffsets {
  const strength = fitConferenceStrength(past);
  // Each team's history: the mean strength of the group it was in, over the past seasons it was FBS.
  const history = new Map<number, number[]>();
  for (const p of past) {
    for (const [t, c] of p.fbs) {
      const s = strength.get(`${p.season}|${group(t, c)}`);
      if (s === undefined) continue;
      const l = history.get(t) ?? [];
      l.push(s);
      history.set(t, l);
    }
  }
  const mean = (xs: number[]) => xs.reduce((a, v) => a + v, 0) / xs.length;
  const members = new Map<string, number[]>();
  for (const [t, c] of current) {
    const h = history.get(t);
    if (!h) continue;
    const k = group(t, c);
    const l = members.get(k) ?? [];
    l.push(mean(h));
    members.set(k, l);
  }
  const raw = new Map([...members].map(([k, l]) => [k, mean(l)]));
  const team = new Map<number, number>();
  for (const [t, c] of current) {
    const v = raw.get(group(t, c));
    if (v !== undefined) team.set(t, v);
  }
  const center = team.size ? mean([...team.values()]) : 0;
  for (const [t, v] of team) team.set(t, v - center);
  const conference = new Map([...raw].map(([k, v]) => [k, v - center]));
  return { team, conference, seasons: [...new Set(past.map((p) => p.season))].sort((a, b) => a - b) };
}
