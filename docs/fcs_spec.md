# FCS Selection Playoff: spec (2026-12-11)

Status: **built 2026-12-11** (`/playoff-models/fcs`). Design calls are under **Decisions** at the end (Nick,
2026-12-11); the validation run is under **Results**.

## Idea

Pick, seed and bracket a 24-team FBS field the way the NCAA FCS committee picks its own playoff: **every conference
champion gets in**, the rest are at-large picks judged on record, schedule and a panel of four current-season
metrics, the top 16 are seeded, and unseeded first-round games are paired **by geography** to cut flights.

Why it's different from the existing models:

| | UEFA | NPI | PSI 24 | Pairwise | **FCS** |
|---|---|---|---|---|---|
| Automatic bids | by conference coefficient | top 6 champions | top 6 champions | top 6 champions | **every champion** |
| Ranking | game points | one formula | résumé + power z | pairwise comparisons | **metric panel (avg rank)** |
| Seeds | fixed | 24 | 24 | 24 | **16, rest placed by distance** |
| Round 1 pairing | fixed | 9v24 … 16v17 | fixed + conf. swap | fixed + conf. swap | **nearest host, fewest flights** |

Like the FCS, the page is about process, not prediction: a reader should be able to see why each team is in, why it
got its seed, and why it travels where it does.

## What the FCS actually does (research, 2026-12-11)

Sources are news coverage and a reposted copy of the committee's guidelines, not the NCAA pre-championships manual
(ncaa.com pages returned nothing when fetched). Items marked *unverified* should be checked against the manual before
the page states them as FCS rules.

- **Field**: 24 teams. 11 automatic bids (conference champions; SWAC and MEAC don't take part, the Ivy took its bid
  for the first time in 2025), 13 at-large.
- **At-large criteria** (Bylaw 31, per the guidelines repost): won-lost record, strength of schedule, availability of
  student-athletes. "Fewer than six Division I wins may place a team in jeopardy"; in practice the bar is talked about
  as 7 D-I wins. Teams that played all D-I opponents may get more consideration. No limit per conference.
- **2025 process**: primary = won-lost record, strength of schedule, Regional Advisory Committee rankings, games
  reviewed on video. Secondary = four metrics using **only current-season games**: KPI and ESPN's results-based
  metric (results), Massey and ESPN FPI (predictive). The coaches' poll is not a criterion.
- **Earlier process** (2019 repost): the NCAA SRS, a published formula (location-adjusted win/loss ±0.75 / 1 / 1.25,
  doubled, plus margin capped at 21, plus opponents' average SRS).
- **Seeding**: top 16 seeded (since 2025; was 8). Seeds 1–8 get byes, 9–16 host first-round games. Bracket halves:
  1, 8, 4, 5 / 2, 7, 3, 6.
- **Pairing**: unseeded teams are paired "according to geographic proximity"; the ground-travel threshold is 400 miles,
  so pairings aim to avoid flights. Same-conference teams aren't paired in round 1 (exception: conference mates who
  didn't meet in the regular season); some reports say the first two rounds. Non-conference rematches in round 1
  are avoided if that adds no flight. With four or more teams from a conference, an extra flight may be allowed to
  spread them. **No reseeding** after round 1 pairings are set.
- *Unverified*: how winners of the 9–16 games are slotted under seeds 1–8 since 16 seeds (fixed 1/16, 8/9, … or
  by proximity), and whether round-2 conference avoidance is a hard rule.
- In-season: the committee reveals a top 10 twice (mid-October, early November).

## Translating it to FBS

### Automatic bids

Every conference with at least 8 FBS members (the Coefficient Playoff's `membership` rule, as NPI and PSI) gets one
bid for its champion: 10 bids most seasons (9 in 2024–25, when the Pac-12 had 2 members), so **14 at-large spots**.
Independents are at-large only. Champions come from the shared code (`titleGames`, `standings`,
`champion-overrides.json`), unchanged. An auto bid guarantees entry, not a seed.

### Eligibility (at-large only)

**Eligible wins** = wins over FBS teams only; **FCS wins don't count** (Nick, 2026-12-11: the FBS analog of the FCS
discounting wins over lower divisions). At-large teams need `minEligibleWins` (default 7). If fewer than 14 teams
qualify, the leftover spots go to teams with `minEligibleWins − 1` in committee order (the FCS's "six wins may be
considered" rule); they're marked on the page. Ties on the scoreboard count as neither. Regular season only, title
games included (as NPI and PSI).

### Committee order (the ranking used for at-large picks and seeds)

The FCS committee is people; we can only copy its inputs. The proposal: **committee order = average rank across a
four-metric panel matching the FCS's own panel**, two results-based and two predictive, all using only this season's
games (so no preseason prior and no look-ahead, unlike PSI's CFBD panel):

| FCS metric | Kind | Our stand-in | Where it comes from |
|---|---|---|---|
| KPI | results | **Resume Model** score | `ratings` (stored every week since 2014) |
| ESPN results metric | results | **SOR** (PSI's `sor.ts`) with Open SRS ratings as the benchmark and opponent ratings | computed in the browser |
| Massey | predictive | **Open SRS** (PSI's `open-srs.ts`: least squares on capped margins, which is Massey's method) | computed in the browser |
| ESPN FPI | predictive | **Best-Team Model with the prior off** (current-season games only, like the FCS panel) | refit per week (see below) |

- **No-prior Best-Team**: already stored. The Best-Team fit computes the same fit with no prior
  (`BestTeam.ratingResultsOnly`) and `model_details.details.best.resultsOnlyRank` stores its rank every week since
  2014, so no refit, new system or migration was needed (as built; the draft planned a server-side refit). Only
  ranks are used.
- Ranks are across FBS. Average rank ties → better eligible-win record, then head-to-head, then CFBD id.
- The primary criteria (record and schedule strength) aren't separate inputs: all four metrics already measure them,
  and the eligibility rule enforces the record floor. The page shows record, eligible wins and schedule-strength rank
  (`model_details.details.sos`) beside each team so a reader can see them. Regional advisory rankings and video
  review have no stand-in and are left out (the page says so).
- Weeks offered: regular weeks with stored résumé scores (every week since 2014), since everything else is computed
  from games or stored with the résumé.
- **Mid-season** (build-time call, 2026-12-11): before the last regular week the FBS-win minimum is prorated to games
  played (`winsNeeded`: 7 × games / 12, games capped at 12), so in-season snapshots aren't just the champions. From
  the last regular week on it's the absolute minimum, as in the FCS.

### Field and seeds

1. All champions in. 2. Fill 14 at-large spots in committee order from eligible teams. 3. Seed the top 16 of the 24
   in committee order (champions get no seeding boost). Seeds 1–8 bye; 9–16 host round 1. 4. Teams 17–24 are
   unseeded and listed in committee order.

### Round 1 pairing (the new part)

The 8 unseeded teams are assigned to the 8 hosts (seeds 9–16) to minimize, in order:

1. **Flights**: games where the stadiums are more than 400 miles apart (great-circle).
2. **Total miles** traveled by visitors.

Subject to:

- **Hard**: no same-conference game, unless those two teams didn't meet in the regular season (the FCS exception).
- **Soft** (only if it adds no flight): no regular-season rematch.

8 visitors × 8 hosts = 40,320 assignments, so brute force in the browser is instant; ties go to the assignment that
keeps visitors closest to their committee order (seed 9 hosts the lowest-ranked team, as a seeded bracket would).

Round 2 is **fixed by seed**: 1 plays the 16-seed's game winner, 2 the 15's, … 8 the 9's, halves 1, 8, 4, 5 / 2, 7, 3,
6. A round-2 game between conference mates is allowed and flagged on the page. Later rounds: fixed bracket, higher
seed hosts, no reseeding.

### Distances

Home stadium latitude/longitude from CFBD `/teams/fbs` (`location.latitude/longitude`), already in the disk cache for
every season 2014–2026, so **zero API calls and no migration**: `npm run sync-locations` writes
`lib/playoff-models/fcs/locations.json` (CFBD id → lat/long, newest season wins; 139 teams). No team's cached
location moved more than 20 miles across seasons, so there's no per-season override. Neutral-site home games don't matter here: round 1 is always at the host's stadium.

## Engine (pure, runs in the browser like NPI/PSI/Pairwise)

`lib/playoff-models/fcs/`: `config.ts` (`FCS_DEFAULTS`: `minFbsWins` 7, `flightMiles` 400, `resultsWeight` 0.5, Open
SRS/SOR settings from PSI), `engine.ts` (panel ranks, average, eligibility), `pairing.ts` (exhaustive assignment
search, 8! with pruning), `run.ts`, `data.ts` (page), `load.ts` (scripts). Reuses `conferenceChampions` (split out of
`shared/select.ts` for this) and `psi/open-srs.ts`, `psi/sor.ts`. Bracket drawn by
`components/PlayoffBracket.tsx` (16 round-2 slots: 8 byes and 8 first-round games).

Sliders: minimum FBS wins (5–9), flight threshold (200–800 miles), and a results ↔ predictive weight for the
panel (default even, like the FCS's two-and-two).

## Page (`/playoff-models/fcs`, `…/[season]`, `…/[season]/[week]`)

- Bracket with travel on each round-1 line (miles, bus or flight icon), seeds 1–16 marked.
- Field table: committee rank, the four metric ranks, record, eligible wins, schedule-strength rank, bid type
  (champion / at-large), committee rank (CFP) column with gaps ≥ 5 marked, as on the other pages.
- "Last four in / first four out", plus teams kept out by the eligible-wins rule.
- Round-1 notes: each pairing's alternatives ("nearest host was X, but that's a conference mate it played").
- Short methodology section: what was copied from the FCS, what couldn't be (people, regional committees, film).

## Validation (rules set before running, scratch scripts as before)

Final regular week 2014–2026, reported, not tuned against:

- Field: overlap with the résumé top 24, with PSI and with Pairwise; G6 field spots; teams kept out by eligible wins.
- Agreement between the four metrics (Spearman between each pair) and with the CFP committee's final top 12/25.
- Travel: flights and total miles vs the same field paired by fixed seed (9v24 … 16v17).
- How often the conference rule forces a longer trip.

If a slider default (eligible wins, panel weights) is chosen by data, set the rule before running, as with NPI.

## Results (2026-12-11, final regular week 2014–2026, scratch script)

Defaults throughout. Reported, not tuned against.

| | per season |
|---|---|
| Conference champions | 10 (9 in 2024–25); 3.3 rank outside the committee top 24 |
| Field vs résumé top 24 | 3.8 teams differ |
| Field vs Pairwise field | 3.9 teams differ |
| G6 teams in the field | 5.9 (résumé top 24: 4.0, Pairwise: 4.5) |
| Kept out by the 7-FBS-win rule | 1.6 (0–1 a season except 2020: 18); "one win short" picks 0.08 (only 2020) |
| Round-1 flights / miles | 3.3 / 4,760 (paired by seed: 6.7 / 7,510) |
| Same-conference round-1 games (allowed: didn't meet) | 0.54; forced clashes 0 |
| CFP committee final top 12 in our seeds 1–12 | 10.5 (résumé order: 10.1) |

- Metric agreement (Spearman over FBS, mean): résumé–SOR 0.990, Open SRS–Best (no prior) 0.982, SOR–Open SRS 0.948,
  résumé–Open SRS 0.931, SOR–Best 0.922, résumé–Best 0.907. The two results metrics are nearly the same ranking, so
  the panel is close to "résumé + a results-only power rating" at equal weight.
- The win minimum rarely binds (LSU 2016 and 2026, Penn State 2021), because most 7-5 teams with an FCS win already
  rank below the last at-large spot. 2020 (shortened schedules) is the exception: 18 teams above the cut had fewer
  than 7 FBS wins; the page doesn't special-case it.
- Every champion bid makes the field noticeably more G6-heavy than the other models (≈ 2 more G6 teams than the
  résumé top 24), the main structural difference from PSI and Pairwise (6 champion bids).
- Geographic pairing halves round-1 flights against seeded pairing and never needed a forced conference clash.

## Tests

Eligible-win counting (FBS wins only, scoreboard ties, the 6-win fill, mid-season proration), panel ranks and tiebreaks, assignment search against brute force on
toy maps (flight-first objective, conference rule, the didn't-meet exception, rematch soft rule), 2025 champions from
the existing fixture, locations JSON covers every FBS team 2014–2026.

## Wiring

Registry entry (`slug: "fcs"`), the three routes, cron `revalidatePath` calls, `npm run fcs-field -- --season 2026
[--week N] [--min-wins 7]` (read-only), `/methodology` section, CLAUDE.md section.

## Decisions (Nick, 2026-12-11)

1. **Committee proxy**: the four-metric panel (2025 FCS process: two results + two predictive, average rank), not the
   retired NCAA SRS formula.
2. **Primary criteria** (record, schedule strength): implicit in the panel plus the eligibility rule; shown in the
   table, not ranked separately.
3. **FPI stand-in**: Best-Team Model with the prior off, so every input uses only this season's games.
4. **Eligible wins**: 7 FBS wins; FCS wins don't count. 6-win teams only fill spots the 7-win pool leaves empty.
5. **Round 2**: fixed by seed (1 vs the 16 game … 8 vs the 9 game). Revisit if the FCS manual says otherwise.
6. **Round 2 conference matchups**: allowed and flagged; only round 1 avoids them.
7. **Name**: page title "FCS Selection Playoff", menu label "FCS", URL `/playoff-models/fcs`.
