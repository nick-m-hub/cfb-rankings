"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { PLAYOFF, START_SEASON, parseSwaps } from "@/lib/promotion/config";
import { LINKED_SWAPS, PAIRS, SPOTS_PER_CONFERENCE, buildLinkedPlayoff, replayLinked, type LinkedStats } from "@/lib/promotion/linked";
import { promotionHref } from "@/lib/promotion/registry";
import { FrozenSeason, HowPanel, MoveList, PlayoffSection, Point, SeasonControls, TeamDialog, TierTable, swapsQuery, useSwaps, type PromotionProps, type TierLabel } from "./PromotionShared";
import { Card } from "./ui";

const PATH = promotionHref("conferences");
const TIERS: TierLabel[][] = PAIRS.map((pair) => pair.map(({ name, short }) => ({ name, short, the: true })));

export function PromotionConferencesFromUrl(props: PromotionProps) {
  return <PromotionConferences {...props} initialSwaps={parseSwaps(useSearchParams().get("swaps"), LINKED_SWAPS)} />;
}

export function PromotionConferences({ data, seasons, season, initialSwaps }: PromotionProps & { initialSwaps: number }) {
  const { teams } = data;
  const [swaps, setSwaps] = useSwaps(initialSwaps, LINKED_SWAPS);
  const [open, setOpen] = useState<number | null>(null);

  const result = useMemo(() => {
    const cfbdId = Object.fromEntries(Object.entries(data.teams).map(([id, t]) => [id, t.cfbdId]));
    return replayLinked({ seasons: data.seasons, cfbdId }, { swaps });
  }, [data, swaps]);
  const shown = result.seasons.find((s) => s.season === season);
  const playoff = useMemo(() => shown && buildLinkedPlayoff(shown, data.strength[season]), [shown, data, season]);
  const openPair = open === null ? undefined : result.pairOf.get(open);

  return (
    <div>
      <SeasonControls path={PATH} range={LINKED_SWAPS} unit="linked conferences" seasons={seasons} season={season} swaps={swaps} onSwaps={setSwaps} />
      <HowItWorks swaps={swaps} stats={result.stats} />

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
                      rows={rows}
                      teams={teams}
                      onOpen={setOpen}
                    />
                  ))}
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">
              <span className="text-up">↑</span> and <span className="text-down">↓</span> by a name: the team was promoted or relegated last season. Tap a team for its history.
            </p>
          </section>
        </>
      ) : (
        <FrozenSeason season={season} path={PATH} query={swapsQuery(swaps, LINKED_SWAPS)} />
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
        />
      )}
    </div>
  );
}

function HowItWorks({ swaps, stats }: { swaps: number; stats: LinkedStats }) {
  const list = "mt-2 list-disc space-y-2 pl-5";
  return (
    <HowPanel>
      <section aria-labelledby="how">
        <h2 id="how" className="font-display text-xl font-semibold text-ink">How it works</h2>
        <ul className={list}>
          <Point title="Five pairs.">
            {PAIRS.map(([up, low]) => `${up.name} and ${low.name}`).join(", ")}. They start with their real {START_SEASON} teams.
          </Point>
          <Point title="Results decide.">
            Teams are ordered by our <Link href="/methodology" className="text-accent underline underline-offset-2">most deserving score</Link>, which credits each win or loss for how hard the game was. The whole regular season counts, non-conference and conference title games included. Bowls and the real playoff don&apos;t.
          </Point>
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
          <Point title="Places are earned.">After {START_SEASON}, only results move a team. There is no committee, no poll and no TV deal.</Point>
          <Point title="The right teams move.">
            {stats.better === stats.swaps ? `In all ${stats.swaps} swaps so far` : `In ${stats.better} of ${stats.swaps} swaps so far`}, the promoted team had a better season than the team it replaced.
          </Point>
          <Point title="There is a way up.">{stats.climbers} teams that started in a lower conference have played their way into a power conference.</Point>
          <Point title="Both ends of the table count.">The top of a power conference plays for playoff spots and the bottom plays to stay up.</Point>
        </ul>
      </section>
    </HowPanel>
  );
}
