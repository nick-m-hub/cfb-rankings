// PSI field selection: champion bids for the highest-PSI conference champions, at-large by PSI, seeds straight from
// PSI (a champion bid guarantees entry, not seeding). Pure.
//
// - Conferences use the Coefficient Playoff's membership rule (under 8 FBS members = independent), with each
//   season's conference from team_seasons. Independents can't earn champion bids.
// - Champion: a `champion_overrides` entry wins; else the conference title game winner once played by the
//   selected week (`titleGames`, found over the whole regular season; verified 2014–2025); else the best
//   conference win %, PSI breaking ties.

import { SCORING_CONFIG } from "../../coefficient/config";
import { membership, standings, titleGames, type CGame } from "../../coefficient/engine";
import { BUBBLE_SIZE } from "./config";

export type ChampionBy = "title game" | "record" | "leader" | "override";

export interface PsiChampion {
  conference: string;
  teamId: number;
  by: ChampionBy;
}

export interface SelectionInput {
  /** Regular-season games through the selected week. */
  games: readonly CGame[];
  /** The whole regular season (to find title games); defaults to `games`. */
  seasonGames?: readonly CGame[];
  fbs: readonly [number, string | null][];
  /** Rated teams in PSI order (best first). */
  order: readonly number[];
  fieldSize: number;
  championBids: number;
  /** True once the selected week is the last regular week (labels record champions "record", else "leader"). */
  seasonComplete: boolean;
  /** Conference -> team id; ignored unless the team is in that conference. */
  overrides?: Readonly<Record<string, number>>;
}

export interface PsiSelection {
  champions: PsiChampion[];
  /** Effective conference per FBS team (null = independent). */
  conference: Map<number, string | null>;
  /** Conference records (title games excluded). */
  confRecord: Map<number, { wins: number; losses: number }>;
  championBids: Set<number>;
  /** Field by seed. */
  field: number[];
  seed: Map<number, number>;
  lastIn: number[];
  firstOut: number[];
}

export function selectPsiField(input: SelectionInput): PsiSelection {
  const { games, fbs, order, fieldSize, championBids, overrides = {} } = input;
  const m = membership(fbs, SCORING_CONFIG.minConferenceSize);
  const { rec } = standings(games, m);
  const through = games.reduce((w, g) => Math.max(w, g.w), 0);
  const titles = new Map([...titleGames(input.seasonGames ?? games, m)].filter(([, g]) => g.w <= through));
  const pos = new Map(order.map((id, i) => [id, i]));
  const byPsi = (a: number, b: number) => (pos.get(a) ?? Infinity) - (pos.get(b) ?? Infinity) || a - b;
  const confPct = (id: number) => {
    const r = rec.get(id);
    if (!r || r.confWins + r.confLosses === 0) return -1;
    return r.confWins / (r.confWins + r.confLosses);
  };

  const champions: PsiChampion[] = [];
  for (const [conference, ids] of [...m.members].sort((a, b) => a[0].localeCompare(b[0]))) {
    const over = overrides[conference];
    const game = titles.get(conference);
    let teamId = [...ids].sort((a, b) => confPct(b) - confPct(a) || byPsi(a, b))[0];
    let by: ChampionBy = input.seasonComplete ? "record" : "leader";
    if (over !== undefined && ids.includes(over)) {
      teamId = over;
      by = "override";
    } else if (game && game.hp !== game.ap) {
      teamId = game.hp > game.ap ? game.h : game.a;
      by = "title game";
    }
    champions.push({ conference, teamId, by });
  }

  const bids = new Set(
    champions
      .map((c) => c.teamId)
      .filter((id) => pos.has(id))
      .sort(byPsi)
      .slice(0, championBids),
  );
  const atLarge: number[] = [];
  for (const id of order) {
    if (bids.size + atLarge.length >= fieldSize) break;
    if (!bids.has(id)) atLarge.push(id);
  }
  const inField = new Set([...bids, ...atLarge]);
  const field = [...inField].sort(byPsi);
  return {
    champions,
    conference: m.conf,
    confRecord: new Map([...rec].map(([id, r]) => [id, { wins: r.confWins, losses: r.confLosses }])),
    championBids: bids,
    field,
    seed: new Map(field.map((id, i) => [id, i + 1])),
    lastIn: atLarge.slice(-BUBBLE_SIZE),
    firstOut: order.filter((id) => !inField.has(id)).slice(0, BUBBLE_SIZE),
  };
}
