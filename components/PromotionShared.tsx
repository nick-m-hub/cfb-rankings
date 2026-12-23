"use client";

// Pieces shared by the promotion and relegation pages (National Leagues, Linked Conferences). "Tier" here is a
// league or a conference: a list of rows teams move into and out of.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { drawnSlots } from "@/lib/playoff-models/shared/bracket";
import { FIRST_SNAPSHOT_SEASON, FROZEN_SEASONS, PLAYOFF, START_SEASON, type SwapRange } from "@/lib/promotion/config";
import type { PromotionData } from "@/lib/promotion/data";
import type { Arrival, DivisionRow, HistoryRow } from "@/lib/promotion/engine";
import type { Playoff } from "@/lib/promotion/playoff";
import { PlayoffBracket, type BracketTeam } from "./PlayoffBracket";
import { TeamHistoryChart } from "./TeamHistoryChart";
import { TeamLogo } from "./TeamLogo";
import { Card, Select } from "./ui";

export interface TierLabel {
  name: string;
  /** For chart axes and bracket tags. */
  short: string;
  /** Reads with "the" in a sentence ("the Premier", "the MAC"). */
  the?: boolean;
}

const CONF_SHORT: Record<string, string> = {
  "American Athletic": "American",
  "Conference USA": "C-USA",
  "Mid-American": "MAC",
  "FBS Independents": "Independent",
};
export const short = (c: string | null) => (c === null ? "Independent" : CONF_SHORT[c] ?? c);
const rec = (r: DivisionRow) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}`;
export const swapsQuery = (swaps: number, range: SwapRange) => (swaps === range.default ? "" : `?swaps=${swaps}`);

/** Whole percent, without calling a rare event never or a likely one certain. */
export function percent(share: number): string {
  if (share > 0 && share < 0.01) return "<1%";
  if (share < 1 && share > 0.99) return ">99%";
  return `${Math.round(share * 100)}%`;
}

export type Teams = PromotionData["teams"];
export const teamInfo = (teams: Teams, id: number) => teams[id] ?? { name: `Team ${id}`, cfbdId: null, color: null };

const ARRIVAL: Record<NonNullable<Arrival>, { mark: string; label: string; className: string }> = {
  promoted: { mark: "↑", label: "Promoted last season", className: "text-up" },
  relegated: { mark: "↓", label: "Relegated last season", className: "text-down" },
  filled: { mark: "↑", label: "Moved up to fill a spot left by a team that left FBS", className: "text-up" },
  new: { mark: "new", label: "New to FBS this season", className: "text-muted" },
};

export interface PromotionProps {
  data: PromotionData;
  /** Seasons with a page, newest first (frozen ones included). */
  seasons: number[];
  season: number;
}

/** The swaps setting, kept in `?swaps=` (left out at the default). */
export function useSwaps(initial: number, range: SwapRange): [number, (v: number) => void] {
  const [swaps, setSwaps] = useState(initial);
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
      if (v === range.default) url.searchParams.delete("swaps");
      else url.searchParams.set("swaps", String(v));
      window.history.replaceState(null, "", url);
    }, 400);
  }
  return [swaps, onSwaps];
}

export function SeasonControls({
  path,
  range,
  unit,
  seasons,
  season,
  swaps,
  onSwaps,
  query = swapsQuery(swaps, range),
}: {
  path: string;
  range: SwapRange;
  /** What teams move between: "leagues" or "linked conferences". */
  unit: string;
  seasons: number[];
  season: number;
  swaps: number;
  onSwaps: (v: number) => void;
  /** The page's settings as a query string, kept when the season changes. */
  query?: string;
}) {
  const router = useRouter();
  return (
    <Card className="mb-3 flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-8 sm:p-5">
      <Select label="Season" value={season} onChange={(e) => router.push(`${path}/${e.target.value}${query}`)}>
        {seasons.map((s) => (
          <option key={s} value={s}>
            {s}
            {FROZEN_SEASONS.includes(s) ? " (frozen)" : ""}
          </option>
        ))}
      </Select>
      <div className="flex-1">
        <label htmlFor="swaps" className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-muted">Teams swapped between {unit} each season</span>
          <span className="font-semibold tabular-nums whitespace-nowrap">
            {swaps} up, {swaps} down
          </span>
        </label>
        <input
          id="swaps"
          type="range"
          min={range.min}
          max={range.max}
          step={1}
          value={swaps}
          onChange={(e) => onSwaps(Number(e.target.value))}
          aria-valuetext={`${swaps} up, ${swaps} down`}
          className="blend mt-3 w-full"
          style={{ "--fill": `${((swaps - range.min) / (range.max - range.min)) * 100}%` } as React.CSSProperties}
        />
        <p className="mt-2 text-xs text-muted">Replays every season since {START_SEASON}, so earlier movement changes too.</p>
      </div>
    </Card>
  );
}

/** Open by default (Nick, 2026-12-22); a native <details>, so it works by keyboard and before the page's scripts load. */
export function HowPanel({ children }: { children: React.ReactNode }) {
  return (
    <details open className="group mb-8 rounded-xl border border-line bg-surface">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-semibold hover:bg-ink/[0.03] sm:px-5 [&::-webkit-details-marker]:hidden">
        How it works and why it&apos;s a good model
        <svg aria-hidden viewBox="0 0 12 12" className="h-3 w-3 shrink-0 text-muted transition group-open:rotate-180">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="grid gap-x-10 gap-y-6 border-t border-line px-4 py-4 text-sm text-muted sm:px-5 lg:grid-cols-2">
        {children}
      </div>
    </details>
  );
}

export function Point({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li>
      <strong className="font-semibold text-ink">{title}</strong> {children}
    </li>
  );
}

export function FrozenSeason({ season, path, query }: { season: number; path: string; query: string }) {
  return (
    <Card className="p-5">
      <h2 className="font-display text-2xl font-semibold">{season} is frozen</h2>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        COVID left teams with anywhere from 2 to 12 games, so nobody moved. Every team kept the place it earned in {season - 1} and played there in {season + 1}.
      </p>
      <p className="mt-3 flex gap-4 text-sm font-medium text-accent">
        <Link href={`${path}/${season - 1}${query}`} className="hover:underline">← {season - 1}</Link>
        <Link href={`${path}/${season + 1}${query}`} className="hover:underline">{season + 1} →</Link>
      </p>
    </Card>
  );
}

export function TeamButton({ teams, id, onOpen, size = 20, wrap = false }: { teams: Teams; id: number; onOpen: (id: number) => void; size?: number; wrap?: boolean }) {
  const t = teamInfo(teams, id);
  return (
    <button type="button" onClick={() => onOpen(id)} aria-haspopup="dialog" aria-label={`${t.name}: history`} className="flex max-w-full min-w-0 items-center gap-2 py-0.5 text-left hover:underline">
      <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={size} />
      <span className={`font-medium ${wrap ? "leading-tight" : "truncate"}`}>{t.name}</span>
    </button>
  );
}

export function MoveList({ title, tone, rows, teams, onOpen }: { title: string; tone: string; rows: DivisionRow[]; teams: Teams; onOpen: (id: number) => void }) {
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

export function TierTable({
  id,
  name,
  note,
  above,
  below,
  conferenceLabel = "Conference",
  simulated,
  rows,
  teams,
  onOpen,
}: {
  id: string;
  name: string;
  note: string;
  /** Names of the tiers its movers go to. */
  above?: string;
  below?: string;
  conferenceLabel?: string;
  /** Simulated schedules: adds each team's record inside the tier and its odds, in place of its real conference. */
  simulated?: {
    /** Header of the record inside the tier. */
    label: string;
    /** What the table is ordered by. Phones fit two number columns: that record and the odds, or overall record and résumé. */
    by: "record" | "resume";
    odds: (teamId: number) => number;
  };
  rows: DivisionRow[];
  teams: Teams;
  onOpen: (id: number) => void;
}) {
  const inside = simulated?.by === "resume" ? "hidden sm:table-cell" : "";
  const overall = simulated?.by === "record" ? "hidden sm:table-cell" : "";
  // The last column on screen needs the edge padding.
  const resumePad = simulated ? (simulated.by === "resume" ? "pr-3 sm:pr-0" : "") : "pr-3";
  return (
    <Card id={id} className="scroll-mt-28 overflow-hidden sm:scroll-mt-20">
      <table className="w-full table-fixed text-sm">
        <caption className="px-3 pt-3 pb-2 text-left font-display text-lg font-semibold">
          {name} <span className="font-sans text-xs font-medium text-muted">{note}</span>
        </caption>
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th scope="col" className="w-9 py-1.5 pl-3 font-medium"><span className="sr-only">Finish</span><span aria-hidden>#</span></th>
            <th scope="col" className="py-1.5 pl-1 font-medium">Team</th>
            {simulated ? (
              <th scope="col" className={`${simulated.by === "resume" ? "w-14" : "w-12"} py-1.5 text-right font-medium ${inside}`}>{simulated.label}</th>
            ) : (
              <th scope="col" className="hidden w-28 py-1.5 font-medium sm:table-cell">{conferenceLabel}</th>
            )}
            <th scope="col" className={`w-14 py-1.5 text-right font-medium ${overall}`}>Record</th>
            <th scope="col" className={`w-16 py-1.5 text-right font-medium ${overall} ${resumePad}`}>Résumé</th>
            {simulated && <th scope="col" className={`w-16 py-1.5 pr-3 text-right font-medium ${inside}`}>Odds</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const zoneStart = r.move !== null && rows[i - 1]?.move !== r.move;
            const zone = r.move === "up" ? "bg-up/[0.08]" : r.move === "down" ? "bg-down/[0.08]" : "";
            return [
              zoneStart && (
                <tr key={`zone-${r.move}`} className={zone}>
                  {/* The conference column is hidden on phones, so a full-width colSpan would add an empty column there (two of the number columns when simulated). */}
                  <th scope="rowgroup" colSpan={4} className={`px-3 pt-2 pb-0.5 text-left text-xs font-semibold ${r.move === "up" ? "text-up" : "text-down"}`}>
                    {r.move === "up" ? `↑ Promotion to ${above}` : `↓ Relegation to ${below}`}
                  </th>
                  <td colSpan={simulated ? 2 : 1} className="hidden sm:table-cell" />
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
                {simulated ? (
                  <td className={`py-1 text-right tabular-nums ${inside}`}>{r.league?.join("-")}</td>
                ) : (
                  <td className="hidden truncate py-1 pr-2 text-xs text-muted sm:table-cell">{short(r.conference)}</td>
                )}
                <td className={`py-1 text-right tabular-nums ${overall}`}>{rec(r)}</td>
                <td className={`py-1 text-right text-muted tabular-nums ${overall} ${resumePad}`}>#{r.nationalRank}</td>
                {simulated && <td className={`py-1 pr-3 text-right tabular-nums ${inside}`}>{percent(simulated.odds(r.teamId))}</td>}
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

export function PlayoffSection({
  playoff,
  season,
  week,
  final,
  rule,
  tierOf,
  belowTop,
  teams,
  onOpen,
}: {
  playoff: Playoff;
  season: number;
  week: number;
  final: boolean;
  /** How teams get in, as a sentence. */
  rule: string;
  tierOf: (r: DivisionRow) => TierLabel;
  /** Heading for the key to the tags on teams from lower tiers. */
  belowTop: string;
  teams: Teams;
  onOpen: (id: number) => void;
}) {
  const { field, open, firstOut, bracket, strengthRank } = playoff;
  function bracketTeam(seed: number): BracketTeam | undefined {
    const r = field[seed - 1];
    if (!r) return undefined;
    const t = teamInfo(teams, r.teamId);
    const s = strengthRank.get(r.teamId);
    const tier = tierOf(r);
    return {
      id: r.teamId,
      name: t.name,
      cfbdId: t.cfbdId,
      color: t.color,
      title: `${t.name} (${rec(r)}): ${tier.name}, résumé #${r.nationalRank}${s ? `, strength #${s}` : ""}`,
      badge: r.division === 0 ? undefined : { label: tier.short, title: `Played in ${tier.the ? "the " : ""}${tier.name}`, tone: "accent" },
    };
  }
  const below = [...new Map(field.filter((r) => r.division > 0).sort((a, b) => a.division - b.division).map((r) => [tierOf(r).short, tierOf(r).name]))];
  return (
    <section aria-labelledby="playoff" className="mb-10">
      <h2 id="playoff" className="font-display text-2xl font-semibold">{season} playoff</h2>
      <p className="mb-4 max-w-3xl text-sm text-muted">
        {final ? "" : `If the season ended today, through week ${week}. `}{rule} The top {PLAYOFF.byes} résumés get byes.{" "}
        {strengthRank.size > 0 ? `Seeds ${PLAYOFF.byes + 1} to ${field.length} go by strength, the median of several outside computer ratings.` : "There aren't enough outside ratings yet to seed by strength, so every seed goes by résumé."}
      </p>
      <PlayoffBracket slots={drawnSlots(bracket)} team={bracketTeam} onOpen={onOpen} campusRounds={2} neutralFrom={4} />
      {below.length > 0 && (
        <p className="mt-2 text-xs text-muted">
          {belowTop}: {below.map(([tag, name]) => `${tag} = ${name}`).join(", ")}.
        </p>
      )}
      <Card className="mt-4 grid gap-6 p-4 sm:grid-cols-2">
        <SpotList title="The four open spots" rows={open} tierOf={tierOf} teams={teams} onOpen={onOpen} />
        <SpotList title="First four out" rows={firstOut} tierOf={tierOf} teams={teams} onOpen={onOpen} />
      </Card>
      {season < FIRST_SNAPSHOT_SEASON && strengthRank.size > 0 && (
        <p className="mt-3 text-xs text-muted">Strength for {season} mostly uses end-of-season ratings, which include that year&apos;s bowls and real playoff.</p>
      )}
    </section>
  );
}

function SpotList({ title, rows, tierOf, teams, onOpen }: { title: string; rows: DivisionRow[]; tierOf: (r: DivisionRow) => TierLabel; teams: Teams; onOpen: (id: number) => void }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1.5 text-sm font-semibold">{title}</h3>
      <ul className="space-y-1 text-sm">
        {rows.map((r) => (
          <li key={r.teamId} className="flex items-center justify-between gap-3">
            <TeamButton teams={teams} id={r.teamId} onOpen={onOpen} size={18} />
            <span className="shrink-0 text-xs text-muted tabular-nums">
              {tierOf(r).name} · {rec(r)} · #{r.nationalRank}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function outcome(r: HistoryRow): { text: string; className: string } {
  if (r.move === null) return { text: "Stayed", className: "text-muted" };
  const up = r.move === "up";
  const verb = r.final ? (up ? "Promoted" : "Relegated") : up ? "In promotion zone" : "In relegation zone";
  return { text: `${up ? "↑" : "↓"} ${verb}`, className: up ? "text-up" : "text-down" };
}

export function TeamDialog({
  id,
  teams,
  rows,
  tiers,
  tierLabel,
  sizes,
  onClose,
  children,
}: {
  id: number;
  teams: Teams;
  rows: HistoryRow[];
  /** The tiers this team can play in, top first. */
  tiers: readonly TierLabel[];
  /** Column heading: "League" or "Conference". */
  tierLabel: string;
  /** Teams per tier for every season played; its first and last seasons set the chart's axis. */
  sizes: Map<number, number[]>;
  onClose: () => void;
  /** Shown under the season list. */
  children?: React.ReactNode;
}) {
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
      aria-label={`${t.name} history`}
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
              {tiers[last.division].name} in {last.season} · {ups ? `promoted ${times(ups)}` : "never promoted"}, {downs ? `relegated ${times(downs)}` : "never relegated"}
            </p>
          </div>
        </div>
        <TeamHistoryChart name={t.name} rows={rows} from={Math.min(...sizes.keys())} to={Math.max(...sizes.keys())} tiers={tiers} sizes={sizes} />
        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="py-1.5 font-medium">Season</th>
              <th scope="col" className="py-1.5 font-medium">{tierLabel}</th>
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
                  <td className="py-1.5">{tiers[r.division].name}</td>
                  <td className="py-1.5">{r.finish}</td>
                  <td className="py-1.5">{rec(r)}</td>
                  <td className={`py-1.5 ${o.className}`}>{o.text}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted">2020 is frozen: no games counted and nobody moved.</p>
        {children}
      </Card>
    </dialog>
  );
}
