import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { getLastUpdated } from "@/lib/rankings/data";

export const metadata: Metadata = { title: "Methodology" };

/** Best-team model, walk-forward on FBS-vs-FBS games from week 2 (same numbers as the text below). */
const ACCURACY = [
  { label: "2026 (out of sample)", miss: "12.0", winners: "70%" },
  { label: "2023–2025", miss: "12.4", winners: "72%" },
  { label: "2016–2022", miss: "12.9", winners: "72%" },
];

export default async function Methodology() {
  const updated = await getLastUpdated();
  return (
    <article>
      <PageHeader
        title="Methodology"
        dek="Two models, one slider: how each team's score is built, how accurate it is, and what it leaves out."
      >
        <p className="mt-2 text-xs text-muted">Last updated: {updated ? new Date(updated).toUTCString() : "no data yet"}</p>
      </PageHeader>

      <dl className="mb-8 grid max-w-3xl grid-cols-3 gap-3">
        {ACCURACY.map((a) => (
          <Card key={a.label} className="p-3 sm:p-4">
            <dt className="text-xs text-muted">{a.label}</dt>
            <dd className="mt-1 font-display text-2xl font-semibold tabular-nums sm:text-3xl">{a.miss}</dd>
            <dd className="text-xs text-muted">pts avg miss · {a.winners} winners</dd>
          </Card>
        ))}
      </dl>

      <div className="prose-site">

      <h2>Two questions, one slider</h2>
      <p>
        Every FBS team gets two scores from our own models. <strong>Most deserving</strong> asks what a team&apos;s
        results have earned. <strong>Best team</strong> asks who would win the next game. The slider mixes them:
        score = s × best + (1 − s) × deserving, after putting both on the same scale (z-scores across FBS). Slide to 0
        for pure deserving, 100 for pure best team. The value is in the URL so you can share a ranking exactly as you
        see it.
      </p>
      <p>
        The two ends are the cleanest answers. Points in between are a judgment call about how much quality should
        count alongside results; there is no single right mix.
      </p>

      <h2>Most deserving (resume model)</h2>
      <ul>
        <li>
          We rate every team&apos;s strength from this season&apos;s games only (no preseason expectations), using
          scoring margins capped at 21 points and a fitted home-field advantage.
        </li>
        <li>
          For each game, we estimate the chance that a <strong>benchmark team</strong>, the 24th-best team in the
          country (the cut line for a 24-team playoff), would have won it at the same site. Opponents are rated without the
          team&apos;s own games against them, so beating a team badly doesn&apos;t make that win look less impressive.
        </li>
        <li>
          Each game earns credit = result (1 for a win, 0 for a loss) minus that chance. Beating a top team on the road
          earns a lot; losing to a weak team costs a lot. A team&apos;s own margin never matters: a win is a win.
        </li>
        <li>The resume score is the sum of a team&apos;s credits.</li>
        <li>
          Top-24 odds and the likely rank range come from 1,000 simulations of the uncertainty in opponent ratings.
        </li>
      </ul>

      <h2>Best team (predictive model)</h2>
      <ul>
        <li>
          A power rating: how many points better a team is than an average FBS team on a neutral field, adjusted for
          opponents and home field.
        </li>
        <li>
          Game margins get full credit up to 40 points and half credit beyond. Each game&apos;s margin is blended 85% with
          the final score and 15% with the success-rate gap, which filters out some luck.
        </li>
        <li>
          A preseason starting point from last season&apos;s FPI, returning production and recruiting talent. It
          counts as six games of evidence before the season and halves every six games a team plays (about 2.4 games
          after eight games), so by November this season&apos;s results carry most of the weight. We tested this
          against a fixed weight: it predicts as well or slightly better, and leaning less on reputation late in the
          season is fairer. Dropping the starting point entirely makes predictions clearly worse, even late in the
          season, so it stays. The team details show each team&apos;s rank from this season&apos;s results alone.
        </li>
        <li>Offense and defense ratings split the rating using points scored and allowed.</li>
        <li>
          Tested by predicting each week&apos;s FBS-vs-FBS games using only earlier games (week 2 on): a 12.0-point
          average miss and 70% of winners picked on 2026 games so far; 12.4 points and 72% across 2023–2025; 12.9
          points and 72% across 2016–2022. The settings were tuned on 2016–2025, so those seasons flatter the model
          a little; 2026 was not used for tuning.
        </li>
      </ul>

      <h2>Schedule strength</h2>
      <p>
        Schedule strength is how often the benchmark team (the 24th-best team, the same one the resume model uses)
        would win a team&apos;s games so far, at the same sites. Lower means harder. Opponents are rated by the
        best-team model without any of the team&apos;s own games. We judge schedules for a contender rather than an
        average team because what separates schedules for a playoff case is how many strong opponents are on them.
      </p>

      <h2>Other ratings</h2>
      <p>
        Team details also show where each team ranks in SP+, FPI, Elo and SRS (and CFBD&apos;s CORE and ESPN&apos;s
        strength-of-record rank where stored) for reference. They don&apos;t feed the
        slider. Only Elo is available week by week for past seasons; SP+, FPI and SRS are end-of-season values for
        historical weeks (look-ahead), and we snapshot them weekly going forward.
      </p>

      <h2>Blind ranking</h2>
      <p>
        On the blind ranking page you rank three anonymous teams at a time. Each card shows record, average scoring
        margin, offense and defense efficiency (EPA per play, ranked
        among FBS teams), postgame win probability (CollegeFootballData&apos;s estimate of how often a team would be
        expected to win with a similar underlying performance, based on efficiency measures rather than the final
        score, averaged over its games), and its record against each opponent quadrant. We fit a Plackett-Luce model to your
        rankings: it learns how much you weight each stat, plus a small per-team adjustment, then scores every FBS
        team. Until your own rounds say otherwise it assumes you like every stat a little, and it picks the next
        cards to be the ones that tell it the most about what you value. That is why about 15 rounds give a usable
        ranking, and more rounds sharpen it. Everyone&apos;s votes also feed a crowd
        ranking that builds over the whole season. Each vote is judged against the cards as they were the week it was
        cast, and every vote refines how much the crowd weights each stat; those weights are then applied to this
        week&apos;s stats, so teams move as their seasons change while the crowd&apos;s sense of what matters keeps
        sharpening. The small per-team adjustments come only from votes on this week&apos;s cards, since an old card no
        longer describes the team. To keep one visitor from outvoting everyone, each browser session counts as
        at most 40 votes per week of cards: beyond that its votes are scaled down, and the 200-vote threshold (for the
        season) counts votes the same way. Our own model ranks are deliberately kept off the cards, so the ranking
        reflects your judgment rather than ours.
      </p>
      <p>
        A G6-only switch limits the game to Group of 6 teams (American, Conference USA, MAC, Mountain West, Sun Belt and
        the Pac-12, plus UConn; the same group as the rankings table&apos;s G6 toggle). In that mode the record, average margin and postgame win probability on each card count only games
        against other G6 teams; every other stat still covers all games. G6 rounds are saved separately, build their own G6 ranking after 15 rounds,
        and stay in your browser: they don&apos;t feed the crowd ranking, because they were judged on a different record.
      </p>
      <p>
        Your results also show <strong>your blend</strong>: where your picks sit on the rankings slider. For every
        slider setting from 0 (most deserving) to 100 (best team) we ask how well that blend of our two models explains
        the order you actually put each three teams in, and report the setting that explains it best, with the range of
        settings your rounds can&apos;t tell apart from it (about 95% confidence). It uses your raw rounds, not your
        fitted ranking, because the fitted ranking leans on default stat weights early on. The two models agree on most
        teams, so the range is wide after 15 rounds and narrows as you play. The crowd&apos;s blend is the same
        calculation over the season&apos;s votes, each scored against its own week&apos;s models, with each session capped as for the crowd ranking.
      </p>
      <p>
        Quadrants group opponents by our best-team rating, and the bands widen toward the bottom, like college
        basketball&apos;s NET quadrants. For a home game, Q1 is an opponent ranked 1&ndash;15, Q2 16&ndash;40, Q3
        41&ndash;75 and Q4 76 or lower. Neutral-site and road games reach further down, by the model&apos;s
        home-field advantage: typically Q1 goes to about #21 on a neutral field and #33 on the road (Q2 about #52 and
        #63, Q3 about #85 and #100), varying a little each season with the fitted home field. In a typical season a
        top-12 team wins about 62% of Q1 home games. FCS opponents are placed by their own rating (nearly always
        Q4). Opponents are rated without any of the team&apos;s own games (as for schedule strength on the stats page), so blowing a team
        out can&apos;t drop it a quadrant and make the win look worse. Tied games count in no quadrant.
        The voter model uses two quadrant stats: Q1 wins and Q3/Q4 losses.
      </p>

      <h2>Coefficient Playoff</h2>
      <p>
        The <Link href="/playoff-models/uefa">Coefficient Playoff</Link> is a what-if, separate from the rankings: no
        committee, and conferences earn bids to a 24-team playoff (or 12, with a toggle) from a five-season coefficient built from their teams&apos;
        non-conference wins, bowl wins and CFP results, like European soccer&apos;s Champions League places. It uses only
        game results, not our models. 2020 is left out of every coefficient (COVID cut many schedules to conference
        games only); windows reach back one more season instead. Seasons a team played as an independent are scaled to a
        typical team&apos;s number of non-conference games, including after it joins a conference. In the 24-team
        format the two extra Performance Spot bids go to the conferences with the best non-conference results in the
        current regular season, so they are decided on the field (a conference without a bid sends its runner-up and its
        champion still competes for a Champions Path spot); the 12-team format&apos;s one goes by last season. Conference title games aren&apos;t flagged in our data source, so we identify them
        as the conference game played after both teams had finished a full conference schedule. In 2020 the shortened
        schedules make that impossible, so 2020 champions are the best conference records. The full rules are on that
        page.
      </p>

      <h2>NPI Playoff</h2>
      <p>
        The <Link href="/playoff-models/ncaa-hockey">NPI Playoff</Link> is another what-if, also built only from game
        results: a 24-team field picked and seeded by a football version of the NPI, the formula college hockey uses
        for its NCAA tournament. Each game is worth half result and half the opponent&apos;s NPI. The result is three
        quarters whether the team won (as in hockey) and one quarter the margin, adjusted 2.5 points for home field and
        squeezed through a curve so blowouts flatten out (past about 20 points, extra margin adds little); a team&apos;s NPI is the average, found by
        iterating until it settles. FCS opponents count as a fixed value. As in hockey, a win that would lower a
        team&apos;s NPI is left out, except that a team&apos;s best three wins always count (hockey has a minimum
        too; without it an unbeaten team would count only its best win). One season of scores can&apos;t tell conferences apart (teams play only 3–4
        non-conference games), so each opponent&apos;s NPI also gets a conference adjustment, UEFA style: how its
        conference&apos;s current members did in non-conference games over the previous five seasons (2020 skipped) and
        this season so far.
        In tests on 2014–2025 that cut the overrating of Group of Five teams against power-conference teams from
        about 21 to 13 points of win probability while predicting slightly better. It runs at half strength by default
        to stay closer to what teams did on the field this season; full strength cuts it to 8, and the page has a
        slider for it. The six highest-NPI conference champions get automatic bids, the rest are at-large by
        NPI, and the whole field is seeded by NPI. Only regular-season games (title games included) count, and each
        week uses only games played by then. The page lets you change every number and pick a different champion.
      </p>

      <h2>PSI 24 (No Committee)</h2>
      <p>
        <Link href="/playoff-models/psi">PSI 24</Link> picks and seeds a 24-team field from a published formula: 60%
        résumé, 40% power. Power is the median z-score across a panel of computer ratings (SP+, FPI, Elo, CFBD SRS, CFBD
        CORE when stored, and Open SRS, our own least-squares margin rating with margins capped at 24 and every FCS team
        pooled into one), so no single model dominates. Résumé is our own strength of record, separate from the Most
        Deserving model above: the chance that the 24th-best team by power (the last team in a 24-team field) would win
        at least as many games against the same schedule at the same sites. Only wins and losses count there, never margin. The six highest-PSI conference
        champions are guaranteed a spot, the rest go by PSI, and seeds come straight from PSI. Round-1 games between
        teams from the same conference are avoided by swapping nearby seeds. Past seasons use end-of-season SP+, FPI,
        SRS and CORE values (look-ahead), as in team details.
      </p>

      <h2>Pairwise Playoff</h2>
      <p>
        <Link href="/playoff-models/pairwise">Pairwise</Link> compares every pair of contenders (the top 40 FBS teams by
        Most Deserving score) and ranks them by how many comparisons they win; everyone else follows in Most Deserving
        order. In each comparison the team with the higher Most Deserving score (above) gets 1 point, each
        head-to-head win is worth 2, a better win percentage against common opponents (at least two, FCS teams included)
        is worth 1, and a better win percentage against the top 40 teams by Most Deserving score is worth 1 (both need at least two such games). More points
        wins the comparison; equal points are a tie, worth half a win to each. So a head-to-head winner takes the
        comparison unless the other team wins more of the last two criteria (one more makes it a tie). Margins never
        count. Comparisons don&apos;t have to be consistent (A can beat B, B beat C, and C beat A), and the page lists
        those cycles. Across 2014–2026 the 24-team field differs from picking by Most Deserving score by about three
        teams a season, and the winner of a game between two top-30 teams ranks ahead of the loser a little more often
        (77% against 75%). The
        six best-ranked conference champions get a spot, and selection, seeding and the bracket work as in PSI 24.
      </p>

      <h2>FCS Selection Playoff</h2>
      <p>
        The <Link href="/playoff-models/fcs">FCS Selection Playoff</Link> picks a 24-team field the way the FCS committee
        picks its own. Every conference champion gets a bid (conferences with at least 8 FBS members). At-large teams
        need 7 wins over FBS teams (FCS wins don&apos;t count; before the last regular week the bar is prorated to games
        played); teams one win short fill only spots the 7-win teams leave empty. The FCS committee&apos;s computer tools
        are two results metrics and two predictive ones, all from this season&apos;s games, so ours are the same mix:
        Most Deserving score, a strength of record against the 24th-best team, Open SRS (a least-squares margin rating)
        and the Best Team model with its preseason prior switched off. Teams are ordered by their average rank across
        the four. The top 16 are seeded; 1–8 get byes and 9–16 host round 1. The eight unseeded teams go to the nearest
        hosts: as few trips over 400 miles (the NCAA&apos;s line for bus travel) as possible, then the fewest miles, with
        no game between conference mates who already played and no non-conference rematch unless avoiding it adds a
        flight. Round 2 is fixed by seed. Distances are between home stadiums. The FCS committee also uses regional
        advisory rankings and film review, which have no stand-in here.
      </p>

      <h2>Selection Sunday Playoff</h2>
      <p>
        The <Link href="/playoff-models/ncaa-basketball">Selection Sunday Playoff</Link> picks the field the way the men&apos;s
        basketball committee does. Every conference champion gets a bid (conferences with at least 8 FBS members); the
        rest are at-large. Basketball takes 68 of about 364 teams, so the football field is 24 plus an optional First
        Four (the last four at-large teams and the four lowest-ranked champions play for two spots). A football NET
        replaces basketball&apos;s: half Most Deserving score (wins above a bubble team, like WAB) and half Open SRS
        (margin adjusted for opponent and site), from this season&apos;s games only. Games are sorted into quadrants by
        the opponent&apos;s NET rank and the site, with basketball&apos;s cutoffs scaled to the number of FBS teams, and
        FCS opponents in Q4. The committee order averages four ranks equally: NET, two results metrics (Most Deserving
        and a strength of record), two predictive ones (Best Team and Open SRS) and a quadrant score (Q1 wins and Q2 wins
        up, Q3 and Q4 losses down). The field fills four regions on the S-curve, seeded 1–6 with byes for the 1 and 2
        seeds. Then the committee&apos;s bracketing rules: a conference&apos;s top four teams on the top two lines go to
        different regions, conference mates can&apos;t meet in the first round (or before the regional final if they
        already played twice), and first-round non-conference rematches are avoided, moving teams within their line
        first and a line up or down only when that isn&apos;t enough. The real committee votes; this is a formula standing
        in for it.
      </p>

      <h2>Bubble Playoff</h2>
      <p>
        The <Link href="/playoff-models/wab">Bubble Playoff</Link> separates getting in from seeding. Wins above bubble
        (WAB) picks the field: each game&apos;s result minus the chance the 24th-best team would win it at the same site,
        added up. That is the Most Deserving score above. The six best conference champions by WAB are guaranteed a
        spot (adjustable) and the rest go by WAB. Seeds ignore WAB and use the same rating panel as PSI 24, by the median
        or the average z-score. With 28 teams, the bottom eight by WAB play in on Army&ndash;Navy day (21st hosts 28th,
        down to 24th hosts 25th) for seeds 21&ndash;24. The field is set after conference title weekend, before the
        Army&ndash;Navy result. Across 2014&ndash;2026 it shares about 22.5 of 24 teams with Pairwise and 22 with PSI 24,
        but shared teams sit about five and three seeds apart. Past seasons use end-of-season SP+, FPI, SRS and CORE
        values for seeding.
      </p>

      <h2>Promotion &amp; Relegation</h2>
      <p>
        <Link href="/promotion/leagues">National Leagues</Link> replays every season since 2014 with FBS split
        into four national leagues: the Premier, the Championship and League One with 34 teams each, and League Two with
        the rest. The final 2013 FPI
        ratings set the first leagues. After that, each season&apos;s most deserving score orders them, and the top six
        of each lower league swap with the bottom six of the one above (adjustable). The regular season counts,
        conference title games included; bowls and the playoff don&apos;t. 2020 is frozen because COVID schedules ran
        from 2 to 12 games. New FBS teams start in League Two, and when a team leaves FBS the next-best team below takes
        its spot. Teams played their real schedules, so only about a quarter to a third of a league&apos;s games were
        against teams in the same league.
      </p>
      <p>
        Each season ends with a 24-team playoff: the Premier&apos;s top 20, plus the four best r&eacute;sum&eacute;s left in any
        league. The eight best r&eacute;sum&eacute;s get byes, and seeds 9&ndash;24 go by strength, the median of the outside
        ratings we store (SP+, FPI, Elo, SRS and CORE where available). It doesn&apos;t affect promotion or relegation.
        Strength for seasons before 2026 mostly uses end-of-season ratings, which include bowls.
      </p>
      <p>
        <Link href="/promotion/conferences">Linked Conferences</Link> ties each 2014 power conference to a lower one: Big
        Ten and MAC, SEC and Sun Belt, Pac-12 and Mountain West, Big 12 and C-USA, ACC and American. Within each pair the
        top two teams below swap with the bottom two above every season (adjustable), on the same score, the same games
        and with the same frozen 2020. Real conference moves are ignored. Independents are placed by fit: Notre Dame in
        the ACC, BYU in the Mountain West, Army and Navy in the American, Liberty in C-USA. New FBS teams start in the
        lower conference they joined. The pairs aren&apos;t equally strong, so a team can go up from one with a season that
        would fall short in another. Its playoff takes the top four in each power conference plus the four best
        r&eacute;sum&eacute;s left, seeded the same way.
      </p>
      <p>
        Linked Conferences can also simulate the schedule. Each team then plays 8 or 9 games in the conference it has
        reached and about 12 in all. Two teams that really met that season keep the real result. Every other game is
        simulated from both teams&apos; best-team ratings at the end of that regular season, 2.5 points for home field and
        a typical miss of 12.4 points. Conference record sets the order, then r&eacute;sum&eacute;. About half of recent
        conference games are simulated, so any one history is only one way it could have gone; the odds come from 500.
        A team&apos;s rating comes from its real season, so years in a stronger conference don&apos;t change its recruiting
        or budget here.
      </p>
      <p>
        National Leagues can do the same. Each team plays 9 games in the league it has reached and about 12 in all, and
        more than half of the league games are simulated. The order is still by r&eacute;sum&eacute;, because a team
        meets only 9 of the 33 others in its league.
      </p>

      <h2>Fine print</h2>
      <p>
        A team&apos;s best win and worst loss are the best team it beat and the worst team it lost to, judged by our
        best-team ratings (FCS opponents are rated from how they actually performed against FBS teams). Ratings
        are only good to a few points, so opponents within 4 rating points of the best (or worst) are treated as tied
        and their records settle it: the better record is the best win, the worse record the worst loss. Where or how
        close the game was doesn&apos;t change which one is picked.{" "}
        FCS teams are not shown, though games against them count. Each FCS opponent is rated individually from its
        games against FBS and FCS teams, pulled toward the average FCS team when it has few games, so beating a
        strong FCS team counts for more than beating a weak one. Historical
        weeks are recomputed with only the games played through that week. The best-team model&apos;s starting point
        uses last season&apos;s final FPI, which is known before the season starts.
      </p>

      <h2>Attribution</h2>
      <p>
        Data from <a href="https://collegefootballdata.com">CollegeFootballData.com</a>, including
        game results, advanced stats, returning production and 247Sports team talent. SP+ is created by Bill Connelly,
        FPI by ESPN; Elo and SRS are computed by CFBD.
        Team logos come from CollegeFootballData.com and are trademarks of their schools.
      </p>
      </div>
    </article>
  );
}
