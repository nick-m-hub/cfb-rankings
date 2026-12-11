// The homepage's short preview of each playoff model: top seeds, the bubble, and how the field compares with the
// committee (or our résumé ranking when there's no committee ranking that week). Pure and client-safe; the server
// builds one per model in lib/home/data.ts so the browser never runs the engines on the homepage.

import { isG6 } from "../g6";

/** The model the homepage shows first (Nick, 2026-12-11). */
export const DEFAULT_HOME_MODEL = "psi";

/** Seeds shown in the preview. */
export const PREVIEW_SEEDS = 6;
/** Bubble teams shown on each side of the cut line. */
export const PREVIEW_BUBBLE = 2;
/** "How many of the comparison ranking's top N made this field." */
export const COMPARE_TOP = 12;
/** Teams the comparison ranking has in its top N that this field leaves out. */
export const LEFT_OUT_TOP = 25;
/** Left-out teams named in the preview. */
export const LEFT_OUT_SHOWN = 3;

export interface HomeTeam {
  id: number;
  name: string;
  cfbdId: number | null;
  color: string | null;
}

export interface SeedLine {
  seed: number;
  team: HomeTeam;
  bye: boolean;
  champion: boolean;
}

export interface ModelSummary {
  slug: string;
  season: number;
  week: number;
  /** Teams selected (a First Four field counts all of its teams). */
  fieldSize: number;
  seeds: SeedLine[];
  /** Empty when the model has no cut line (the Coefficient Playoff picks by conference). */
  lastIn: HomeTeam[];
  firstOut: HomeTeam[];
  /** Bids per conference, most first (Coefficient Playoff only). */
  bids: { conference: string; bids: number }[] | null;
  /** G6 teams in the field. */
  g6: number;
  compare: {
    against: "committee" | "résumé";
    /** How many of the comparison ranking's top COMPARE_TOP are in the field. */
    topIn: number;
    /** Its top LEFT_OUT_TOP teams missing from the field, best first (at most LEFT_OUT_SHOWN). */
    leftOut: HomeTeam[];
    leftOutCount: number;
  } | null;
}

export interface SummaryInput {
  slug: string;
  season: number;
  week: number;
  /** Top seeds in order (at least PREVIEW_SEEDS when the field is full). */
  seeds: readonly number[];
  /** Every selected team. */
  field: readonly number[];
  byes: number;
  champions: ReadonlySet<number>;
  /** Weakest last: the preview shows the last PREVIEW_BUBBLE. */
  lastIn: readonly number[];
  /** Best first. */
  firstOut: readonly number[];
  bids?: { conference: string; bids: number }[] | null;
  teams: Readonly<Record<number, { name: string; cfbdId: number | null; color: string | null }>>;
  /** Stored conference per FBS team, for the G6 count. */
  fbs: readonly [number, string | null][];
  /** Committee rank per team, empty when there's none this week. */
  committee: ReadonlyMap<number, number>;
  /** Our résumé rank per team, the fallback comparison. */
  resume: ReadonlyMap<number, number>;
}

export function homeTeam(teams: SummaryInput["teams"], id: number): HomeTeam {
  const t = teams[id];
  return { id, name: t?.name ?? `Team ${id}`, cfbdId: t?.cfbdId ?? null, color: t?.color ?? null };
}

export function summarizeField(input: SummaryInput): ModelSummary {
  const team = (id: number) => homeTeam(input.teams, id);
  const inField = new Set(input.field);
  const conf = new Map(input.fbs);
  const g6 = input.field.filter((id) => isG6(conf.get(id) ?? null, team(id).name, input.season)).length;

  const against = input.committee.size > 0 ? "committee" : input.resume.size > 0 ? "résumé" : null;
  let compare: ModelSummary["compare"] = null;
  if (against) {
    const ranks = against === "committee" ? input.committee : input.resume;
    const ranked = [...ranks].sort((a, b) => a[1] - b[1]);
    const missing = ranked.filter(([id, r]) => r <= LEFT_OUT_TOP && !inField.has(id)).map(([id]) => id);
    compare = {
      against,
      topIn: ranked.filter(([id, r]) => r <= COMPARE_TOP && inField.has(id)).length,
      leftOut: missing.slice(0, LEFT_OUT_SHOWN).map(team),
      leftOutCount: missing.length,
    };
  }

  return {
    slug: input.slug,
    season: input.season,
    week: input.week,
    fieldSize: input.field.length,
    seeds: input.seeds.slice(0, PREVIEW_SEEDS).map((id, i) => ({
      seed: i + 1,
      team: team(id),
      bye: i < input.byes,
      champion: input.champions.has(id),
    })),
    lastIn: input.lastIn.slice(-PREVIEW_BUBBLE).map(team),
    firstOut: input.firstOut.slice(0, PREVIEW_BUBBLE).map(team),
    bids: input.bids ?? null,
    g6,
    compare,
  };
}
