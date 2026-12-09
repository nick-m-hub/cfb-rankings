// NPI Playoff ("NCAA Hockey" model) selection and seeding, the way the NCAA picks the hockey tournament:
// the highest-NPI conference champions get automatic bids, everyone else is at-large by NPI, and the whole
// field is seeded strictly by NPI (automatic qualifiers are not moved). Pure, runs in the browser.
//
// - Conferences use the Coefficient Playoff's membership rule (`membership`, under 8 FBS members = independent),
//   so independents (and the 2024–25 two-team Pac-12) can only get in at-large.
// - Champion: the conference title game winner once it has been played. Title games are found over the whole
//   regular season (`titleGames` needs every conference game; e.g. 2025's Army–Navy came a week after the
//   title games) and count only if played by the selected week. Otherwise the best conference record wins,
//   NPI breaking ties. A user override wins over both.
// - Order ties (equal NPI): more wins, then lower team id, so output is deterministic.
// - Bracket: first round pairs the non-bye seeds high vs low (9v24 … 16v17 in a 24/8 format), higher seed
//   hosts; the byes and first-round winners then play a fixed standard bracket (1 vs 16/17 winner, 8 vs 9/24
//   winner, …), never reseeded.

import { SCORING_CONFIG } from "../../coefficient/config";
import { firstRoundPairs, membership, standings, titleGames, type CGame } from "../../coefficient/engine";
import { BUBBLE_SIZE, type NpiFormat } from "./config";

export type ChampionBy = "title game" | "record" | "leader" | "override";

export interface ChampionInfo {
  conference: string;
  teamId: number;
  by: ChampionBy;
  /** Members, best conference record first (the override choices). */
  members: number[];
}

export interface NpiTeamRow {
  teamId: number;
  /** 1-based NPI rank among rated FBS teams. */
  rank: number;
  npi: number;
  /** Effective conference (null = independent, including conferences under the minimum size). */
  conference: string | null;
  wins: number;
  losses: number;
  confWins: number;
  confLosses: number;
  champion: boolean;
  autoBid: boolean;
  inField: boolean;
  seed: number | null;
}

/** A round-of-(byes + first-round winners) slot: a bye seed, or the winner of a first-round game. */
export type BracketSlot = { seed: number } | { game: [number, number] };

export interface Bracket {
  /** First-round games by seed, [higher seed (host), lower seed]. */
  firstRound: [number, number][];
  /** Second-round slots in bracket order; consecutive pairs meet, then winners of consecutive games, and so on. */
  slots: BracketSlot[];
}

export interface BubbleTeam {
  row: NpiTeamRow;
  /** NPI minus the cut line (the last at-large team's NPI). */
  gap: number;
}

export interface NpiSelection {
  /** Every rated FBS team, by NPI rank. */
  rows: NpiTeamRow[];
  /** The field, by seed. */
  field: NpiTeamRow[];
  champions: ChampionInfo[];
  /** NPI of the last at-large team in (null if no at-large spots). */
  cutLine: number | null;
  lastIn: BubbleTeam[];
  firstOut: BubbleTeam[];
  bracket: Bracket;
}

export interface SelectionInput {
  /** Regular-season games through the selected week (title games included). */
  games: readonly CGame[];
  /** The whole regular season's games, to find title games (defaults to `games`). */
  seasonGames?: readonly CGame[];
  /** FBS teams this season: [teamId, conference]. */
  fbs: readonly [number, string | null][];
  npi: ReadonlyMap<number, number>;
  format: NpiFormat;
  /** True once the selected week is the season's last regular week; only changes the label of record champions. */
  seasonComplete: boolean;
  /** Champion overrides by conference. Ignored if the team isn't in that conference. */
  overrides?: Readonly<Record<string, number>>;
  minConferenceSize?: number;
}

/** Standard bracket order for `n` (a power of two): 1, n, n/2, n/2+1, … so 1 and 2 can only meet in the final. */
export function bracketOrder(n: number): number[] {
  let order = [1];
  while (order.length < n) {
    const size = order.length * 2;
    order = order.flatMap((x) => [x, size + 1 - x]);
  }
  return order;
}

const isPow2 = (n: number) => n >= 1 && (n & (n - 1)) === 0;

/** Valid when (fieldSize − byes) is even and byes plus first-round winners is a power of two. */
export function validFormat(f: NpiFormat): boolean {
  if (f.byes < 0 || f.byes > f.fieldSize || f.autoBids < 0 || f.autoBids > f.fieldSize) return false;
  if ((f.fieldSize - f.byes) % 2 !== 0) return false;
  return isPow2(f.byes + (f.fieldSize - f.byes) / 2);
}

export function buildBracket(fieldSize: number, byes: number): Bracket {
  if (!validFormat({ fieldSize, byes, autoBids: 0 })) throw new Error(`invalid bracket: ${fieldSize} teams, ${byes} byes`);
  const firstRound = firstRoundPairs(fieldSize, byes);
  const slots = byes + firstRound.length;
  const bySlot = new Map<number, BracketSlot>();
  for (let k = 1; k <= byes; k++) bySlot.set(k, { seed: k });
  for (const pair of firstRound) bySlot.set(pair[0], { game: pair });
  return { firstRound, slots: bracketOrder(slots).map((k) => bySlot.get(k)!) };
}

export function selectField(input: SelectionInput): NpiSelection {
  const { games, fbs, npi, format, seasonComplete, overrides = {} } = input;
  if (!validFormat(format)) throw new Error(`invalid format ${JSON.stringify(format)}`);
  const m = membership(fbs, input.minConferenceSize ?? SCORING_CONFIG.minConferenceSize);
  const { rec } = standings(games, m);
  const through = games.reduce((w, g) => Math.max(w, g.w), 0);
  const titles = new Map([...titleGames(input.seasonGames ?? games, m)].filter(([, g]) => g.w <= through));
  const npiOf = (id: number) => npi.get(id) ?? -Infinity;
  const winsOf = (id: number) => rec.get(id)?.wins ?? 0;
  const byNpi = (a: number, b: number) => npiOf(b) - npiOf(a) || winsOf(b) - winsOf(a) || a - b;
  const confPct = (id: number) => {
    const r = rec.get(id);
    if (!r || r.confWins + r.confLosses === 0) return -1;
    return r.confWins / (r.confWins + r.confLosses);
  };

  const champions: ChampionInfo[] = [];
  for (const [conference, ids] of [...m.members].sort((a, b) => a[0].localeCompare(b[0]))) {
    const members = [...ids].sort((a, b) => confPct(b) - confPct(a) || byNpi(a, b));
    const over = overrides[conference];
    const game = titles.get(conference);
    let teamId = members[0];
    let by: ChampionBy = seasonComplete ? "record" : "leader";
    if (over !== undefined && ids.includes(over)) {
      teamId = over;
      by = "override";
    } else if (game && game.hp !== game.ap) {
      teamId = game.hp > game.ap ? game.h : game.a;
      by = "title game";
    }
    champions.push({ conference, teamId, by, members });
  }
  const championIds = new Set(champions.map((c) => c.teamId));

  // Rated teams only (an FBS team with no games yet has no NPI).
  const rated = fbs.map(([id]) => id).filter((id) => npi.has(id)).sort(byNpi);
  const autoBids = new Set(
    champions
      .map((c) => c.teamId)
      .filter((id) => npi.has(id))
      .sort(byNpi)
      .slice(0, format.autoBids),
  );
  const atLarge: number[] = [];
  for (const id of rated) {
    if (autoBids.size + atLarge.length >= format.fieldSize) break;
    if (!autoBids.has(id)) atLarge.push(id);
  }
  const inField = new Set([...autoBids, ...atLarge]);
  const seeds = new Map([...inField].sort(byNpi).map((id, i) => [id, i + 1]));

  const rows: NpiTeamRow[] = rated.map((teamId, i) => {
    const r = rec.get(teamId);
    return {
      teamId,
      rank: i + 1,
      npi: npi.get(teamId)!,
      conference: m.conf.get(teamId) ?? null,
      wins: r?.wins ?? 0,
      losses: r?.losses ?? 0,
      confWins: r?.confWins ?? 0,
      confLosses: r?.confLosses ?? 0,
      champion: championIds.has(teamId),
      autoBid: autoBids.has(teamId),
      inField: inField.has(teamId),
      seed: seeds.get(teamId) ?? null,
    };
  });
  const rowOf = new Map(rows.map((r) => [r.teamId, r]));
  const field = rows.filter((r) => r.inField).sort((a, b) => a.seed! - b.seed!);

  const cutLine = atLarge.length ? npi.get(atLarge[atLarge.length - 1])! : null;
  const gap = (row: NpiTeamRow) => (cutLine === null ? 0 : row.npi - cutLine);
  const lastIn = atLarge.slice(-BUBBLE_SIZE).map((id) => ({ row: rowOf.get(id)!, gap: gap(rowOf.get(id)!) }));
  const firstOut = rows
    .filter((r) => !r.inField)
    .slice(0, BUBBLE_SIZE)
    .map((row) => ({ row, gap: gap(row) }));

  return { rows, field, champions, cutLine, lastIn, firstOut, bracket: buildBracket(format.fieldSize, format.byes) };
}
