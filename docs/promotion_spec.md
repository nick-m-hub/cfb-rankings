# Promotion and relegation: National Leagues

Decided with Nick, 2026-12-22. Pages: `/promotion/leagues`, `/promotion/leagues/[season]`.

Three systems were discussed: (A) linked conferences, e.g. Big Ten ↔ MAC; (B) national leagues; (C) two tiers with
conferences. **Only B is built.** `/promotion` redirects to it until a second system needs an index page.

## Rules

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
