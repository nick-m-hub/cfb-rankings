// Open SRS: the PSI model's own fully transparent margin rating. Pure.
//
// margin = r_home − r_away + HFA (HFA = 0 at neutral sites), margins capped at ±cap, solved jointly for every
// team's rating and one home-field value by least squares with a small ridge penalty on the team ratings (so the
// system is identifiable), then shifted so the FBS average is 0. Every completed regular-season game with at least
// one FBS team counts; every FCS team is pooled into a single "FCS" node.

export interface SrsGame {
  h: number;
  a: number;
  hp: number;
  ap: number;
  /** Neutral site. */
  n?: 1;
}

export interface OpenSrsResult {
  /** FBS teams that played at least one counted game, centered so their mean is 0. */
  ratings: Map<number, number>;
  /** The pooled FCS node's rating, on the same scale (null if no FBS–FCS games). */
  fcs: number | null;
  /** Fitted home-field points. */
  hfa: number;
  /** Games used. */
  games: number;
}

/** Solves A x = b in place (Gaussian elimination, partial pivoting). A is n×n, row-major. */
export function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) throw new Error("singular system");
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      if (f === 0) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}

export function openSrs(games: readonly SrsGame[], fbsIds: ReadonlySet<number>, opts: { marginCap: number; ridge: number }): OpenSrsResult {
  const ids = [...fbsIds].sort((a, b) => a - b);
  const idx = new Map(ids.map((id, i) => [id, i]));
  const FCS = ids.length;
  const HFA = ids.length + 1;
  const n = ids.length + 2;
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  const played = new Set<number>();
  let used = 0;
  let fcsGames = 0;

  for (const g of games) {
    const hi = idx.get(g.h) ?? FCS;
    const ai = idx.get(g.a) ?? FCS;
    if (hi === ai) continue; // FCS vs FCS (or a team against itself)
    const margin = Math.max(-opts.marginCap, Math.min(opts.marginCap, g.hp - g.ap));
    const x: [number, number][] = [
      [hi, 1],
      [ai, -1],
    ];
    if (!g.n) x.push([HFA, 1]);
    for (const [i, vi] of x) {
      b[i] += vi * margin;
      for (const [j, vj] of x) A[i][j] += vi * vj;
    }
    for (const t of [hi, ai]) if (t !== FCS) played.add(ids[t]);
    if (hi === FCS || ai === FCS) fcsGames++;
    used++;
  }
  for (let i = 0; i <= FCS; i++) A[i][i] += opts.ridge;
  // A tiny penalty on HFA too, only so a season with no home games (never real) stays solvable.
  A[HFA][HFA] += 1e-9;

  const x = solveLinear(A, b);
  const fbsPlayed = ids.filter((id) => played.has(id));
  const center = fbsPlayed.length ? fbsPlayed.reduce((s, id) => s + x[idx.get(id)!], 0) / fbsPlayed.length : 0;
  return {
    ratings: new Map(fbsPlayed.map((id) => [id, x[idx.get(id)!] - center])),
    fcs: fcsGames > 0 ? x[FCS] - center : null,
    hfa: x[HFA],
    games: used,
  };
}
