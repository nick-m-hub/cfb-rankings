"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_SWAPS, FIRST_SNAPSHOT_SEASON, FROZEN_SEASONS, LEAGUES_PATH, LEAGUE_NAMES, LEAGUE_SHORT, MAX_SWAPS, MIN_SWAPS, PLAYOFF, START_SEASON, parseSwaps } from "@/lib/promotion/config";
import type { PromotionData } from "@/lib/promotion/data";
import { byConference, replay, swapStats, type Arrival, type DivisionRow, type HistoryRow, type SeasonResult, type SwapStats } from "@/lib/promotion/engine";
import { drawnSlots } from "@/lib/playoff-models/shared/bracket";
import { buildPlayoff, type Strength } from "@/lib/promotion/playoff";
import { PlayoffBracket, type BracketTeam } from "./PlayoffBracket";
import { TeamHistoryChart } from "./TeamHistoryChart";
import { TeamLogo } from "./TeamLogo";
import { Card, Select } from "./ui";

const CONF_SHORT: Record<string, string> = {
  "American Athletic": "American",
  "Conference USA": "C-USA",
  "Mid-American": "MAC",
  "FBS Independents": "Independent",
};
const short = (c: string | null) => (c === null ? "Independent" : CONF_SHORT[c] ?? c);
const rec = (r: DivisionRow) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}`;
const swapsQuery = (swaps: number) => (swaps === DEFAULT_SWAPS ? "" : `?swaps=${swaps}`);

type Teams = PromotionData["teams"];
const teamInfo = (teams: Teams, id: number) => teams[id] ?? { name: `Team ${id}`, cfbdId: null, color: null };

const ARRIVAL: Record<NonNullable<Arrival>, { mark: string; label: string; className: string }> = {
  promoted: { mark: "↑", label: "Promoted into this league last season", className: "text-up" },
  relegated: { mark: "↓", label: "Relegated into this league last season", className: "text-down" },
  filled: { mark: "↑", label: "Moved up to fill a spot left by a team that left FBS", className: "text-up" },
  new: { mark: "new", label: "New to FBS this season", className: "text-muted" },
};

interface Props {
  data: PromotionData;
  /** Seasons with a page, newest first (frozen ones included). */
  seasons: number[];
  season: number;
}

export function PromotionLeaguesFromUrl(props: Props) {
  return <PromotionLeagues {...props} initialSwaps={parseSwaps(useSearchParams().get("swaps"))} />;
}

export function PromotionLeagues({ data, seasons, season, initialSwaps }: Props & { initialSwaps: number }) {
  const router = useRouter();
  const { teams } = data;
  const [swaps, setSwaps] = useState(initialSwaps);
  const [open, setOpen] = useState<number | null>(null);

  const result = useMemo(() => {
    const cfbdId = Object.fromEntries(Object.entries(data.teams).map(([id, t]) => [id, t.cfbdId]));
    return replay({ start: data.start, seasons: data.seasons, cfbdId }, { swaps });
  }, [data, swaps]);
  const stats = useMemo(() => swapStats(result), [result]);
  const shown = result.seasons.find((s) => s.season === season);

  // Write to the URL once the slider settles (Safari limits history.replaceState calls).
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  function onSwaps(v: number) {
    setSwaps(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      const url = new URL(window.location.href);
      if (v === DEFAULT_SWAPS) url.searchParams.delete("swaps");
      else url.searchParams.set("swaps", String(v));
      window.history.replaceState(null, "", url);
    }, 400);
  }

  return (
    <div>
      <Card className="mb-3 flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-8 sm:p-5">
        <Select label="Season" value={season} onChange={(e) => router.push(`${LEAGUES_PATH}/${e.target.value}${swapsQuery(swaps)}`)}>
          {seasons.map((s) => (
            <option key={s} value={s}>
              {s}
              {FROZEN_SEASONS.includes(s) ? " (frozen)" : ""}
            </option>
          ))}
        </Select>
        <div className="flex-1">
          <label htmlFor="swaps" className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-muted">Teams swapped between leagues each season</span>
            <span className="font-semibold tabular-nums whitespace-nowrap">
              {swaps} up, {swaps} down
            </span>
          </label>
          <input
            id="swaps"
            type="range"
            min={MIN_SWAPS}
            max={MAX_SWAPS}
            step={1}
            value={swaps}
            onChange={(e) => onSwaps(Number(e.target.value))}
            aria-valuetext={`${swaps} up, ${swaps} down`}
            className="blend mt-3 w-full"
            style={{ "--fill": `${((swaps - MIN_SWAPS) / (MAX_SWAPS - MIN_SWAPS)) * 100}%` } as React.CSSProperties}
          />
          <p className="mt-2 text-xs text-muted">Replays every season since {START_SEASON}, so earlier movement changes too.</p>
        </div>
      </Card>

      <HowItWorks swaps={swaps} stats={stats} />

      {shown ? <SeasonView shown={shown} teams={teams} strength={data.strength[season]} onOpen={setOpen} /> : <FrozenSeason season={season} swaps={swaps} />}

      {open !== null && <TeamDialog key={open} id={open} teams={teams} rows={result.history.get(open) ?? []} seasons={result.seasons} onClose={() => setOpen(null)} />}
    </div>
  );
}

function FrozenSeason({ season, swaps }: { season: number; swaps: number }) {
  return (
    <Card className="p-5">
      <h2 className="font-display text-2xl font-semibold">{season} is frozen</h2>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        COVID left teams with anywhere from 2 to 12 games, so nobody moved. Every team kept the place it earned in {season - 1} and played there in {season + 1}.
      </p>
      <p className="mt-3 flex gap-4 text-sm font-medium text-accent">
        <Link href={`${LEAGUES_PATH}/${season - 1}${swapsQuery(swaps)}`} className="hover:underline">← {season - 1}</Link>
        <Link href={`${LEAGUES_PATH}/${season + 1}${swapsQuery(swaps)}`} className="hover:underline">{season + 1} →</Link>
      </p>
    </Card>
  );
}

function TeamButton({ teams, id, onOpen, size = 20, wrap = false }: { teams: Teams; id: number; onOpen: (id: number) => void; size?: number; wrap?: boolean }) {
  const t = teamInfo(teams, id);
  return (
    <button type="button" onClick={() => onOpen(id)} aria-haspopup="dialog" aria-label={`${t.name}: league history`} className="flex max-w-full min-w-0 items-center gap-2 py-0.5 text-left hover:underline">
      <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={size} />
      <span className={`font-medium ${wrap ? "leading-tight" : "truncate"}`}>{t.name}</span>
    </button>
  );
}

function SeasonView({ shown, teams, strength, onOpen }: { shown: SeasonResult; teams: Teams; strength: Strength | undefined; onOpen: (id: number) => void }) {
  const { divisions, final, season } = shown;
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

      <PlayoffSection shown={shown} teams={teams} strength={strength} onOpen={onOpen} />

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
            <LeagueTable key={d} division={d} rows={rows} teams={teams} onOpen={onOpen} />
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

function PlayoffSection({ shown, teams, strength, onOpen }: { shown: SeasonResult; teams: Teams; strength: Strength | undefined; onOpen: (id: number) => void }) {
  const { field, open, firstOut, bracket, strengthRank } = useMemo(() => buildPlayoff(shown, strength), [shown, strength]);
  const { season, week, final } = shown;
  function bracketTeam(seed: number): BracketTeam | undefined {
    const r = field[seed - 1];
    if (!r) return undefined;
    const t = teamInfo(teams, r.teamId);
    const s = strengthRank.get(r.teamId);
    const league = LEAGUE_NAMES[r.division];
    return {
      id: r.teamId,
      name: t.name,
      cfbdId: t.cfbdId,
      color: t.color,
      title: `${t.name} (${rec(r)}): ${league}, résumé #${r.nationalRank}${s ? `, strength #${s}` : ""}`,
      badge: r.division === 0 ? undefined : { label: LEAGUE_SHORT[r.division], title: `Played in ${r.division === 1 ? "the " : ""}${league}`, tone: "accent" },
    };
  }
  const below = [...new Set(field.map((r) => r.division))].filter((d) => d > 0).sort();
  return (
    <section aria-labelledby="playoff" className="mb-10">
      <h2 id="playoff" className="font-display text-2xl font-semibold">{season} playoff</h2>
      <p className="mb-4 max-w-3xl text-sm text-muted">
        {final ? "" : `If the season ended today, through week ${week}. `}The Premier&apos;s top {PLAYOFF.premierSpots} get in, plus the {PLAYOFF.openSpots} best résumés left from any league. The top {PLAYOFF.byes} résumés get byes.{" "}
        {strengthRank.size > 0 ? `Seeds ${PLAYOFF.byes + 1} to ${field.length} go by strength, the median of several outside computer ratings.` : "There aren't enough outside ratings yet to seed by strength, so every seed goes by résumé."}
      </p>
      <PlayoffBracket slots={drawnSlots(bracket)} team={bracketTeam} onOpen={onOpen} campusRounds={2} neutralFrom={4} />
      {below.length > 0 && (
        <p className="mt-2 text-xs text-muted">
          Played below the Premier: {below.map((d) => `${LEAGUE_SHORT[d]} = ${LEAGUE_NAMES[d]}`).join(", ")}.
        </p>
      )}
      <Card className="mt-4 grid gap-6 p-4 sm:grid-cols-2">
        <SpotList title="The four open spots" rows={open} teams={teams} onOpen={onOpen} />
        <SpotList title="First four out" rows={firstOut} teams={teams} onOpen={onOpen} />
      </Card>
      {season < FIRST_SNAPSHOT_SEASON && strengthRank.size > 0 && (
        <p className="mt-3 text-xs text-muted">Strength for {season} mostly uses end-of-season ratings, which include that year&apos;s bowls and real playoff.</p>
      )}
    </section>
  );
}

function SpotList({ title, rows, teams, onOpen }: { title: string; rows: DivisionRow[]; teams: Teams; onOpen: (id: number) => void }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1.5 text-sm font-semibold">{title}</h3>
      <ul className="space-y-1 text-sm">
        {rows.map((r) => (
          <li key={r.teamId} className="flex items-center justify-between gap-3">
            <TeamButton teams={teams} id={r.teamId} onOpen={onOpen} size={18} />
            <span className="shrink-0 text-xs text-muted tabular-nums">
              {LEAGUE_NAMES[r.division]} · {rec(r)} · #{r.nationalRank}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MoveList({ title, tone, rows, teams, onOpen }: { title: string; tone: string; rows: DivisionRow[]; teams: Teams; onOpen: (id: number) => void }) {
  return (
    <div className="min-w-0">
      <h4 className={`mb-1 text-xs font-semibold ${tone}`}>{title}</h4>
      <ul className="space-y-1.5 text-sm">
        {rows.map((r) => (
          <li key={r.teamId}>
            <TeamButton teams={teams} id={r.teamId} onOpen={onOpen} size={18} wrap />
            <p className="pl-[26px] text-xs text-muted tabular-nums">
              {rec(r)} · #{r.nationalRank}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LeagueTable({ division, rows, teams, onOpen }: { division: number; rows: DivisionRow[]; teams: Teams; onOpen: (id: number) => void }) {
  return (
    <Card id={`league-${division + 1}`} className="scroll-mt-28 overflow-hidden sm:scroll-mt-20">
      <table className="w-full table-fixed text-sm">
        <caption className="px-3 pt-3 pb-2 text-left font-display text-lg font-semibold">
          {LEAGUE_NAMES[division]} <span className="font-sans text-xs font-medium text-muted">Tier {division + 1}</span>
        </caption>
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th scope="col" className="w-9 py-1.5 pl-3 font-medium"><span className="sr-only">Finish</span><span aria-hidden>#</span></th>
            <th scope="col" className="py-1.5 pl-1 font-medium">Team</th>
            <th scope="col" className="hidden w-28 py-1.5 font-medium sm:table-cell">Conference</th>
            <th scope="col" className="w-14 py-1.5 text-right font-medium">Record</th>
            <th scope="col" className="w-16 py-1.5 pr-3 text-right font-medium">Résumé</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const zoneStart = r.move !== null && rows[i - 1]?.move !== r.move;
            const zone = r.move === "up" ? "bg-up/[0.08]" : r.move === "down" ? "bg-down/[0.08]" : "";
            return [
              zoneStart && (
                <tr key={`zone-${r.move}`} className={zone}>
                  {/* The conference column is hidden on phones, so a plain colSpan={5} would add an empty column there. */}
                  <th scope="rowgroup" colSpan={4} className={`px-3 pt-2 pb-0.5 text-left text-xs font-semibold ${r.move === "up" ? "text-up" : "text-down"}`}>
                    {r.move === "up" ? `↑ Promotion to ${LEAGUE_NAMES[division - 1]}` : `↓ Relegation to ${LEAGUE_NAMES[division + 1]}`}
                  </th>
                  <td className="hidden sm:table-cell" />
                </tr>
              ),
              <tr key={r.teamId} className={`border-b border-line/60 last:border-0 ${zone}`}>
                <td className="py-1 pl-3 text-muted tabular-nums">{r.finish}</td>
                <td className="py-1 pr-2 pl-1">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <TeamButton teams={teams} id={r.teamId} onOpen={onOpen} />
                    {r.arrival && <ArrivalMark arrival={r.arrival} />}
                  </span>
                </td>
                <td className="hidden truncate py-1 pr-2 text-xs text-muted sm:table-cell">{short(r.conference)}</td>
                <td className="py-1 text-right tabular-nums">{rec(r)}</td>
                <td className="py-1 pr-3 text-right text-muted tabular-nums">#{r.nationalRank}</td>
              </tr>,
            ];
          })}
        </tbody>
      </table>
    </Card>
  );
}

function ArrivalMark({ arrival }: { arrival: NonNullable<Arrival> }) {
  const a = ARRIVAL[arrival];
  return (
    <span title={a.label} className={`shrink-0 text-xs font-semibold ${a.className}`}>
      <span aria-hidden>{a.mark}</span>
      <span className="sr-only">{a.label}</span>
    </span>
  );
}

function outcome(r: HistoryRow): { text: string; className: string } {
  if (r.move === null) return { text: "Stayed", className: "text-muted" };
  const up = r.move === "up";
  const verb = r.final ? (up ? "Promoted" : "Relegated") : up ? "In promotion zone" : "In relegation zone";
  return { text: `${up ? "↑" : "↓"} ${verb}`, className: up ? "text-up" : "text-down" };
}

function TeamDialog({ id, teams, rows, seasons, onClose }: { id: number; teams: Teams; rows: HistoryRow[]; seasons: SeasonResult[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const t = teamInfo(teams, id);
  if (rows.length === 0) return null;
  const last = rows[rows.length - 1];
  const ups = rows.filter((r) => r.final && r.move === "up").length;
  const downs = rows.filter((r) => r.final && r.move === "down").length;
  const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-label={`${t.name} league history`}
      className="m-auto w-[calc(100%-1rem)] max-w-2xl rounded-xl bg-transparent p-0 text-ink backdrop:bg-black/50"
    >
      <Card className="relative p-4">
        <button onClick={() => ref.current?.close()} aria-label="Close" className="absolute top-3 right-3 rounded-md px-2 py-1 text-lg leading-none text-muted hover:bg-ink/[0.06] hover:text-ink">
          ×
        </button>
        <div className="mb-4 flex items-center gap-3 pr-8">
          <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={36} />
          <div>
            <h2 className="font-display text-xl font-semibold">{t.name}</h2>
            <p className="text-sm text-muted">
              {LEAGUE_NAMES[last.division]} in {last.season} · {ups ? `promoted ${times(ups)}` : "never promoted"}, {downs ? `relegated ${times(downs)}` : "never relegated"}
            </p>
          </div>
        </div>
        <TeamHistoryChart name={t.name} rows={rows} from={seasons[0].season} to={seasons[seasons.length - 1].season} sizes={new Map(seasons.map((s) => [s.season, s.divisions.map((d) => d.length)]))} />
        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="py-1.5 font-medium">Season</th>
              <th scope="col" className="py-1.5 font-medium">League</th>
              <th scope="col" className="py-1.5 font-medium">Finish</th>
              <th scope="col" className="py-1.5 font-medium">Record</th>
              <th scope="col" className="py-1.5 font-medium">Result</th>
            </tr>
          </thead>
          <tbody>
            {[...rows].reverse().map((r) => {
              const o = outcome(r);
              return (
                <tr key={r.season} className="border-b border-line/60 tabular-nums last:border-0">
                  <th scope="row" className="py-1.5 text-left font-medium">{r.season}</th>
                  <td className="py-1.5">{LEAGUE_NAMES[r.division]}</td>
                  <td className="py-1.5">{r.finish}</td>
                  <td className="py-1.5">{rec(r)}</td>
                  <td className={`py-1.5 ${o.className}`}>{o.text}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted">2020 is frozen: no games counted and nobody moved.</p>
      </Card>
    </dialog>
  );
}

function Point({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li>
      <strong className="font-semibold text-ink">{title}</strong> {children}
    </li>
  );
}

/** Open by default (Nick, 2026-12-22); a native <details>, so it works by keyboard and before the page's scripts load. */
function HowItWorks({ swaps, stats }: { swaps: number; stats: SwapStats }) {
  const list = "mt-2 list-disc space-y-2 pl-5";
  return (
    <details open className="group mb-8 rounded-xl border border-line bg-surface">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-semibold hover:bg-ink/[0.03] sm:px-5 [&::-webkit-details-marker]:hidden">
        How it works and why it&apos;s a good model
        <svg aria-hidden viewBox="0 0 12 12" className="h-3 w-3 shrink-0 text-muted transition group-open:rotate-180">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="grid gap-x-10 gap-y-6 border-t border-line px-4 py-4 text-sm text-muted sm:px-5 lg:grid-cols-2">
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
      </div>
    </details>
  );
}
