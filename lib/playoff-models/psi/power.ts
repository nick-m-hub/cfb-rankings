// PSI power score: the median z-score across a panel of independent computer ratings, so no single model
// dominates. The Bubble Playoff can use the average instead. Pure.

import type { PanelModel } from "./config";
import { mean, median, sd, zScores } from "./stats";

export interface PowerTeam {
  /** Median (or mean, see `combine`) panel z (null if fewer than `minModels` models rate the team). */
  powerZ: number | null;
  /** powerZ on the Open SRS points scale: powerZ · sd(Open SRS) + mean(Open SRS). */
  powerPts: number | null;
  /** This team's z in each panel model that rates it. */
  z: Partial<Record<PanelModel, number>>;
  /** Panel models in use that don't rate this team. */
  missing: PanelModel[];
}

export interface PowerResult {
  teams: Map<number, PowerTeam>;
  /** Models used (in the panel and with data). */
  models: PanelModel[];
  /** Each used model's rank per team (1 = best among FBS teams it rates). */
  ranks: Map<PanelModel, Map<number, number>>;
}

/**
 * `ratings`: raw values per model for FBS teams (higher is better). Models with no values are skipped.
 * `openSrs`: FBS Open SRS ratings, which set the points scale even when Open SRS isn't in the panel.
 */
export function powerScores(
  fbsIds: readonly number[],
  ratings: ReadonlyMap<PanelModel, ReadonlyMap<number, number>>,
  panel: readonly PanelModel[],
  openSrs: ReadonlyMap<number, number>,
  minModels: number,
  combine: "median" | "mean" = "median",
): PowerResult {
  const fbs = new Set(fbsIds);
  const models = panel.filter((m) => [...(ratings.get(m)?.keys() ?? [])].some((id) => fbs.has(id)));
  const zs = new Map<PanelModel, Map<number, number>>();
  const ranks = new Map<PanelModel, Map<number, number>>();
  for (const m of models) {
    const raw = new Map([...ratings.get(m)!].filter(([id, v]) => fbs.has(id) && Number.isFinite(v)));
    const z = zScores(raw);
    zs.set(m, z);
    const order = [...z.keys()].sort((a, b) => z.get(b)! - z.get(a)! || a - b);
    ranks.set(m, new Map(order.map((id, i) => [id, i + 1])));
  }
  const srsVals = [...openSrs.entries()].filter(([id]) => fbs.has(id)).map(([, v]) => v);
  const scaleSd = srsVals.length > 1 ? sd(srsVals) : 1;
  const scaleMean = srsVals.length ? mean(srsVals) : 0;

  const teams = new Map<number, PowerTeam>();
  for (const id of fbsIds) {
    const z: Partial<Record<PanelModel, number>> = {};
    const missing: PanelModel[] = [];
    for (const m of models) {
      const v = zs.get(m)!.get(id);
      if (v === undefined) missing.push(m);
      else z[m] = v;
    }
    const vals = Object.values(z) as number[];
    const powerZ = vals.length >= minModels ? (combine === "mean" ? mean(vals) : median(vals)) : null;
    teams.set(id, { powerZ, powerPts: powerZ === null ? null : powerZ * scaleSd + scaleMean, z, missing });
  }
  return { teams, models, ranks };
}
