// One call from a season's games, wins above bubble and ratings to a selected, seeded and bracketed field. Shared by
// the page (in the browser), the homepage summary and scripts/wab-field.ts. Pure.
//
// - Who gets in: WAB only (the Resume Model's score: result minus a 24th-best team's chance of winning, summed). The
//   best `championBids` conference champions by WAB are guaranteed a spot, the rest go to the best WAB left.
// - Seeds: power only (median or average z-score across PSI's rating panel).
// - 28 teams: the bottom eight of the field by WAB play in, 21st v 28th … 24th v 25th, better WAB hosting. The other
//   20 teams take seeds 1–20; the four play-in winners take lines 21–24, ordered by each game's stronger team, so the
//   bracket is set before the play-in is played.

import type { CGame } from "../../coefficient/engine";
import { PANEL_MODELS, type PanelModel } from "../psi/config";
import { openSrs } from "../psi/open-srs";
import { powerScores, type PowerResult } from "../psi/power";
import { avoidConference, buildSeededBracket, type SeededBracket } from "../shared/bracket";
import { selectSeededField, type SeededSelection } from "../shared/select";
import { BRACKET_SIZE, BYES, PANEL, WAB_DEFAULTS, type WabConfig } from "./config";

export interface WabInput {
  /** Completed games of the season with an FBS team (postseason games are ignored). */
  games: readonly CGame[];
  fbs: readonly [number, string | null][];
  /** Count games through this stored week. */
  week: number;
  /** The last week before the field is set (see selectionWeeks). */
  lastRegularWeek: number;
  /** Wins above bubble per FBS team at `week`. */
  wab: ReadonlyMap<number, number>;
  /** Raw CFBD ratings at `week`, per panel model. */
  ratings: ReadonlyMap<PanelModel, ReadonlyMap<number, number>>;
  config?: WabConfig;
  /** Conference -> team id (already resolved from CFBD ids). */
  overrides?: Readonly<Record<string, number>>;
}

export interface WabRow {
  teamId: number;
  wins: number;
  losses: number;
  wab: number;
  wabRank: number;
  /** Median or average panel z (null = too few models rate the team). */
  powerZ: number | null;
  powerRank: number | null;
  modelRanks: Partial<Record<PanelModel, number>>;
}

export interface PlayInGame {
  /** Bracket line the winner takes. */
  seed: number;
  /** Better WAB. */
  host: number;
  visitor: number;
  sameConference: boolean;
}

export interface WabPlayoff {
  config: WabConfig;
  /** Every rated FBS team in WAB order. */
  rows: WabRow[];
  /** `field` is in WAB order, and its `seed` is the place in that order. Bracket lines are `lines`. */
  selection: SeededSelection;
  /** Teams per bracket line, seed 1 first: one team, or a play-in game's two (host first). */
  lines: number[][];
  playIn: PlayInGame[];
  /** Null until enough teams are rated to fill the field. */
  bracket: SeededBracket | null;
  power: PowerResult;
}

export function runWabPlayoff(input: WabInput): WabPlayoff {
  const config = input.config ?? WAB_DEFAULTS;
  const regular = input.games.filter((g) => !g.post);
  const games = regular.filter((g) => g.w <= input.week);
  const fbsIds = input.fbs.map(([id]) => id);

  const srs = openSrs(games, new Set(fbsIds), { marginCap: PANEL.marginCap, ridge: PANEL.ridge });
  const ratings = new Map(input.ratings).set("Open SRS", srs.ratings);
  const power = powerScores(fbsIds, ratings, PANEL_MODELS, srs.ratings, PANEL.minModels, config.seedBy);
  const powerZ = (id: number) => power.teams.get(id)?.powerZ ?? null;
  const wab = (id: number) => input.wab.get(id)!;

  const byPower = (a: number, b: number) => (powerZ(b) ?? -Infinity) - (powerZ(a) ?? -Infinity) || wab(b) - wab(a) || a - b;
  const order = fbsIds.filter((id) => input.wab.has(id)).sort((a, b) => wab(b) - wab(a) || byPower(a, b));

  const selection = selectSeededField({
    games,
    seasonGames: regular,
    fbs: input.fbs,
    order,
    fieldSize: config.fieldSize,
    championBids: config.championBids,
    seasonComplete: input.week >= input.lastRegularWeek,
    overrides: input.overrides,
  });

  const full = selection.field.length === config.fieldSize;
  const { lines, playIn } = full ? seedLines(selection, config, byPower) : { lines: [], playIn: [] };
  const conf = (id: number) => selection.conference.get(id) ?? null;
  const bracket = full
    ? buildSeededBracket(BRACKET_SIZE, BYES, (seed) => lines[seed - 1].map(conf), { avoid: config.avoidConference, maxDistance: PANEL.maxSwapDistance })
    : null;

  // Records and ranks for display.
  const rec = new Map(fbsIds.map((id) => [id, { wins: 0, losses: 0 }]));
  for (const g of games) {
    if (g.hp === g.ap) continue;
    const [w, l] = g.hp > g.ap ? [g.h, g.a] : [g.a, g.h];
    if (rec.has(w)) rec.get(w)!.wins++;
    if (rec.has(l)) rec.get(l)!.losses++;
  }
  const powerRank = new Map(fbsIds.filter((id) => powerZ(id) !== null && input.wab.has(id)).sort(byPower).map((id, i) => [id, i + 1]));
  const rows = order.map((teamId, i): WabRow => {
    const modelRanks: WabRow["modelRanks"] = {};
    for (const m of power.models) {
      const r = power.ranks.get(m)!.get(teamId);
      if (r !== undefined) modelRanks[m] = r;
    }
    return { teamId, ...rec.get(teamId)!, wab: wab(teamId), wabRank: i + 1, powerZ: powerZ(teamId), powerRank: powerRank.get(teamId) ?? null, modelRanks };
  });
  return { config, rows, selection, lines, playIn, bracket, power };
}

function seedLines(selection: SeededSelection, config: WabConfig, byPower: (a: number, b: number) => number): { lines: number[][]; playIn: PlayInGame[] } {
  const { field } = selection; // WAB order
  const games = config.fieldSize - BRACKET_SIZE;
  const locked = field.slice(0, BRACKET_SIZE - games).sort(byPower);
  const lines = locked.map((id) => [id]);
  if (games === 0) return { lines, playIn: [] };

  // Places 21–28 by WAB: 21 v 28, 22 v 27, 23 v 26, 24 v 25.
  const at = (place: number) => field[place - 1];
  const conf = (place: number) => selection.conference.get(at(place)) ?? null;
  const pairs = Array.from({ length: games }, (_, i): [number, number] => [BRACKET_SIZE - games + 1 + i, config.fieldSize - i]);
  const placed = config.avoidConference ? avoidConference(pairs, conf, PANEL.maxSwapDistance).placed : new Map(pairs.map(([, lo]) => [lo, lo]));
  const drawn = pairs.map(([hi, slot]) => {
    const lo = placed.get(slot)!;
    return { host: at(hi), visitor: at(lo), sameConference: conf(hi) !== null && conf(hi) === conf(lo) };
  });
  const best = (g: { host: number; visitor: number }) => [g.host, g.visitor].sort(byPower)[0];
  const playIn = drawn.sort((a, b) => byPower(best(a), best(b))).map((g, i) => ({ seed: locked.length + 1 + i, ...g }));
  return { lines: [...lines, ...playIn.map((g) => [g.host, g.visitor])], playIn };
}
