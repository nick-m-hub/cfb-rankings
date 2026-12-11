# Selection Sunday Playoff: spec (2026-12-11)

Status: **built 2026-12-11** (`/playoff-models/ncaa-basketball`, menu "NCAA Basketball"). Decisions by Nick are under
**Decisions**; build-time calls are marked as such.

## Idea

Pick, seed and bracket an FBS field the way the NCAA men's basketball committee does on Selection Sunday: every
conference champion in, at-large teams judged on a NET, quadrant records and the team sheet's computer metrics, a
First Four, and an S-curve into four regions adjusted by the committee's bracketing principles.

## Translating basketball to FBS

- **Field.** Basketball takes 68 of ~364 (about 1 in 5); scaled to 136 FBS teams that's ~25. Two modes on the page
  (`fieldMode`): **24 + First Four** (default; 28 picked) and **plain 24**.
- **Automatic bids.** Every conference with 8+ FBS members (`conferenceChampions` in `shared/select.ts`, champion =
  title game winner, else best conference record, `champion-overrides.json` beats both). Independents are at-large.
- **NET** (`engine.ts`): `share · z(Resume Model score) + (1 − share) · z(Open SRS)` across FBS, default share 0.5.
  The Resume Model is our wins above a bubble team (basketball's WAB idea; stands in for NET's results-based Team
  Value Index); Open SRS (PSI's `open-srs.ts`, margins capped ±24) is opponent- and site-adjusted margin (NET's
  adjusted net efficiency). Current season only, like basketball's NET.
- **Quadrants**: opponent NET rank by site with basketball's cutoffs (home 30/75/160, neutral 50/100/200, away
  75/135/240 of 364) scaled to the FBS count (136 → home 11/28/60, neutral 19/37/75, away 28/50/90). FCS opponents are
  Q4 (build-time call: they have no NET; a strong FCS team on the road would be Q3 if rated). Scoreboard ties count in
  no quadrant.
- **Team sheet metrics**: results = Resume Model (WAB), SOR (PSI's `sor.ts` against the 24th-best Open SRS team);
  predictive = Best-Team Model rank (KenPom/BPI; it has a fading preseason prior, like they do), Open SRS (Torvik).
- **Committee order** (the seed list): weighted mean of NET rank, mean results rank, mean predictive rank and
  quadrant-score rank, equal weights by default (sliders 0–3). Quadrant score = Q1 W × 1 + Q2 W × 0.5 − Q3 L × 1 −
  Q4 L × 2 (build-time call; the "quality wins, bad losses" read). Ties: NET rank, head-to-head, CFBD id. One order
  does both selection and seeding (the real committee votes on both from one seed list).
- **First Four** (`run.ts`): the last four at-large teams and the four lowest champions on the seed list, each four
  paired 1 v 2 and 3 v 4 (or another pairing if that's a conference game). Each game is one bracket entry, placed on
  the seed list at the mean of its two teams' positions.
- **Regions** (`bracketing.ts`): four regions (East, South, Midwest, West) of lines 1–6. 1 and 2 have byes; round 1 is
  3 v 6 and 4 v 5; round 2 is 1 v 4/5 and 2 v 3/6; then the regional final; Final Four pairs the overall-best 1 seed's
  region with the 4th-best's. All neutral sites.
- **Bracketing principles**, scaled to a region with one fewer round than basketball's:
  - hard: conference mates never meet in round 1; if they met twice this season (title-game rematch), not before the
    regional final (basketball: 3 meetings → regional final, 2 → regional semifinal); a conference's top four teams on
    lines 1–2 (basketball: lines 1–4 of 16) go to four different regions. A First Four entry carries both teams.
  - soft: avoid a round-1 rematch of a regular-season non-conference game.
  - Search: branch and bound over the 24 region orders of each line, cost = hard × 1000 + soft × 3 + region moves (× 4
    on lines 1–2, × 1 below), with a lower bound from each unplaced line against placed lines plus each pair of
    unplaced lines. If a hard rule still breaks, swap an entry in a clash with one on the next line (50 each, up to 3,
    greedy), as the committee moves a team a line when it must. ~50 ms a season in the browser.

## Results (2026-12-11, final regular week, defaults)

- 2014–2026, both modes: no hard rule broken in any season; 0–8 entries off their S-curve region (2026 with the
  First Four: 14, including two line swaps, because nine SEC teams are in the field).
- 2026 (First Four): 1 seeds Georgia, Utah, Texas, Notre Dame; First Four Oregon v Oklahoma, Kentucky v Houston,
  New Mexico v Georgia Southern, Jacksonville State v Toledo; first out UCLA, Arizona, Missouri, Wisconsin.

## Decisions (Nick, 2026-12-11)

1. **Field size**: a toggle, 24 + First Four first (default), then plain 24.
2. **Committee proxy**: a football NET plus the team sheet (metrics and quadrant records), not NET alone or a plain
   average rank.
3. **Bracketing**: the full S-curve principles (conference separation, top-four rule, line moves when needed), not a
   strict S-curve.
4. **Name** (build-time call, matching "NCAA Hockey"): menu "NCAA Basketball", title "Selection Sunday Playoff", URL
   `/playoff-models/ncaa-basketball`.

## Not copied

The committee's votes and discussion, conference tournaments (title games stand in), "eye test", injuries and
availability, regional site preferences for top seeds, the NET's hidden weights, KPI (no stand-in beyond the Resume
Model).
