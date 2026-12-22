// Every playoff what-if model, in menu order. The nav's "Playoff Models" menu, the /playoff-models index and the
// tabs on each model page all read this list. To add a model: add an entry here and a page at
// app/playoff-models/<slug>/page.tsx (registry.test.ts fails until the page exists). Pure data, client-safe.

export interface PlayoffModel {
  /** URL segment: /playoff-models/<slug>. */
  slug: string;
  /** Short menu label. */
  label: string;
  /** Page title. */
  title: string;
  /** One line for the index page and menu. */
  description: string;
}

export const PLAYOFF_MODELS: readonly PlayoffModel[] = [
  {
    slug: "uefa",
    label: "UEFA",
    title: "Coefficient Playoff",
    description: "Conferences earn bids from a five-season coefficient, the way European soccer leagues earn Champions League spots.",
  },
  {
    slug: "ncaa-hockey",
    label: "NCAA Hockey",
    title: "NPI Playoff",
    description: "A 24-team field picked and seeded by a football version of college hockey's NPI formula. No committee.",
  },
  {
    slug: "psi",
    label: "PSI 24 (No Committee)",
    title: "PSI 24",
    description: "A 24-team field from a published formula: 60% our own strength of record, 40% the median of several computer ratings.",
  },
  {
    slug: "pairwise",
    label: "Pairwise",
    title: "Pairwise Playoff",
    description: "Every pair of teams compared on résumé, head-to-head, common opponents and quality wins; the teams that win the most comparisons make the field.",
  },
  {
    slug: "fcs",
    label: "FCS",
    title: "FCS Selection Playoff",
    description: "Picked the FCS way: every conference champion in, at-large teams by record and four computer metrics, 16 seeds, and round 1 paired by geography.",
  },
  {
    slug: "ncaa-basketball",
    label: "NCAA Basketball",
    title: "Selection Sunday Playoff",
    description: "Picked the way college basketball fills its bracket: every champion in, at-large teams by a football NET, quadrants and team sheets, four regions on the S-curve and a First Four.",
  },
  {
    slug: "wab",
    label: "WAB",
    title: "Bubble Playoff",
    description: "Wins above bubble picks the teams and the median of several computer ratings seeds them. 24 teams, or 28 with a play-in on Army–Navy day.",
  },
];

export const PLAYOFF_MODELS_PATH = "/playoff-models";

export const modelHref = (slug: string) => `${PLAYOFF_MODELS_PATH}/${slug}`;
