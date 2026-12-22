// Server-side data for the homepage: a short summary of every playoff model's newest field (each engine run once
// here with its default settings, so the homepage ships a few KB instead of six seasons of games) plus the latest
// rankings for the slider teaser. Cached indefinitely under the rankings tag; the cron route invalidates it.

import { cacheLife, cacheTag } from "next/cache";
import { computePlayoff } from "../coefficient/engine";
import { FORMATS, DEFAULT_FORMAT, SCORING_CONFIG } from "../coefficient/config";
import { getCoefficientData, getCoefficientSeasons } from "../coefficient/data";
import { getLatestWeek, getWeekData, RANKINGS_TAG } from "../rankings/data";
import { rankTeams, type TeamInput } from "../rankings/rank";
import { runBasketballPlayoff } from "../playoff-models/basketball/run";
import { getBasketballPageData, getBasketballSeasons } from "../playoff-models/basketball/data";
import { BYES as FCS_BYES } from "../playoff-models/fcs/config";
import { getFcsPageData, getFcsSeasons } from "../playoff-models/fcs/data";
import type { LatLon } from "../playoff-models/fcs/pairing";
import { runFcsPlayoff } from "../playoff-models/fcs/run";
import { HOCKEY_FORMAT } from "../playoff-models/npi/config";
import { getCommitteeRanks, getNpiPageData, getNpiSeasons } from "../playoff-models/npi/data";
import { runNpiPlayoff } from "../playoff-models/npi/run";
import { BYES as PAIRWISE_BYES, PAIRWISE_DEFAULTS } from "../playoff-models/pairwise/config";
import { getPairwisePageData, getPairwiseSeasons } from "../playoff-models/pairwise/data";
import { runPairwisePlayoff } from "../playoff-models/pairwise/run";
import { BYES as PSI_BYES, PSI_DEFAULTS, type PanelModel } from "../playoff-models/psi/config";
import { getPsiPageData, getPsiSeasons } from "../playoff-models/psi/data";
import { runPsiPlayoff } from "../playoff-models/psi/run";
import { BYES as WAB_BYES } from "../playoff-models/wab/config";
import { getWabPageData, getWabSeasons } from "../playoff-models/wab/data";
import { runWabPlayoff } from "../playoff-models/wab/run";
import { summarizeField, type ModelSummary, type SummaryInput } from "./summary";

/** Lines 1–2 of four regions skip round 1 on the Selection Sunday seed list. */
const BASKETBALL_BYES = 8;

export interface HomeData {
  /** By registry slug; a model with no data yet is missing. */
  models: Record<string, ModelSummary>;
  rankings: { season: number; week: number; teams: TeamInput[] } | null;
}

const num = <T>(o: Record<number, T>) => new Map(Object.entries(o).map(([id, v]) => [Number(id), v]));
const cfbdIds = (teams: SummaryInput["teams"]) => new Map(Object.entries(teams).map(([id, t]) => [Number(id), t.cfbdId]));

/** Committee and résumé ranks for the same stored week. */
async function comparison(season: number, week: number) {
  const [committee, weekData] = await Promise.all([getCommitteeRanks(season, week), getWeekData(season, week)]);
  const resume = new Map<number, number>();
  if (weekData.found) for (const t of rankTeams(weekData.teams, 50)) if (t.resumeRank !== null) resume.set(t.id, t.resumeRank);
  return { committee, resume };
}

async function psi(): Promise<ModelSummary | null> {
  const [season] = await getPsiSeasons();
  const data = season === undefined ? null : await getPsiPageData(season, null);
  if (!data) return null;
  const ratings = new Map(Object.entries(data.ratings).map(([m, r]) => [m as PanelModel, num(r)]));
  const out = runPsiPlayoff({ ...data, ratings, cfbdIds: cfbdIds(data.teams), overrides: data.overrides });
  const { selection } = out;
  return summarizeField({
    slug: "psi",
    ...data,
    seeds: selection.field,
    field: selection.field,
    byes: PSI_BYES[PSI_DEFAULTS.fieldSize],
    champions: selection.championBids,
    lastIn: selection.lastIn,
    firstOut: selection.firstOut,
    ...(await comparison(data.season, data.week)),
  });
}

async function npi(): Promise<ModelSummary | null> {
  const [season] = await getNpiSeasons();
  const data = season === undefined ? null : await getNpiPageData(season, null);
  if (!data) return null;
  const { selection } = runNpiPlayoff({
    games: data.games,
    fbs: data.fbs,
    week: data.week,
    lastRegularWeek: data.weeks[data.weeks.length - 1],
    conferenceOffsets: num(data.conferenceOffsets),
  });
  const field = [...selection.field].sort((a, b) => a.seed! - b.seed!).map((r) => r.teamId);
  return summarizeField({
    slug: "ncaa-hockey",
    ...data,
    seeds: field,
    field,
    byes: HOCKEY_FORMAT.byes,
    champions: new Set(selection.field.filter((r) => r.autoBid).map((r) => r.teamId)),
    lastIn: selection.lastIn.map((b) => b.row.teamId),
    firstOut: selection.firstOut.map((b) => b.row.teamId),
    ...(await comparison(data.season, data.week)),
  });
}

async function pairwise(): Promise<ModelSummary | null> {
  const [season] = await getPairwiseSeasons();
  const data = season === undefined ? null : await getPairwisePageData(season, null);
  if (!data) return null;
  const { selection } = runPairwisePlayoff({ ...data, rating: num(data.rating), overrides: data.overrides });
  return summarizeField({
    slug: "pairwise",
    ...data,
    seeds: selection.field,
    field: selection.field,
    byes: PAIRWISE_BYES[PAIRWISE_DEFAULTS.fieldSize],
    champions: selection.championBids,
    lastIn: selection.lastIn,
    firstOut: selection.firstOut,
    ...(await comparison(data.season, data.week)),
  });
}

async function fcs(): Promise<ModelSummary | null> {
  const [season] = await getFcsSeasons();
  const data = season === undefined ? null : await getFcsPageData(season, null);
  if (!data) return null;
  const { selection } = runFcsPlayoff({
    ...data,
    resume: num(data.resume),
    bestNoPriorRank: num(data.bestNoPriorRank),
    locations: num(data.locations) as Map<number, LatLon>,
    cfbdIds: cfbdIds(data.teams),
    overrides: data.overrides,
  });
  return summarizeField({
    slug: "fcs",
    ...data,
    seeds: selection.field,
    field: selection.field,
    byes: FCS_BYES,
    champions: new Set([...selection.bid].filter(([, b]) => b === "champion").map(([id]) => id)),
    lastIn: selection.lastIn,
    firstOut: selection.firstOut,
    ...(await comparison(data.season, data.week)),
  });
}

async function basketball(): Promise<ModelSummary | null> {
  const [season] = await getBasketballSeasons();
  const data = season === undefined ? null : await getBasketballPageData(season, null);
  if (!data) return null;
  const { selection } = runBasketballPlayoff({
    ...data,
    resume: num(data.resume),
    bestRank: num(data.bestRank),
    cfbdIds: cfbdIds(data.teams),
    overrides: data.overrides,
  });
  const seeds = [...selection.entries].sort((a, b) => a.seed - b.seed).map((e) => e.teams[0]);
  return summarizeField({
    slug: "ncaa-basketball",
    ...data,
    seeds,
    field: selection.field,
    byes: BASKETBALL_BYES,
    champions: new Set([...selection.bid].filter(([, b]) => b === "champion").map(([id]) => id)),
    lastIn: selection.lastIn,
    firstOut: selection.firstOut,
    ...(await comparison(data.season, data.week)),
  });
}

async function wab(): Promise<ModelSummary | null> {
  const [season] = await getWabSeasons();
  const data = season === undefined ? null : await getWabPageData(season, null);
  if (!data) return null;
  const ratings = new Map(Object.entries(data.ratings).map(([m, r]) => [m as PanelModel, num(r)]));
  const { selection, lines } = runWabPlayoff({ ...data, wab: num(data.wab), ratings });
  return summarizeField({
    slug: "wab",
    ...data,
    seeds: lines.map(([id]) => id),
    field: selection.field,
    byes: WAB_BYES,
    champions: selection.championBids,
    lastIn: selection.lastIn,
    firstOut: selection.firstOut,
    ...(await comparison(data.season, data.week)),
  });
}

async function uefa(): Promise<ModelSummary | null> {
  const [season] = await getCoefficientSeasons();
  const data = season === undefined ? null : await getCoefficientData(season);
  if (!data) return null;
  const result = computePlayoff(data.dataset, season, FORMATS[DEFAULT_FORMAT], SCORING_CONFIG);
  const field = [...result.field].sort((a, b) => a.seed - b.seed);
  return summarizeField({
    slug: "uefa",
    season,
    week: data.throughWeek,
    seeds: field.map((t) => t.teamId),
    field: field.map((t) => t.teamId),
    byes: result.byes,
    champions: new Set(field.filter((t) => t.champion).map((t) => t.teamId)),
    lastIn: [],
    firstOut: [],
    bids: result.conferences.filter((c) => c.bids > 0).map((c) => ({ conference: c.conference, bids: c.bids })),
    teams: data.teams,
    fbs: data.dataset.fbs[season] ?? [],
    ...(await comparison(season, data.throughWeek)),
  });
}

/** Strips what the teaser doesn't draw (model details, reference ranks). */
const slim = (t: TeamInput): TeamInput => ({ ...t, details: undefined, reference: undefined });

export async function getHomeData(): Promise<HomeData> {
  "use cache";
  cacheLife("max");
  cacheTag(RANKINGS_TAG);
  const summaries = await Promise.all([uefa(), npi(), psi(), pairwise(), fcs(), basketball(), wab()]);
  const models: Record<string, ModelSummary> = {};
  for (const s of summaries) if (s) models[s.slug] = s;
  const latest = await getLatestWeek();
  const week = latest ? await getWeekData(latest.season, latest.week) : null;
  return {
    models,
    rankings: latest && week?.found ? { ...latest, teams: week.teams.map(slim) } : null,
  };
}
