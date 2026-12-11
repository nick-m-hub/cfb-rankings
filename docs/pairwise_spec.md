# Pairwise Playoff: spec (2026-12-10)

Status: built 2026-12-10 (`/playoff-models/pairwise`). The **Decisions** section at the end records each call; **Results**
records the validation run.

## Idea

Compare every pair of FBS teams head to head on a short list of criteria. A team wins the comparison with another team
if it takes more criterion points. A team's **Pairwise rank** comes from how many comparisons it wins. The top of that
list fills a 24-team field, with automatic bids for the best conference champions, the same as the other playoff
models.

Why it's different from the existing models: UEFA, NPI and PSI each reduce a team to one number. Pairwise asks a
reader's own question, "should A be ahead of B?", for every pair, and it gives head-to-head results and common
opponents an explicit vote. Every placement can be explained by listing the comparisons behind it ("Team X is in
because it wins 21 of 23 comparisons with the bubble teams, losing only to Y on head-to-head and Z on common
opponents").

Results only: no preseason prior and no predictive model. Framed purely as a football system; neither the page nor
the methodology mentions where the idea came from.

## Criteria (per pair A vs B)

| Criterion | Points | Who gets it |
|---|---|---|
| Rating | 1 | Higher rating (see below) |
| Head-to-head | 2 per win (tie 1 each) | Winner of each game between them this season |
| Common opponents | 1 | Better win % against opponents both have played (≥ 2 common opponents required) |
| Quality record | 1 | Better win % against **quality opponents** (top 40 by the rating, scaled to the FBS count, like the quadrant bands) |

- **Rating** (decided 2026-12-10, Nick): our Resume Model score at the selected week (`ratings`, system
  `MODEL_SYSTEMS.resume`). Reasons: it measures accomplishment against the schedule (each game's credit is result minus
  the 24th-best team's chance at that site; the team's own margin never counts), not strength, so no prior or
  reputation enters selection; its benchmark matches the last spot in a 24-team field; opponents are rated
  leave-one-out and FCS opponents individually; it is stored for every week since 2014 and already shown on
  `/rankings`. Known cost: it already rewards head-to-head and quality wins, so the other criteria partly double count
  and the Pairwise order may stay close to the résumé order. Validation reports how far it moves (Spearman, top-24
  overlap, count of teams that change field status).
- **Head-to-head**: site and margin don't count. Weight 2 per win decided 2026-12-10 (Nick): beating a team
  should usually settle the comparison. Two meetings (a regular-season game plus a title game rematch) give up to 4
  points; a split gives 2 each.
- **Common opponents**: an opponent counts if both teams played it, FCS opponents included (each FCS team is its own
  opponent). Each team's record covers **all** its games against the common opponents (a team played twice counts
  twice). Games between A and B are excluded (they count under head-to-head). Equal win % → no point. Fewer than
  `minCommon` (2) common opponents → no point. Conference mates usually have 6–8; non-conference pairs often 0–1.
- **Quality record** (win % vs the top 40 decided 2026-12-10, Nick): win % in games against the top `qualityN` teams by the rating criterion, excluding the two
  teams being compared. No point unless both have at least `minQuality` decided such games (2 since 2026-12-11; was 1).
  Ties on the scoreboard are skipped, as everywhere else.
- **Comparison result**: more points wins. **Equal points are a tied comparison, half a win to each** (2026-12-11, Nick;
  until then the higher rating won it, see Results).

Example: A beat B, but B has the higher rating. A has 2 + a points and B has 1 + b, where a and b are how many of
common opponents and quality record each takes (0–2 between them). **A wins when a ≥ b, it's a tie when b = a + 1,
and B wins only when B takes both and A neither.** In words: the head-to-head winner takes the comparison unless the
other team wins more of the remaining two criteria; one more makes it a tie, both makes it a loss. A split series
(2–2) leaves the other criteria to decide, and equal points there are a tie too.

Known effect: a single game can reorder two bubble teams, including a fluky upset. The page should show which
comparisons head-to-head decided.

## Ranking

- Pool: the top 40 FBS teams by résumé score (`poolN`, scaled to the FBS count; 41 of 138 in 2026), adopted 2026-12-11
  by the rule under Validation. Everyone else ranks below the pool in résumé order and has no comparisons. (Every FBS
  team was compared until then; without the tiebreak, half-wins against distant teams outweighed head-to-head.)
- Pairwise score = comparisons won, a tied comparison counting ½ (0 to pool − 1). Rank by score.
- Level scores: if exactly two teams are level, their own comparison decides; with three or more, or if that comparison
  is a tie too, order by rating (cycles are possible: A > B > C > A). This is the only remaining rating tiebreak.
- Comparisons aren't transitive. The page shows cycles honestly instead of hiding them (see UI).

## Selection and bracket

Reuse what exists, with no new rules:

- Champions and field: `selectPsiField` (`lib/playoff-models/psi/select.ts`) already takes any `order`: champion =
  override, else title game winner, else best conference win % (Pairwise rank breaks ties); champion bids for the
  top 6 champions by Pairwise rank; at-large by Pairwise rank; seeded strictly by Pairwise rank. If both models use it,
  move it (and `bracket.ts`) to `lib/playoff-models/shared/` instead of importing across folders.
- Formats: 16 / 24 / 32 like PSI; default 24 teams, 6 champion bids, 8 byes, plus PSI's first-round conference
  avoidance (`avoidConference`).
- Only regular-season games count (title games included; bowls and CFP never), through the selected week.

## Engine (pure, runs in the browser)

`lib/playoff-models/pairwise/`:

- `config.ts`: `PAIRWISE_DEFAULTS` (`ratingPoints` 1, `h2hPoints` 2, `commonPoints` 1, `qualityPoints` 1, `minCommon`
  2, `qualityN` 40), format choices, slider ranges, `BUBBLE_SIZE`.
- `engine.ts` (built as one file): `compare(a, b) → { winner (null = tie), points: { rating, h2h, common, quality } for each side, h2hDecided }`.
  Pre-build per-team maps: opponent → [results], so common opponents are a set intersection.
- Ranking (also `engine.ts`): all pairs (136² / 2 ≈ 9,200 comparisons; a few ms), scores, tie handling, and the comparison matrix for
  the UI.
- `run.ts`: games + FBS + ratings + config → rank → `selectPsiField` → bracket.
- `data.ts`: server-side page data (games through the week, FBS and conferences, résumé ratings for the week,
  committee rank and our blend-50 rank for comparison columns, like NPI). No CFBD calls.

Sliders on the page edit the points per criterion, `minCommon` and `qualityN`; the browser reruns the engine.

## Page (`/playoff-models/pairwise`, `…/[season]`, `…/[season]/[week]`)

Mobile-first, same shell as NPI/PSI (tabs, season/week select, format picker, field, bracket, bubble).

1. **Rankings table**: rank, team, comparisons won (e.g. "131–4"), record, rating rank, quality record, committee rank
   and ours for comparison (rows ≥ 5 off the committee highlighted, like NPI).
2. **Team comparisons** (the distinctive view): tap a team to see its comparisons against the ~10 teams on each side,
   each row showing W/L and the criteria that decided it (`Rating ✓ · H2H ✗ · Common 5–1 vs 4–2 ✓`).
3. **Bubble**: the last 4 in vs the first 4 out as a small grid of their comparisons with each other. This is where
   the "why is X in and Y out" answer lives.
4. **Cycles**: when three or more top-30 teams form a cycle, list it in one line ("Ohio State > Penn State > Oregon >
   Ohio State").
5. Desktop only: a heatmap of comparisons among the top 30 (hidden below `md`).

## Validation (rules set before running, scratch scripts as before)

It's a selection system, so it's judged mainly on agreement and consistency, not prediction:

- Spearman vs our résumé rank and top-24 overlap with it, 2014–2026, final regular week.
- **Head-to-head respect**: among top-30 pairs that met, how often the winner ranks ahead, vs the résumé rank's rate.
  This is the selling point and should be clearly higher.
- Committee agreement where it exists (top 12 overlap at the final committee ranking, 2014–2025).
- Sanity: walk-forward, how often the pre-game Pairwise-higher team wins FBS-vs-FBS games (expect a bit below the
  résumé rank; reported, not tuned on).
- Tuning only for `minCommon` (1–3), with the acceptance rule written down first. `h2hPoints` is fixed at 2 by
  decision; validation reports how many top-30 comparisons head-to-head decided and how the field changes vs 1.
- **`minCommon` acceptance rule** (written 2026-12-10, before running): measure walk-forward winner % (pre-game
  Pairwise-higher team wins, FBS-vs-FBS, weeks 2 on, 2014–2026) per season at 1, 2 and 3. Keep 2 unless another value
  beats it by more than 2 standard errors of the per-season difference (13 seasons); if both do, take the larger gain.
  Head-to-head respect and résumé agreement are reported, not used to choose.

- **Contender pool acceptance rule** (written 2026-12-11, before running): compare only the top 40 FBS teams by résumé
  score (scaled to the FBS count like the quality cutoff; everyone else ranked below them in résumé order), no résumé
  tiebreak, all other defaults. Adopt it only if, at the final regular week 2014–2026, **both** hold: (1) head-to-head
  respect (top-30 single-winner meetings) is above the résumé order's 74.8% (452/604), and (2) the 24-team field differs
  from résumé-order selection by at least 1 team a season on average. If it fails either, ship no Pairwise page and
  record it as rejected. Everything else (Spearman, G6 spots, committee overlap, walk-forward, small-sample quality
  points) is reported, not used to choose.

- **Minimum quality games rule** (written 2026-12-11, before running; prompted by 2026 James Madison, 1–0 vs the top 40
  and Pairwise #19 from résumé #39): the quality point needs at least `minQuality` games vs the top 40 for **both**
  teams (today 1). Test 1, 2 and 3 with every other default (top-40 pool, no tiebreak). Adopt 2 only if all hold at the
  final regular week 2014–2026: (1) the quality point goes to the team with fewer quality games less often than at 1
  (36.3%); (2) head-to-head respect stays above the résumé order's 74.8%; (3) the 24-team field still differs from
  résumé-order selection by ≥ 1 team a season; (4) walk-forward winner % is not worse than at 1 by more than 2 standard
  errors of the per-season difference. If 2 fails, keep 1. 3 is reported, not adopted, unless 2 passes and 3 passes
  the same tests with higher head-to-head respect than 2.

## Results with at least 2 quality games (2026-12-11, current; adopted by the rule above)

Top-40 pool, no tiebreak, final regular week 2014–2026. `minQuality` 1 / 2 / 3:

| | 1 | **2** | 3 |
|---|---|---|---|
| Quality point to the team with fewer quality games | 36.3% | **35.5%** | 34.9% |
| Head-to-head respect (résumé order 74.8%) | 76.6% | **75.8%** | 75.4% |
| Field differs from résumé order (teams a season) | 2.08 | **1.54** | 1.08 |
| Top-24 overlap with résumé order | 21.8 | 22.4 | 22.8 |
| G6 field spots (résumé order 53) | 55 | 58 | 57 |
| Committee top-12 overlap (résumé 10.5) | 10.38 | 10.38 | 10.63 |

- **2 passes all four conditions**: 35.5% < 36.3%; 75.8% > 74.8%; 1.54 ≥ 1; walk-forward 0.666 at all three (1 − 2:
  +0.0004 ± 0.0006, under 2 SE). 3 also passes but has lower head-to-head respect than 2, so it isn't adopted.
- Honest size of the gain: the fewer-games rate barely moves (36.3 → 35.5%), and head-to-head respect drops 0.8
  points (still above résumé order). The main effect is removing one-game quality records: 2026 James Madison (1–0)
  leaves the field and Boise State (0–1) returns; the field is otherwise the same.

- Sanity checks before shipping (2026-12-11, not used to choose): early weeks follow the résumé order (2024–2026 weeks
  2–4: 97–100% of contender comparisons are résumé point only, no team moves 8+ spots; week 6: 85–95%; week 9: 50–62%,
  still none moves 8+). 2016's five field swaps follow quality records (Houston 3–0 and North Carolina 4–1 in; South
  Florida 0–2, Auburn and Florida 1–3, LSU 1–4 out). 2020: Georgia (0–2 vs the top 40) stays in at #22.

## Results with the top-40 contender pool (2026-12-11, superseded by the quality minimum)

- **Passes both conditions.** Head-to-head respect 76.6% (478/624) vs résumé order 74.8% (452/604) and all-FBS 73.4%;
  the 24-team field differs from résumé-order selection by 2.08 teams a season (0–5; per season 3 0 5 2 3 2 2 2 2 1 1 2
  2). The respect margin is modest (about one standard error of a proportion at this sample).
- Top-24 overlap with résumé order 21.8 (min 19). Spearman over all FBS 0.998 (teams outside the pool keep résumé order,
  so this mostly reflects them). Committee top-12 overlap 10.38 vs 10.5.
- Head-to-head decides 3.6% of top-30 comparisons (206/5,655); quality point to the team with fewer quality games 36.3%
  (all-FBS: 41.5%).
- Group of Five field spots 55 vs 53 by résumé order (all-FBS: 59); top 12: 20 vs 13. 2026: New Mexico and James
  Madison in, Boise State and Kentucky out. 2020: Georgia still out.
- Walk-forward winner % 0.666 at `minCommon` 1, 2 and 3, same as résumé order (+0.0001 ± 0.0008); 2 stays.
- Head-to-head 2 vs 1: field differs by 1 team in 5 of 13 seasons.

## Results without the résumé tiebreak, all FBS compared (2026-12-11, superseded; same scratch script and rules)

- **It now differs from the résumé order, moderately.** Final regular week, 2014–2026: Spearman vs résumé rank 0.977 ±
  0.002 (min 0.966, 2026); top-24 overlap 21.1 of 24 (min 18, 2016); the 24-team field differs from selecting by
  résumé order by 2.85 teams a season (0–6). Committee top-12 overlap: 10.25 vs résumé's 10.5 (8 seasons).
- Why it moved: about a sixth of comparisons used to be settled by the tiebreak. Now they are half a win each, so
  common opponents and quality record count for much more, across all ~135 comparisons, not only head-to-head ones.
- Head-to-head now decides 3.9% of top-30 comparisons (221 of 5,655), up from 1.0%. But **head-to-head respect fell**:
  the winner of a single-winner meeting between two top-30 teams ranks ahead 73.4% (470/640) vs 74.8% (452/604) in
  résumé order. The rank is a count over every opponent, so gains from ties with other teams outweigh the one
  head-to-head comparison.
- The quality point goes to the team with fewer quality games in 41.5% of top-30 comparisons where it is awarded (31.7%
  before): win % on a small sample (1–0 beats 3–1) now matters more.
- Group of Five lift: 59 G6 field spots in 13 seasons vs 53 by résumé order; G6 teams in the top 12: 20 vs 13. 2026:
  New Mexico, James Madison, Washington and Jacksonville State in; UTSA, Boise State, Auburn and Kentucky out. 2020:
  Georgia out of the field.
- Head-to-head 2 vs 1: field differs by 1 team in 2 seasons (2017, 2024); seeds differ by 2–12 teams every season.
- `minCommon` (rule above): walk-forward 0.664 / 0.665 / 0.665 at 1 / 2 / 3 (1 − 2: −0.0008 ± 0.0007; 3 − 2: +0.0004 ±
  0.0003, under 2 SE), so **2 stays**. Pairwise vs résumé order: −0.0014 ± 0.0019 (not different).

## Results with the résumé tiebreak (2026-12-10, superseded)

- **It is almost the résumé order.** Final regular week, 2014–2026: Spearman vs résumé rank ≥ 0.9995 every season;
  top-24 overlap 24 of 24 every season; the 24-team field differs from selecting by résumé order in 1 team in 13
  seasons (2025). Committee top-12 overlap (8 seasons with a final committee ranking in a regular week): 10.5 for both.
- Why: a team plays every other FBS team in the count, so a head-to-head win flips one comparison of ~135 and moves a
  team at most a spot or two. Head-to-head decides 1.0% of top-30 comparisons (59 of 5,655); everywhere else the
  rating point and the tiebreak agree with the other criteria or outvote them.
- Head-to-head respect (top 30, single-winner meetings): winner ranked ahead 76.2% (461/605) vs 74.8% (452/604) in
  résumé order.
- Head-to-head 2 vs 1: the field differs in 2025 only (1 team); seeds differ by 2–4 teams in 6 of 13 seasons.
- Quality point goes to the team with fewer quality games in 31.7% of the top-30 comparisons where it is awarded.
- `minCommon` (rule above): walk-forward winner % 0.666 at 1, 2 and 3 (1 − 2: +0.0003 ± 0.0004; 3 − 2: +0.0002 ±
  0.0002), so **2 stays**. Pairwise at 2 vs résumé order: −0.0001 ± 0.0003.

## Tests

- Hand-computed toy league (6 teams): every criterion, including a common-opponent case that excludes A-vs-B games and
  counts a twice-played opponent twice.
- Equal points → a tied comparison, half a win each; equal win % → no point; below `minCommon` → no point; the other
  team needs both remaining criteria to beat a head-to-head winner.
- A three-team cycle is ranked by rating and reported as a cycle.
- `run.ts` on the 2025 regular-season fixture (`lib/playoff-models/psi/fixtures/2025-regular.json`): 24 teams, every
  champion bid a real champion.

## Wiring

- Registry entry: `{ slug: "pairwise", label: "Pairwise", title: "Pairwise Playoff", description: "Every pair of teams
  compared on rating, head-to-head, common opponents and quality wins; most comparisons won makes the field." }`.
- `revalidatePath` for the three routes in `app/api/cron/ingest/route.ts`.
- `npm run pairwise-field -- --season 2025 [--week N]` (read-only), short `/methodology` section, CLAUDE.md section.
- No migration: everything comes from stored games and ratings.

## Decisions (Nick, 2026-12-10)

1. ~~Rating criterion~~: decided, Resume Model score (see Criteria).
2. ~~Head-to-head weight~~: decided, 2 points per win (see Criteria).
3. ~~Quality record~~: decided, win % vs the top 40 by résumé score (see Criteria). Known quirk: 1–0 beats 3–1, so
   validation reports how often a team with fewer quality games takes the point.
4. ~~Pool~~: decided, all FBS teams (see Ranking).
5. ~~Format default~~: decided, 24 teams / 6 champion bids / 8 byes; 16 and 32 offered.
6. ~~Name~~: decided, "Pairwise Playoff" / menu label "Pairwise".

7. Tied comparisons (2026-12-11): equal points are half a win each; the résumé tiebreak inside a comparison is
   dropped. The rating still orders teams level on comparisons won.

8. Contender pool (2026-12-11): top 40 by résumé score, adopted because it passed the rule set before running
   (replaces decision 4, all FBS).

9. Quality games minimum (2026-12-11): both teams need 2 games vs the top 40 for the quality point, adopted because
   it passed the rule set before running.

All decided 2026-12-10 (Nick); 7–9 added 2026-12-11.
