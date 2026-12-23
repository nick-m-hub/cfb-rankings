# Promotion and relegation

Decided with Nick, 2026-12-22. `/promotion` is the index; pages `/promotion/leagues` (National Leagues) and
`/promotion/conferences` (Linked Conferences, at the end of this file), each with `/[season]`.

Three systems were discussed: (A) linked conferences, e.g. Big Ten ↔ MAC; (B) national leagues; (C) two tiers with
conferences. **A and B are built.**

## National Leagues: rules

| Rule | Decision |
| --- | --- |
| Leagues | Premier 34 / Championship 34 / League One 34 / League Two everyone else. Not "divisions": Division I–III already mean something else in college sports |
| Order | Résumé score (Resume Model), then wins, then lower CFBD id |
| Games | Regular season, conference title games and Army–Navy included; no bowls or playoff |
| Movement | Automatic, 6 up and 6 down at each boundary (page slider 1–8, `?swaps=`) |
| Start | 2014 leagues from final 2013 FPI, used once; unrated teams start in League Two |
| 2020 | Frozen: no table, no movement, absent teams keep their places |
| New or returning FBS team | League Two |
| Team leaving FBS | Best team below that wasn't already promoted moves up, all the way down (only UAB in 2015 so far) |
| Unfinished season | Shown as "if the season ended today" |

## Playoff

Added 2026-12-22 (`lib/promotion/playoff.ts`, numbers in `PLAYOFF`): the Premier's top 20 plus the four best résumés left
from any league (a Premier team below 20th can take one). Seeds 1–8, the byes, by résumé; 9–24 by strength (median
z-score of SP+, FPI, Elo, SRS, CORE; résumé if fewer than three are stored). Fixed bracket, no conference avoidance,
no effect on promotion. Seasons before 2026 use mostly end-of-season ratings for strength.

Considered: league winners plus 20 at-large, and 24 best résumés (leagues barely matter); fixed quotas for the lower
leagues (a #4 résumé in League One would be a #17 seed); the four open spots by strength (passes over winners: 2015
Iowa 12-1, 2021 UTSA 12-1, 2023 Liberty 13-0, for 7-5 teams); every seed by strength (2026 Ohio State, 8-4 and #3 in
strength, would get a bye).

## Replay on real data (2014–2026, 6 swaps)

- 68 teams have played in the Premier. Never below it: Alabama, Ohio State, Georgia, LSU, Clemson, Oklahoma.
- 17% of promoted teams went straight back down the next season.
- 2026, Championship to Premier: UTSA, Houston, Auburn, Kentucky, Florida, UCLA. Down: Arizona State, TCU, Texas A&M, Tulane,
  NC State, Kansas State.
- Teams played their real schedules: about 36 / 26 / 25 / 31% of Premier / Championship / League One / League Two games were within the league.

Sizes and swaps compared before choosing (whole-season scores, 2020 counted; share of the résumé top 12 stuck below
the Premier): a 24-team top league leaves about 4 a season, 32–34 about 3, 40 about 2. More swaps mean more teams
bouncing straight back.

## Data

Résumé scores are recomputed from stored games (`loadWab`), not read from `ratings`. The stored score for a season's last
regular week could miss Army–Navy: the Wednesday refresh ran before the game and the Sunday one already wrote the
postseason week (since 2026-12-22 the refresh also recomputes the previous week). In 2026 this left Navy 0.75 too high, enough to swap Navy and Michigan State in the Championship's relegation
zone. Every other week checked matched the stored scores exactly.

## Linked Conferences

| Rule | Decision |
| --- | --- |
| Start | Real 2014 conferences; real realignment afterwards is ignored |
| Pairs | By geography: Big Ten–MAC, SEC–Sun Belt, Pac-12–Mountain West, Big 12–C-USA, ACC–American. A team never leaves its pair |
| Movement | Automatic, 2 up and 2 down per pair (slider 1–4) |
| Independents | Notre Dame ACC, BYU Mountain West, Army and Navy American, Liberty (2018) C-USA |
| New FBS team | The lower conference of the pair it really joined; C-USA if none matches |
| Playoff | Top 4 in each upper conference + the 4 best résumés left; seeded as in National Leagues |
| Same as National Leagues | Order, games counted, 2020 frozen, a team leaving FBS is replaced from below |

Replay 2014–2026: at 2 swaps the promoted team had the better season in 120 of 120 swaps, 19% of promoted teams went
straight back down, about 1 of each season's résumé top 12 was in a lower conference, and 45 teams that began below
have reached an upper conference. At 3 swaps 172 of 180 were better, at 4 swaps 214 of 240. The other pairing tested
(SEC–C-USA, Big 12–American, ACC–Sun Belt) gave nearly the same numbers. C-USA grows to 20 teams by 2026 because most
new FBS teams joined it; upper conferences keep their 2014 sizes (Big 12: 10).

Playoff: top 3 per conference + 9 open spots left out 9 of the 24 best résumés in 12 seasons, so conferences barely
mattered; top 4 + 4 leaves out 36, about 3 a season.

### Simulated schedules

Decided with Nick, 2026-12-22: a "Real results / Simulated schedule" switch on Linked Conferences (`?schedule=simulated&run=2`);
National Leagues has the same switch since 2026-12-23 (below).

- **Schedule:** 9 conference games in the Big Ten, Pac-12 and Big 12, 8 elsewhere; 12 games in all (now and then 11, when
  an odd team is left over). No conference title games.
- **Real results are kept** where two teams really met: first conference games, then real non-conference games, then real
  conference games between teams the replay has split up. A real game is dropped only when a team couldn't fill its
  schedule otherwise (Army and Navy in the 2014 American). FCS games stay as played.
- **Simulated games:** Best-Team rating after the last regular week, 2.5 points home field, normal with sd 15.5.
- **Order:** conference record, then résumé (result minus the 24th-best team's chance, from the same ratings).
- **Each run is its own history.** Run 1 is shown first, "Simulate again" adds one, and the run is in the URL. Odds are the
  share of 500 other runs a team spent in the upper conference that season (about 4 points either way).
- Finished seasons only. `simulation.json` holds the ratings, real games and odds; `npm run promotion-sim` rebuilds it.

Checks. Bowls and playoff games 2014-2025 at neutral sites (461), ratings from before them: slope 0.85 +/- 0.11 and sd 17.0
at slope 1. The rule set beforehand (change only if the slope is over 2 SE from 1 or the sd over 1.5 from 15.5) kept both,
the sd only just; bowls also have opt-outs. Real home teams beat their ratings by 2.47 points (8,345 games, same-season
ratings). Favorites win 75.7% of simulated games and 79.4% of kept real ones (whose results are in the ratings).

Results at 2 swaps over 100 runs: 5% of conference games are simulated in 2014, 28% in 2015, 52% in 2026; 28% of promoted
teams go straight back down (19% on real results); 46 climbers on average (45). The promoted team out-ranks the relegated
one by résumé in 99% of swaps.

Limits: ratings come from the real season, so a different conference doesn't change recruiting or money.

**National Leagues** (2026-12-23, asked for by Nick; the choices below are Claude's defaults, open to change): same ratings, kept
real games, FCS games and runs. 9 league games of 12. Order stays résumé, not league record: a team meets only 9 of its 33
rivals, so equal league records can hide very different schedules. The odds are the share of 500 other runs in each
league. Over 100 runs at 6 swaps: 56-60% of league games are simulated in every season (league mates rarely met, even in 2014);
19% of promoted teams go straight back down (17% on real results); 65 teams reach the Premier (68).
