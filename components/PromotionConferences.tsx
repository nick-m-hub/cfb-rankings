"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { FROZEN_SEASONS, PLAYOFF, START_SEASON, parseSwaps } from "@/lib/promotion/config";
import { LINKED_SWAPS, PAIRS, SPOTS_PER_CONFERENCE, buildLinkedPlayoff, replayLinked, type LinkedStats } from "@/lib/promotion/linked";
import type { Simulation } from "@/lib/promotion/data";
import { promotionHref } from "@/lib/promotion/registry";
import { SIM, parseRun, simulateLinked, simulatedShare, type SimSchedule } from "@/lib/promotion/simulate";
import { FrozenSeason, HowPanel, MoveList, PlayoffSection, Point, SeasonControls, TeamDialog, TeamButton, TierTable, useSwaps, type PromotionProps, type Teams, type TierLabel } from "./PromotionShared";
import { Button, Card } from "./ui";

const PATH = promotionHref("conferences");
const TIERS: TierLabel[][] = PAIRS.map((pair) => pair.map(({ name, short }) => ({ name, short, the: true })));

interface Props extends PromotionProps {
  simulation: Simulation;
}

export function PromotionConferencesFromUrl(props: Props) {
  const q = useSearchParams();
  return (
    <PromotionConferences
      {...props}
      initialSwaps={parseSwaps(q.get("swaps"), LINKED_SWAPS)}
      initialSimulated={q.get("schedule") === "simulated"}
      initialRun={parseRun(q.get("run"))}
    />
  );
}

export function PromotionConferences({
  data,
  seasons,
  season,
  simulation,
  initialSwaps,
  initialSimulated = false,
  initialRun = 1,
}: Props & { initialSwaps: number; initialSimulated?: boolean; initialRun?: number }) {
  const { teams } = data;
  const [swaps, setSwaps] = useSwaps(initialSwaps, LINKED_SWAPS);
  const [{ simulated, run }, setSchedule] = useState({ simulated: initialSimulated, run: initialRun });
  const [open, setOpen] = useState<number | null>(null);

  function changeSchedule(next: { simulated: boolean; run: number }) {
    setSchedule(next);
    const url = new URL(window.location.href);
    if (next.simulated) url.searchParams.set("schedule", "simulated");
    else url.searchParams.delete("schedule");
    if (next.simulated && next.run > 1) url.searchParams.set("run", String(next.run));
    else url.searchParams.delete("run");
    window.history.replaceState(null, "", url);
  }
  const params = new URLSearchParams();
  if (swaps !== LINKED_SWAPS.default) params.set("swaps", String(swaps));
  if (simulated) params.set("schedule", "simulated");
  if (simulated && run > 1) params.set("run", String(run));
  const query = params.size ? `?${params}` : "";

  const { result, schedule } = useMemo(() => {
    const cfbdId = Object.fromEntries(Object.entries(data.teams).map(([id, t]) => [id, t.cfbdId]));
    const input = { seasons: data.seasons, cfbdId };
    if (!simulated) return { result: replayLinked(input, { swaps }), schedule: undefined };
    const sim = simulateLinked(input, simulation.data, { swaps, run });
    return { result: sim, schedule: sim.schedules.get(season) };
  }, [data, simulation, season, swaps, simulated, run]);
  const shown = result.seasons.find((s) => s.season === season);
  const playoff = useMemo(() => shown && buildLinkedPlayoff(shown, data.strength[season]), [shown, data, season]);
  const openPair = open === null ? undefined : result.pairOf.get(open);

  return (
    <div>
      <SeasonControls path={PATH} range={LINKED_SWAPS} unit="linked conferences" seasons={seasons} season={season} swaps={swaps} onSwaps={setSwaps} query={query} />
      <ScheduleControls simulated={simulated} run={run} season={season} schedule={schedule} onChange={changeSchedule} />
      <HowItWorks swaps={swaps} stats={result.stats} simulated={simulated} />

      {shown && playoff ? (
        <>
          <section aria-labelledby="movement" className="mb-10">
            <h2 id="movement" className="font-display text-2xl font-semibold">Going up, going down</h2>
            <p className="mb-3 text-sm text-muted">
              {shown.final ? `After the ${season} regular season.` : `If the ${season} season ended today, through week ${shown.week}.`} The number is each team&apos;s national résumé rank.
            </p>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {shown.pairs.map(([upper, lower], p) => {
                const [up, low] = TIERS[p];
                return (
                  <Card key={up.name} className="p-4">
                    <h3 className="mb-3 text-sm font-semibold">
                      {up.name} <span aria-hidden className="text-muted">⇄</span>
                      <span className="sr-only"> and</span> {low.name}
                    </h3>
                    <div className="grid grid-cols-2 gap-4">
                      <MoveList title={`↑ To ${up.name}`} tone="text-up" rows={lower.filter((r) => r.move === "up")} teams={teams} onOpen={setOpen} />
                      <MoveList title={`↓ To ${low.name}`} tone="text-down" rows={upper.filter((r) => r.move === "down")} teams={teams} onOpen={setOpen} />
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>

          <PlayoffSection
            playoff={playoff}
            season={season}
            week={shown.week}
            final={shown.final}
            rule={`The top ${SPOTS_PER_CONFERENCE} in each power conference get in, plus the ${PLAYOFF.openSpots} best résumés left from any conference.`}
            tierOf={(r) => TIERS[result.pairOf.get(r.teamId)!][r.division]}
            belowTop="Played in a lower conference"
            teams={teams}
            onOpen={setOpen}
          />

          <section aria-labelledby="tables">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <h2 id="tables" className="font-display text-2xl font-semibold">{season} conferences</h2>
              <nav aria-label="Jump to a pair of conferences" className="flex flex-wrap gap-1.5 text-sm">
                {TIERS.map(([up, low], p) => (
                  <a key={up.name} href={`#pair-${p + 1}`} className="rounded-lg border border-line bg-surface px-2.5 py-1 font-medium hover:border-muted">
                    {up.name} / {low.name}
                  </a>
                ))}
              </nav>
            </div>
            <div className="space-y-6">
              {shown.pairs.map((pair, p) => (
                <div key={TIERS[p][0].name} id={`pair-${p + 1}`} className="grid scroll-mt-28 items-start gap-4 sm:scroll-mt-20 lg:grid-cols-2">
                  {pair.map((rows, d) => (
                    <TierTable
                      key={d}
                      id={`pair-${p + 1}-${d + 1}`}
                      name={TIERS[p][d].name}
                      note={d === 0 ? "Power conference" : `Feeds the ${TIERS[p][0].name}`}
                      above={TIERS[p][0].name}
                      below={TIERS[p][1].name}
                      conferenceLabel="Real conf."
                      odds={simulated ? simulation.odds[swaps] : undefined}
                      rows={rows}
                      teams={teams}
                      onOpen={setOpen}
                    />
                  ))}
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">
              <span className="text-up">↑</span> and <span className="text-down">↓</span> by a name: the team was promoted or relegated last season. Tap a team for its history{simulated ? " and schedule" : ""}.
              {simulated && ` Teams are ordered by conference record, then résumé. Odds: how often the team was in the power conference in ${season} across ${SIM.runs} other simulated histories, give or take about 4 points.`}
            </p>
          </section>
        </>
      ) : simulated && !FROZEN_SEASONS.includes(season) ? (
        <Card className="p-5">
          <h2 className="font-display text-2xl font-semibold">{season} isn&apos;t simulated yet</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">Schedules are simulated after the regular season ends. Until then, pick an earlier season or switch to real results.</p>
        </Card>
      ) : (
        <FrozenSeason season={season} path={PATH} query={query} />
      )}

      {open !== null && openPair !== undefined && (
        <TeamDialog
          key={open}
          id={open}
          teams={teams}
          rows={result.history.get(open) ?? []}
          tiers={TIERS[openPair]}
          tierLabel="Conference"
          sizes={new Map(result.seasons.map((s) => [s.season, s.pairs[openPair].map((rows) => rows.length)]))}
          onClose={() => setOpen(null)}
        >
          {schedule && <TeamSchedule id={open} season={season} schedule={schedule} teams={teams} onOpen={setOpen} />}
        </TeamDialog>
      )}
    </div>
  );
}

function ScheduleControls({ simulated, run, season, schedule, onChange }: { simulated: boolean; run: number; season: number; schedule?: SimSchedule; onChange: (next: { simulated: boolean; run: number }) => void }) {
  return (
    <Card className="mb-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span id="schedule-label" className="text-muted">Games</span>
          <div role="group" aria-labelledby="schedule-label" className="inline-flex rounded-lg border border-line bg-surface p-0.5">
            {[false, true].map((v) => (
              <button
                key={String(v)}
                type="button"
                aria-pressed={simulated === v}
                onClick={() => onChange({ simulated: v, run })}
                className={`rounded-md px-3 py-1 font-medium transition ${simulated === v ? "bg-ink text-bg" : "text-muted hover:text-ink"}`}
              >
                {v ? "Simulated schedule" : "Real results"}
              </button>
            ))}
          </div>
        </div>
        {simulated && (
          <div className="flex items-center gap-3">
            <Button onClick={() => onChange({ simulated: true, run: run + 1 })}>Simulate again</Button>
            <span className="text-muted tabular-nums" aria-live="polite">History #{run}</span>
          </div>
        )}
      </div>
      <p className="mt-3 text-xs text-muted">
        {simulated
          ? `Teams play their own conference in this what-if. Real results are kept where two teams really met.${schedule ? ` In ${season}, ${Math.round(simulatedShare(schedule) * 100)}% of conference games here are simulated.` : ""}`
          : "Every team keeps the schedule it really played, whatever conference it's in here."}
      </p>
    </Card>
  );
}

function TeamSchedule({ id, season, schedule, teams, onOpen }: { id: number; season: number; schedule: SimSchedule; teams: Teams; onOpen: (id: number) => void }) {
  const games = schedule.games.filter((g) => g.home === id || g.away === id).sort((a, b) => Number(b.conference) - Number(a.conference));
  const fcs = schedule.fcs.filter(([team]) => team === id);
  const result = (won: boolean) => <span className={`font-semibold ${won ? "text-up" : "text-down"}`}>{won ? "W" : "L"}</span>;
  return (
    <section aria-labelledby="schedule" className="mt-5">
      <h3 id="schedule" className="mb-1 text-sm font-semibold">{season} schedule in this history</h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th scope="col" className="py-1.5 font-medium">Opponent</th>
            <th scope="col" className="py-1.5 font-medium">Game</th>
            <th scope="col" className="py-1.5 text-right font-medium">Result</th>
          </tr>
        </thead>
        <tbody>
          {games.map((g) => {
            const home = g.home === id;
            const won = home === g.homeWon;
            const score = g.score && (home ? g.score : [g.score[1], g.score[0]]);
            return (
              <tr key={`${g.home}-${g.away}`} className="border-b border-line/60 tabular-nums">
                <td className="py-1">
                  <span className="flex items-center gap-1.5">
                    <span className="w-5 shrink-0 text-xs text-muted">{g.neutral ? "vs" : home ? "vs" : "at"}</span>
                    <TeamButton teams={teams} id={home ? g.away : g.home} onOpen={onOpen} size={18} />
                  </span>
                </td>
                <td className="py-1 text-xs text-muted">{g.conference ? "Conference" : "Non-conf."}</td>
                <td className="py-1 text-right whitespace-nowrap">
                  {result(won)} {score ? score.join("-") : <span className="text-xs text-muted italic">simulated</span>}
                </td>
              </tr>
            );
          })}
          {fcs.map(([, pf, pa], i) => (
            <tr key={`fcs-${i}`} className="border-b border-line/60 tabular-nums">
              <td className="py-1 pl-[26px]">FCS opponent</td>
              <td className="py-1 text-xs text-muted">Non-conf.</td>
              <td className="py-1 text-right">{result(pf > pa)} {pf}-{pa}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function HowItWorks({ swaps, stats, simulated }: { swaps: number; stats: LinkedStats; simulated: boolean }) {
  const list = "mt-2 list-disc space-y-2 pl-5";
  return (
    <HowPanel>
      <section aria-labelledby="how">
        <h2 id="how" className="font-display text-xl font-semibold text-ink">How it works</h2>
        <ul className={list}>
          <Point title="Five pairs.">
            {PAIRS.map(([up, low]) => `${up.name} and ${low.name}`).join(", ")}. They start with their real {START_SEASON} teams.
          </Point>
          {simulated ? (
            <>
              <Point title="Everyone plays its own conference.">
                Each team plays 8 or 9 games in the conference it has reached here and about {SIM.games} in all. If two teams really met that season, the real result counts. The rest are simulated from both teams&apos; <Link href="/methodology" className="text-accent underline underline-offset-2">best-team ratings</Link>, home field and as much luck as real games have.
              </Point>
              <Point title="Conference record decides.">Ties go to the better résumé. There are no conference title games.</Point>
              <Point title="One history of many.">
                &ldquo;Simulate again&rdquo; replays everything since {START_SEASON} with new luck. The link keeps the history you&apos;re looking at. The odds column shows how often each team ended up in the power conference.
              </Point>
            </>
          ) : (
          <Point title="Results decide.">
            Teams are ordered by our <Link href="/methodology" className="text-accent underline underline-offset-2">most deserving score</Link>, which credits each win or loss for how hard the game was. The whole regular season counts, non-conference and conference title games included. Bowls and the real playoff don&apos;t.
          </Point>
          )}
          <Point title="Automatic movement.">
            {swaps === 1 ? "The top team of each lower conference swaps places with the bottom team" : `The top ${swaps} of each lower conference swap places with the bottom ${swaps}`} of its power conference, and next season starts from there. Real conference moves since {START_SEASON} are ignored.
          </Point>
          <Point title="The playoff.">
            24 teams: the top {SPOTS_PER_CONFERENCE} in each power conference and the {PLAYOFF.openSpots} best résumés left. Byes go to the best résumés and the other seeds to the strongest teams. It doesn&apos;t affect who goes up or down.
          </Point>
          <Point title="Special cases.">
            Independents are placed by fit: Notre Dame in the ACC, BYU in the Mountain West, Army and Navy in the American and Liberty in C-USA. New FBS teams start in the lower conference they joined. 2020 is frozen.
          </Point>
        </ul>
      </section>
      <section aria-labelledby="why">
        <h2 id="why" className="font-display text-xl font-semibold text-ink">Why this model is good</h2>
        <ul className={list}>
          <Point title="Conferences still matter.">Teams move between neighbors, so regions and many old rivalries stay together.</Point>
          {simulated ? (
            <Point title="Teams are judged against their rivals.">A promoted team has to beat its new conference to stay, not its old schedule.</Point>
          ) : (
            <Point title="Places are earned.">After {START_SEASON}, only results move a team. There is no committee, no poll and no TV deal.</Point>
          )}
          <Point title="The right teams move.">
            {stats.better === stats.swaps ? `In all ${stats.swaps} swaps so far` : `In ${stats.better} of ${stats.swaps} swaps so far`}, the promoted team had a better season than the team it replaced.
          </Point>
          <Point title="There is a way up.">{stats.climbers} teams that started in a lower conference have played their way into a power conference{simulated ? " in this history" : ""}.</Point>
          <Point title="Both ends of the table count.">The top of a power conference plays for playoff spots and the bottom plays to stay up.</Point>
        </ul>
      </section>
    </HowPanel>
  );
}
