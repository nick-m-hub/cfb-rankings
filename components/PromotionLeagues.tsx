"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useMemo, useState } from "react";
import { LEAGUE_NAMES, LEAGUE_SHORT, LEAGUE_SWAPS, PLAYOFF, START_SEASON, parseSwaps } from "@/lib/promotion/config";
import { byConference, replay, swapStats, type SeasonResult, type SwapStats } from "@/lib/promotion/engine";
import { buildPlayoff, type Strength } from "@/lib/promotion/playoff";
import { promotionHref } from "@/lib/promotion/registry";
import { FrozenSeason, HowPanel, MoveList, PlayoffSection, Point, SeasonControls, TeamButton, TeamDialog, TierTable, short, swapsQuery, useSwaps, type PromotionProps, type Teams, type TierLabel } from "./PromotionShared";
import { Card } from "./ui";

const LEAGUES_PATH = promotionHref("leagues");
const TIERS: TierLabel[] = LEAGUE_NAMES.map((name, d) => ({ name, short: LEAGUE_SHORT[d], the: d < 2 }));

export function PromotionLeaguesFromUrl(props: PromotionProps) {
  return <PromotionLeagues {...props} initialSwaps={parseSwaps(useSearchParams().get("swaps"))} />;
}

export function PromotionLeagues({ data, seasons, season, initialSwaps }: PromotionProps & { initialSwaps: number }) {
  const { teams } = data;
  const [swaps, setSwaps] = useSwaps(initialSwaps, LEAGUE_SWAPS);
  const [open, setOpen] = useState<number | null>(null);

  const result = useMemo(() => {
    const cfbdId = Object.fromEntries(Object.entries(data.teams).map(([id, t]) => [id, t.cfbdId]));
    return replay({ start: data.start, seasons: data.seasons, cfbdId }, { swaps });
  }, [data, swaps]);
  const stats = useMemo(() => swapStats(result), [result]);
  const sizes = useMemo(() => new Map(result.seasons.map((s) => [s.season, s.divisions.map((d) => d.length)])), [result]);
  const shown = result.seasons.find((s) => s.season === season);

  return (
    <div>
      <SeasonControls path={LEAGUES_PATH} range={LEAGUE_SWAPS} unit="leagues" seasons={seasons} season={season} swaps={swaps} onSwaps={setSwaps} />

      <HowItWorks swaps={swaps} stats={stats} />

      {shown ? <SeasonView shown={shown} teams={teams} strength={data.strength[season]} onOpen={setOpen} /> : <FrozenSeason season={season} path={LEAGUES_PATH} query={swapsQuery(swaps, LEAGUE_SWAPS)} />}

      {open !== null && <TeamDialog key={open} id={open} teams={teams} rows={result.history.get(open) ?? []} tiers={TIERS} tierLabel="League" sizes={sizes} onClose={() => setOpen(null)} />}
    </div>
  );
}

function SeasonView({ shown, teams, strength, onOpen }: { shown: SeasonResult; teams: Teams; strength: Strength | undefined; onOpen: (id: number) => void }) {
  const { divisions, final, season } = shown;
  const playoff = useMemo(() => buildPlayoff(shown, strength), [shown, strength]);
  return (
    <>
      <section aria-labelledby="movement" className="mb-10">
        <h2 id="movement" className="font-display text-2xl font-semibold">Going up, going down</h2>
        <p className="mb-3 text-sm text-muted">
          {final ? `After the ${season} regular season.` : `If the ${season} season ended today, through week ${shown.week}.`} The number is each team&apos;s national résumé rank.
        </p>
        <div className="grid gap-4 lg:grid-cols-3">
          {divisions.slice(1).map((lower, i) => (
            <Card key={i} className="p-4">
              <h3 className="mb-3 text-sm font-semibold">
                {LEAGUE_NAMES[i]} <span aria-hidden className="text-muted">⇄</span>
                <span className="sr-only"> and</span> {LEAGUE_NAMES[i + 1]}
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <MoveList title={`↑ To ${LEAGUE_NAMES[i]}`} tone="text-up" rows={lower.filter((r) => r.move === "up")} teams={teams} onOpen={onOpen} />
                <MoveList title={`↓ To ${LEAGUE_NAMES[i + 1]}`} tone="text-down" rows={divisions[i].filter((r) => r.move === "down")} teams={teams} onOpen={onOpen} />
              </div>
            </Card>
          ))}
        </div>
      </section>

      <PlayoffSection
        playoff={playoff}
        season={season}
        week={shown.week}
        final={final}
        rule={`The Premier's top ${PLAYOFF.premierSpots} get in, plus the ${PLAYOFF.openSpots} best résumés left from any league.`}
        tierOf={(r) => TIERS[r.division]}
        belowTop="Played below the Premier"
        teams={teams}
        onOpen={onOpen}
      />

      <section aria-labelledby="tables">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h2 id="tables" className="font-display text-2xl font-semibold">{season} leagues</h2>
          <nav aria-label="Jump to a league" className="flex flex-wrap gap-1.5 text-sm">
            {divisions.map((_, d) => (
              <a key={d} href={`#league-${d + 1}`} className="rounded-lg border border-line bg-surface px-2.5 py-1 font-medium hover:border-muted">
                {LEAGUE_NAMES[d]}
              </a>
            ))}
          </nav>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {divisions.map((rows, d) => (
            <TierTable key={d} id={`league-${d + 1}`} name={LEAGUE_NAMES[d]} note={`Tier ${d + 1}`} above={LEAGUE_NAMES[d - 1]} below={LEAGUE_NAMES[d + 1]} rows={rows} teams={teams} onOpen={onOpen} />
          ))}
        </div>
        <p className="mt-3 text-xs text-muted">
          <span className="text-up">↑</span> and <span className="text-down">↓</span> by a name: the team arrived from the league below or above. Tap a team for its history.
        </p>
      </section>

      <ConferenceSummary shown={shown} teams={teams} onOpen={onOpen} />
    </>
  );
}

const INDEPENDENTS = "Independent";

/** Teams per league for every conference; each row opens to list the teams. */
function ConferenceSummary({ shown, teams, onOpen }: { shown: SeasonResult; teams: Teams; onOpen: (id: number) => void }) {
  const rows = byConference(shown.divisions, short, INDEPENDENTS);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const allOpen = rows.every((c) => expanded.has(c.name));
  function toggle(name: string) {
    const next = new Set(expanded);
    if (!next.delete(name)) next.add(name);
    setExpanded(next);
  }
  const num = "w-10 py-2 text-right tabular-nums sm:w-28";
  return (
    <section aria-labelledby="conferences" className="mt-10">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h2 id="conferences" className="font-display text-2xl font-semibold">Leagues by conference</h2>
          <p className="text-sm text-muted">How many of each conference&apos;s teams played in each league in {shown.season}. Tap a conference to see them.</p>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(allOpen ? new Set() : new Set(rows.map((c) => c.name)))}
          className="rounded-lg border border-line bg-surface px-2.5 py-1 text-sm font-medium hover:border-muted"
        >
          {allOpen ? "Hide all teams" : "Show all teams"}
        </button>
      </div>
      <Card className="overflow-hidden">
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th scope="col" className="py-2 pl-3 text-left font-medium">Conference</th>
              {LEAGUE_NAMES.map((name, d) => (
                <th key={name} scope="col" className={`${num} font-medium`}>
                  <span className="sr-only sm:not-sr-only">{name}</span>
                  <span aria-hidden className="sm:hidden">{LEAGUE_SHORT[d]}</span>
                </th>
              ))}
              <th scope="col" className="w-14 py-2 pr-3 text-right font-medium sm:w-24">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c, i) => {
              const isOpen = expanded.has(c.name);
              const panel = `conference-${i}`;
              return (
                <Fragment key={c.name}>
                  <tr className="border-b border-line/60">
                    <th scope="row" className="p-0 text-left font-medium">
                      <button type="button" aria-expanded={isOpen} aria-controls={isOpen ? panel : undefined} onClick={() => toggle(c.name)} className="flex w-full items-center gap-2 py-2 pl-3 text-left hover:underline">
                        <svg aria-hidden viewBox="0 0 12 12" className={`h-3 w-3 shrink-0 text-muted transition ${isOpen ? "rotate-90" : ""}`}>
                          <path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span className="leading-tight">{c.name === INDEPENDENTS ? "Independents" : c.name}</span>
                      </button>
                    </th>
                    {c.leagues.map((l, d) => (
                      <td key={d} className={`${num} ${l.length === 0 ? "text-muted" : ""}`}>{l.length}</td>
                    ))}
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">{c.total}</td>
                  </tr>
                  {isOpen && (
                    <tr id={panel} className="border-b border-line/60 bg-ink/[0.03]">
                      <td colSpan={LEAGUE_NAMES.length + 2} className="px-3 py-3">
                        <div className="grid grid-cols-2 gap-x-4 gap-y-4 lg:grid-cols-4">
                          {c.leagues.map((l, d) => (
                            <div key={d} className="min-w-0">
                              <h3 className="mb-1 text-xs font-semibold text-muted">{LEAGUE_NAMES[d]}</h3>
                              {l.length === 0 ? (
                                <p className="text-muted">None</p>
                              ) : (
                                <ul className="space-y-1">
                                  {l.map((r) => (
                                    <li key={r.teamId}>
                                      <TeamButton teams={teams} id={r.teamId} onOpen={onOpen} size={18} wrap />
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <th scope="row" className="py-2 pl-3 text-left">All FBS</th>
              {shown.divisions.map((l, d) => (
                <td key={d} className={num}>{l.length}</td>
              ))}
              <td className="py-2 pr-3 text-right tabular-nums">{shown.divisions.flat().length}</td>
            </tr>
          </tfoot>
        </table>
      </Card>
    </section>
  );
}

function HowItWorks({ swaps, stats }: { swaps: number; stats: SwapStats }) {
  const list = "mt-2 list-disc space-y-2 pl-5";
  return (
    <HowPanel>
        <section aria-labelledby="how">
          <h2 id="how" className="font-display text-xl font-semibold text-ink">How it works</h2>
          <ul className={list}>
            <Point title="Four leagues.">
              The Premier is the top tier, then the Championship, League One and League Two. The first three have 34 teams each and League Two has everyone else. The first ones, in {START_SEASON}, were set by the final {START_SEASON - 1} FPI ratings.
            </Point>
            <Point title="Results decide.">
              Teams are ordered by our <Link href="/methodology" className="text-accent underline underline-offset-2">most deserving score</Link>, which credits each win or loss for how hard the game was. The whole regular season counts, non-conference and conference title games included. Bowls and the real playoff don&apos;t.
            </Point>
            <Point title="Automatic movement.">
              {swaps === 1 ? "The top team of each lower league swaps places with the bottom team" : `The top ${swaps} of each lower league swap places with the bottom ${swaps}`} of the one above, and next season starts from there.
            </Point>
            <Point title="The playoff.">
              24 teams: the Premier&apos;s top {PLAYOFF.premierSpots} and the {PLAYOFF.openSpots} best résumés left. Byes go to the best résumés and the other seeds to the strongest teams. It doesn&apos;t affect who goes up or down.
            </Point>
            <Point title="Special cases.">New FBS teams start in League Two. When a team leaves FBS, the next-best team below takes its spot. 2020 is frozen.</Point>
          </ul>
        </section>
        <section aria-labelledby="why">
          <h2 id="why" className="font-display text-xl font-semibold text-ink">Why this model is good</h2>
          <ul className={list}>
            <Point title="Places are earned.">
              After the {START_SEASON} starting point, only results move a team. There is no committee, no poll and no credit for conference or reputation.
            </Point>
            <Point title="The right teams move.">
              {stats.better === stats.swaps ? `In all ${stats.swaps} swaps so far` : `In ${stats.better} of ${stats.swaps} swaps so far`}, the promoted team had a better season than the team it replaced.
            </Point>
            <Point title="Schedules are accounted for.">
              Teams in different conferences rarely play each other, so records alone can mislead. Beating a strong team earns more than beating a weak one, and losing to a strong team costs less.
            </Point>
            <Point title="There is a way up.">
              {stats.topDivision} different teams have reached the Premier. Any team can climb, and even the biggest names can fall.
            </Point>
            <Point title="More games matter.">A team out of the playoff race can still be playing for promotion or to stay up.</Point>
          </ul>
        </section>
    </HowPanel>
  );
}
