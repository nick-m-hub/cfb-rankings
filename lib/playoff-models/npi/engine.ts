// Football NPI: a football version of college hockey's NPI (the rating the NCAA uses to pick and seed the
// hockey tournament). Pure functions over game results only, no models, so it runs in the browser (the page's
// sliders recompute live) and can later rate what-if schedules.
//
// Per game, from the rated team's side:
//   adj    = margin − hfa at home, margin + hfa away, margin at a neutral site
//   result = winShare·(1 win, ½ tie, 0 loss) + (1 − winShare)·(0.5 + 0.5·tanh(adj / marginScale))
//   value  = resultWeight·result + (1 − resultWeight)·opponent NPI
// A team's NPI is the mean of its counted game values (0–1). Every FBS team starts at 0.5 and each pass rates
// every team from the previous pass's NPIs, until nothing moves by `tolerance` or `maxPasses` is hit. FCS
// opponents have a fixed NPI (`fcsRating`) and are never rated themselves.
//
// Conference adjustment (optional, conference.ts): each FBS opponent's NPI in the value above gets
// conferenceWeight · 0.5·tanh(offset / marginScale), where offset is its conference's strength in points from past
// seasons' non-conference games. It flows through the iteration, so a team's own NPI moves with its schedule.
//
// "A win can't hurt": a win whose value is below the team's NPI is left out. Losses (and ties) always count, and so
// do the team's best `minWins` wins (hockey's minimum-wins dial; without it an unbeaten team would count only its
// single best win). Within a pass this is solved exactly: sort the wins by value, best first, keep the first
// `minWins`, then keep adding them while each is at least the running mean. Dropping a below-mean value only raises the mean, so this is the fixed point of
// "drop wins below the NPI, recompute", and no counted win ends up below the team's NPI. The excluded set can
// still change between passes as opponents' NPIs move; after `freezeAfter` passes it is frozen, which leaves
// a linear contraction (factor ≤ 1 − resultWeight) that always converges.

import type { CGame } from "../../coefficient/engine";
import { NPI_DEFAULTS, type NpiConfig } from "./config";

export type Site = "home" | "away" | "neutral";

/** One game from one FBS team's side, after the final pass. */
export interface NpiGameRow {
  week: number;
  opponent: number;
  opponentFbs: boolean;
  site: Site;
  pointsFor: number;
  pointsAgainst: number;
  margin: number;
  adjMargin: number;
  result: number;
  opponentNpi: number;
  /** Conference adjustment added to the opponent's NPI (0 for FCS opponents or when off). */
  conferenceAdj: number;
  value: number;
  outcome: "W" | "L" | "T";
  /** Win left out by "a win can't hurt". */
  excluded: boolean;
}

export interface NpiResult {
  /** NPI per rated FBS team (teams with no counted games are absent). */
  npi: Map<number, number>;
  /** Every game per rated FBS team, in week order. */
  games: Map<number, NpiGameRow[]>;
  passes: number;
  converged: boolean;
  /** True when the excluded wins had to be frozen to converge. */
  frozen: boolean;
  /** Largest NPI change in the last pass. */
  maxDelta: number;
}

export function adjustedMargin(margin: number, site: Site, hfa: number): number {
  return site === "home" ? margin - hfa : site === "away" ? margin + hfa : margin;
}

/** The margin part of a game's result (the whole result when winShare is 0). */
export function gameResult(adjMargin: number, marginScale: number): number {
  return 0.5 + 0.5 * Math.tanh(adjMargin / marginScale);
}

interface Side {
  week: number;
  opp: number;
  oppFbs: boolean;
  /** Conference adjustment for this opponent (NPI units). */
  oppAdj: number;
  site: Site;
  pf: number;
  pa: number;
  adj: number;
  result: number;
  outcome: "W" | "L" | "T";
}

/**
 * Counted-game mean under "a win can't hurt", given each game's value. The best `minWins` wins always count.
 * Returns the NPI and the excluded flags.
 */
export function npiWithExclusions(values: readonly number[], isWin: readonly boolean[], minWins = 0): { npi: number; excluded: boolean[] } {
  let sum = 0;
  let n = 0;
  const wins: number[] = [];
  values.forEach((v, i) => {
    if (isWin[i]) wins.push(i);
    else {
      sum += v;
      n++;
    }
  });
  wins.sort((a, b) => values[b] - values[a] || a - b);
  const excluded = values.map(() => false);
  let k = 0;
  for (; k < wins.length; k++) {
    const v = values[wins[k]];
    if (k >= minWins && n > 0 && v < sum / n) break;
    sum += v;
    n++;
  }
  for (; k < wins.length; k++) excluded[wins[k]] = true;
  return { npi: n > 0 ? sum / n : 0.5, excluded };
}

/** NPI added to an opponent whose conference is `offset` points above average. */
export function conferenceAdjustment(offset: number, config: NpiConfig): number {
  return config.conferenceWeight * 0.5 * Math.tanh(offset / config.marginScale);
}

/**
 * Rate every FBS team in `fbs` from `games` (completed games; anything not involving an FBS team is ignored).
 * `conferenceOffsets` (points per FBS team, from conference.ts) turns on the conference adjustment. Pass `log` to
 * print the pass count.
 */
export function computeNpi(
  games: readonly CGame[],
  fbs: ReadonlySet<number>,
  config: NpiConfig = NPI_DEFAULTS,
  log?: (msg: string) => void,
  conferenceOffsets?: ReadonlyMap<number, number>,
): NpiResult {
  const adjOf = new Map<number, number>();
  if (conferenceOffsets && config.conferenceWeight !== 0) for (const [t, o] of conferenceOffsets) if (fbs.has(t)) adjOf.set(t, conferenceAdjustment(o, config));
  const sides = new Map<number, Side[]>();
  const add = (team: number, opp: number, site: Site, pf: number, pa: number, week: number) => {
    const list = sides.get(team) ?? [];
    const adj = adjustedMargin(pf - pa, site, config.hfa);
    list.push({
      week,
      opp,
      oppFbs: fbs.has(opp),
      oppAdj: adjOf.get(opp) ?? 0,
      site,
      pf,
      pa,
      adj,
      result: config.winShare * (pf > pa ? 1 : pf < pa ? 0 : 0.5) + (1 - config.winShare) * gameResult(adj, config.marginScale),
      outcome: pf > pa ? "W" : pf < pa ? "L" : "T",
    });
    sides.set(team, list);
  };
  for (const g of games) {
    const neutral = g.n === 1;
    if (fbs.has(g.h)) add(g.h, g.a, neutral ? "neutral" : "home", g.hp, g.ap, g.w);
    if (fbs.has(g.a)) add(g.a, g.h, neutral ? "neutral" : "away", g.ap, g.hp, g.w);
  }
  for (const list of sides.values()) list.sort((a, b) => a.week - b.week || a.opp - b.opp);

  const teams = [...sides.keys()].sort((a, b) => a - b);
  const rw = config.resultWeight;
  let prev = new Map<number, number>(teams.map((t) => [t, 0.5]));
  const oppNpi = (r: ReadonlyMap<number, number>, s: Side) => (s.oppFbs ? r.get(s.opp) ?? 0.5 : config.fcsRating);
  const values = (r: ReadonlyMap<number, number>, list: Side[]) => list.map((s) => rw * s.result + (1 - rw) * (oppNpi(r, s) + s.oppAdj));

  let frozenSets: Map<number, boolean[]> | null = null;
  let passes = 0;
  let maxDelta = Infinity;
  let lastExcluded = new Map<number, boolean[]>();
  while (passes < config.maxPasses && maxDelta >= config.tolerance) {
    if (frozenSets === null && passes > 0 && passes >= config.freezeAfter) frozenSets = lastExcluded;
    const next = new Map<number, number>();
    const excludedNow = new Map<number, boolean[]>();
    maxDelta = 0;
    for (const t of teams) {
      const list = sides.get(t)!;
      const v = values(prev, list);
      let npi: number;
      let excluded: boolean[];
      if (frozenSets) {
        excluded = frozenSets.get(t)!;
        let sum = 0;
        let n = 0;
        v.forEach((x, i) => {
          if (!excluded[i]) {
            sum += x;
            n++;
          }
        });
        npi = sum / n;
      } else {
        ({ npi, excluded } = npiWithExclusions(
          v,
          list.map((s) => s.outcome === "W"),
          config.minWins,
        ));
      }
      next.set(t, npi);
      excludedNow.set(t, excluded);
      maxDelta = Math.max(maxDelta, Math.abs(npi - prev.get(t)!));
    }
    prev = next;
    lastExcluded = excludedNow;
    passes++;
  }
  const converged = maxDelta < config.tolerance;
  log?.(`NPI: ${passes} passes, ${converged ? "converged" : "did not converge"} (max change ${maxDelta.toExponential(2)})${frozenSets ? ", excluded wins frozen" : ""}`);

  // Report each game against the final NPIs. Exclusions are the ones the final pass used.
  const out = new Map<number, NpiGameRow[]>();
  for (const t of teams) {
    const list = sides.get(t)!;
    const excluded = lastExcluded.get(t)!;
    out.set(
      t,
      list.map((s, i) => {
        const opponentNpi = oppNpi(prev, s);
        return {
          week: s.week,
          opponent: s.opp,
          opponentFbs: s.oppFbs,
          site: s.site,
          pointsFor: s.pf,
          pointsAgainst: s.pa,
          margin: s.pf - s.pa,
          adjMargin: s.adj,
          result: s.result,
          opponentNpi,
          conferenceAdj: s.oppAdj,
          value: rw * s.result + (1 - rw) * (opponentNpi + s.oppAdj),
          outcome: s.outcome,
          excluded: excluded[i],
        };
      }),
    );
  }
  return { npi: prev, games: out, passes, converged, frozen: frozenSets !== null, maxDelta };
}
