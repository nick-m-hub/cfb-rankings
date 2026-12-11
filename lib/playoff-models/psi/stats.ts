// Small numeric helpers for the PSI model. Pure.

/** Standard normal CDF Φ (Abramowitz–Stegun 7.1.26 via erf; max error ~1.5e-7). */
export function normalCdf(x: number): number {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

export function mean(xs: readonly number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

/** Population standard deviation (the z-scores here describe the whole FBS, not a sample). */
export function sd(xs: readonly number[]): number {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
}

/** z-scores of the values in `m`; empty if fewer than 2 values or no spread. */
export function zScores(m: ReadonlyMap<number, number>): Map<number, number> {
  const vals = [...m.values()];
  const out = new Map<number, number>();
  if (vals.length < 2) return out;
  const mu = mean(vals);
  const s = sd(vals);
  if (s === 0) return out;
  for (const [k, v] of m) out.set(k, (v - mu) / s);
  return out;
}

export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Poisson-binomial distribution: out[k] = P(exactly k successes) for independent trials with chances `ps`. */
export function poissonBinomial(ps: readonly number[]): number[] {
  let dist = [1];
  for (const p of ps) {
    const next = new Array<number>(dist.length + 1).fill(0);
    for (let k = 0; k < dist.length; k++) {
      next[k] += dist[k] * (1 - p);
      next[k + 1] += dist[k] * p;
    }
    dist = next;
  }
  return dist;
}

/** Ranks 1..n by `score` (higher first unless `ascending`); ties broken by `tiebreak`, then key. */
export function rankBy(m: ReadonlyMap<number, number>, ascending = false, tiebreak?: (a: number, b: number) => number): Map<number, number> {
  const ids = [...m.keys()].sort((a, b) => {
    const d = ascending ? m.get(a)! - m.get(b)! : m.get(b)! - m.get(a)!;
    return d || (tiebreak ? tiebreak(a, b) : 0) || a - b;
  });
  return new Map(ids.map((id, i) => [id, i + 1]));
}
