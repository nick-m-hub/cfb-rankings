"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { BUBBLE_SIZE, BYES, COMMITTEE_GAP, FCS_DEFAULTS, FIELD_SIZE, METRIC_LABELS, METRIC_STANDS_FOR, METRICS, SEEDS, TABLE_PREVIEW, type FcsConfig, type Metric } from "@/lib/playoff-models/fcs/config";
import type { FcsPageData } from "@/lib/playoff-models/fcs/data";
import type { FcsRow } from "@/lib/playoff-models/fcs/engine";
import type { LatLon, PairedGame } from "@/lib/playoff-models/fcs/pairing";
import { runFcsPlayoff, type BidType } from "@/lib/playoff-models/fcs/run";
import { modelHref } from "@/lib/playoff-models/registry";
import { drawnSlots } from "@/lib/playoff-models/shared/bracket";
import type { ChampionBy } from "@/lib/playoff-models/shared/select";
import { PlayoffBracket, type BracketTeam } from "./PlayoffBracket";
import { TeamLogo } from "./TeamLogo";
import { Button, Card, Select } from "./ui";

const BASE = modelHref("fcs");

const CONF_SHORT: Record<string, string> = {
  "American Athletic": "American",
  "Conference USA": "C-USA",
  "Mid-American": "MAC",
};
const short = (c: string | null | undefined) => (c == null ? "Independent" : CONF_SHORT[c] ?? c);
const BY_LABEL: Record<ChampionBy, string> = { "title game": "won title game", record: "best conf. record", leader: "leads conference", override: "override" };
const mi = (m: number | null) => (m === null ? "?" : `${Math.round(m).toLocaleString("en-US")} mi`);
const avg = (v: number | null) => (v === null ? "—" : v.toFixed(v % 1 === 0 ? 0 : 2).replace(/0$/, ""));

type Teams = FcsPageData["teams"];
const teamInfo = (teams: Teams, id: number) => teams[id] ?? { name: `Team ${id}`, cfbdId: null, color: null };

function Chip({ className = "", children, title }: { className?: string; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap ${className}`}>
      {children}
    </span>
  );
}
const CHAMP_CHIP = "border-up/40 bg-up/10 text-up";
const SHORT_CHIP = "border-accent/40 bg-accent/10 text-ink";

function TeamName({ teams, id, size = 20 }: { teams: Teams; id: number; size?: number }) {
  const t = teamInfo(teams, id);
  return (
    <span className="flex min-w-0 items-center gap-2">
      <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={size} />
      <span className="truncate font-medium">{t.name}</span>
    </span>
  );
}

const record = (r: FcsRow) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}`;

type SortKey = "rank" | "team" | "conf" | "record" | "fbsWins" | Metric | "sos" | "composite" | "committee" | "status";

export function FcsPlayoff({ data }: { data: FcsPageData }) {
  const router = useRouter();
  const [config, setConfig] = useState<FcsConfig>(FCS_DEFAULTS);
  const [showAll, setShowAll] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "rank", asc: true });
  const deferred = useDeferredValue(config);
  const stale = deferred !== config;

  const inputs = useMemo(() => {
    const num = <T,>(o: Record<number, T>) => new Map(Object.entries(o).map(([id, v]) => [Number(id), v]));
    return {
      resume: num(data.resume),
      bestNoPriorRank: num(data.bestNoPriorRank),
      locations: num(data.locations) as Map<number, LatLon>,
      cfbdIds: new Map(Object.entries(data.teams).map(([id, t]) => [Number(id), t.cfbdId])),
    };
  }, [data]);
  const out = useMemo(
    () =>
      runFcsPlayoff({
        games: data.games,
        fbs: data.fbs,
        week: data.week,
        lastRegularWeek: data.lastRegularWeek,
        ...inputs,
        config: deferred,
        overrides: data.overrides,
      }),
    [data, inputs, deferred],
  );
  const { panel, selection, pairing, seededPairing, bracket, roundTwoFlags, seasonComplete } = out;
  const { teams, ranks } = data;
  const row = useMemo(() => new Map(panel.rows.map((r) => [r.teamId, r])), [panel]);
  const name = (id: number) => teamInfo(teams, id).name;
  const bySeed = (seed: number) => selection.field[seed - 1];

  const status = (id: number) => {
    const seed = selection.seed.get(id);
    if (seed === undefined) return "out";
    if (seed <= BYES) return "bye";
    if (seed <= SEEDS) return "host R1";
    return "road R1";
  };
  const bidChip = (bid: BidType | undefined) =>
    bid === "champion" ? <Chip className={CHAMP_CHIP}>Champ</Chip> : bid === "at-large (one win short)" ? <Chip className={SHORT_CHIP} title={`At-large with ${config.minFbsWins - 1} FBS wins: the ${config.minFbsWins}-win pool ran short`}>Short</Chip> : null;

  const bracketTeam = (seed: number): BracketTeam | undefined => {
    const id = bySeed(seed);
    if (id === undefined) return undefined;
    const r = row.get(id);
    const bid = selection.bid.get(id);
    return {
      id,
      ...teamInfo(teams, id),
      title: r ? `${record(r)} (${r.fbsWins} FBS wins) · ${short(selection.conference.get(id))} · committee #${r.rank}` : undefined,
      badge:
        bid === "champion"
          ? { label: "Champ", title: "Conference champion", tone: "up" }
          : seed > SEEDS
            ? { label: "U", title: "Unseeded: placed by geography", tone: "muted" }
            : undefined,
    };
  };

  const set = <K extends keyof FcsConfig>(k: K, v: FcsConfig[K]) => setConfig((c) => ({ ...c, [k]: v }));
  const custom = JSON.stringify(config) !== JSON.stringify(FCS_DEFAULTS);
  const lastWeek = data.weeks[data.weeks.length - 1];

  const sortVal = (r: FcsRow, key: SortKey): number | string | null => {
    switch (key) {
      case "rank":
        return r.rank;
      case "team":
        return name(r.teamId);
      case "conf":
        return short(selection.conference.get(r.teamId));
      case "record":
        return r.wins + r.losses ? -(r.wins / (r.wins + r.losses)) : null;
      case "fbsWins":
        return -r.fbsWins;
      case "sos":
        return data.sosRank[r.teamId] ?? null;
      case "composite":
        return ranks[r.teamId]?.composite ?? null;
      case "committee":
        return ranks[r.teamId]?.committee ?? null;
      case "status":
        return ["bye", "host R1", "road R1", "out"].indexOf(status(r.teamId));
      default:
        return r.ranks[key] ?? null;
    }
  };
  const order = (r: FcsRow) => r.rank ?? 9999;
  const sorted = [...panel.rows].sort((a, b) => {
    const va = sortVal(a, sort.key);
    const vb = sortVal(b, sort.key);
    if (va === null || vb === null) return va === vb ? order(a) - order(b) : va === null ? 1 : -1;
    const d = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
    return (sort.asc ? d : -d) || order(a) - order(b);
  });
  const shown = showAll ? sorted : sorted.slice(0, TABLE_PREVIEW);
  const th = (k: SortKey, children: React.ReactNode, { left = false, title }: { left?: boolean; title?: string } = {}) => (
    <th key={k} className={`px-2 py-2 font-medium ${left ? "text-left" : ""}`} title={title} aria-sort={sort.key === k ? (sort.asc ? "ascending" : "descending") : undefined}>
      <button type="button" className="hover:text-ink" onClick={() => setSort((s) => ({ key: k, asc: s.key === k ? !s.asc : true }))}>
        {children}
        {sort.key === k && <span aria-hidden>{sort.asc ? " ▲" : " ▼"}</span>}
      </button>
    </th>
  );

  const bids = new Map<string, number>();
  for (const id of selection.field) {
    const c = short(selection.conference.get(id));
    bids.set(c, (bids.get(c) ?? 0) + 1);
  }
  const atLargeCount = selection.field.filter((id) => selection.bid.get(id) !== "champion").length;

  const slider = (key: "minFbsWins" | "flightMiles" | "resultsWeight", label: string, min: number, max: number, step: number, fmt: (v: number) => string) => (
    <label className="block">
      <span className="flex justify-between gap-2">
        <span>
          {label}: {fmt(config[key])}
        </span>
        {config[key] !== FCS_DEFAULTS[key] && <span className="text-muted">default {fmt(FCS_DEFAULTS[key])}</span>}
      </span>
      <input type="range" min={min} max={max} step={step} value={config[key]} onChange={(e) => set(key, Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" aria-label={label} />
    </label>
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Select label="Season" value={data.season} onChange={(e) => router.push(`${BASE}/${e.target.value}`)}>
          {data.seasons.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <Select label="As of week" value={data.week} onChange={(e) => router.push(`${BASE}/${data.season}/${e.target.value}`)}>
          {data.weeks.map((w) => (
            <option key={w} value={w}>
              {w}
              {w === data.lastRegularWeek ? " (final)" : w === lastWeek ? " (latest)" : ""}
            </option>
          ))}
        </Select>
      </div>

      <Card className="mb-6 grid gap-x-8 gap-y-4 p-4 sm:grid-cols-2">
        <div className="grid content-start gap-3 text-sm">
          {slider("minFbsWins", "FBS wins needed (at-large)", 5, 9, 1, String)}
          {slider("resultsWeight", "Results vs predictive metrics", 0, 1, 0.25, (v) => `${Math.round(v * 100)} / ${Math.round((1 - v) * 100)}`)}
        </div>
        <div className="grid content-start gap-3 text-sm">
          {slider("flightMiles", "Flight beyond", 200, 800, 50, (v) => `${v} miles`)}
          <Button className="self-start" disabled={!custom} onClick={() => setConfig(FCS_DEFAULTS)}>
            Reset to defaults
          </Button>
        </div>
      </Card>

      {!seasonComplete && (
        <p className="mb-4 text-sm text-muted">
          Mid-season snapshot: the FBS-win minimum is prorated to games played (on pace for {config.minFbsWins} FBS wins in 12 games). The full minimum applies from the last regular
          week.
        </p>
      )}

      <section className={`transition-opacity ${stale ? "opacity-60" : ""}`}>
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
          <h2 className="font-display text-2xl font-semibold">The bracket</h2>
          <p className="text-sm text-muted">
            {FIELD_SIZE} teams, {SEEDS} seeded by the committee order; seeds 1–{BYES} get byes, {BYES + 1}–{SEEDS} host round 1 against the unseeded teams (U, numbered {SEEDS + 1}–{FIELD_SIZE} in committee order), paired by geography.
            Round 2 is fixed by seed. On campus through the second round, neutral sites from the quarterfinals on.
          </p>
        </div>
        {!bracket ? (
          <Card className="p-4 text-sm text-muted">
            Only {selection.field.length} teams qualify with these settings, so there&apos;s no {FIELD_SIZE}-team bracket. Lower the FBS-win minimum to fill it.
          </Card>
        ) : (
          <PlayoffBracket slots={drawnSlots(bracket)} team={bracketTeam} campusRounds={2} neutralFrom={4} />
        )}
      </section>

      {pairing && seededPairing && (
        <section className="mt-8">
          <h2 className="font-display text-2xl font-semibold">Round 1 travel</h2>
          <p className="mb-3 text-sm text-muted">
            Pairings keep as many games as possible within {config.flightMiles} miles (a bus trip), then cut total miles. Conference mates can meet only if they didn&apos;t play
            this season; a non-conference rematch is avoided when that adds no flight. This field:{" "}
            <strong className="text-ink">
              {pairing.flights} flight{pairing.flights === 1 ? "" : "s"}, {mi(pairing.totalMiles)}
            </strong>{" "}
            in total; paired straight by seed (9 v 24 … 16 v 17) it would be {seededPairing.flights} flight{seededPairing.flights === 1 ? "" : "s"}, {mi(seededPairing.totalMiles)}.
          </p>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line text-sm">
              {pairing.games.map((g) => (
                <TravelRow key={g.host} g={g} teams={teams} bySeed={bySeed} />
              ))}
            </ul>
          </Card>
          {roundTwoFlags.length > 0 && (
            <p className="mt-2 text-sm text-muted">
              <strong className="text-ink">Possible round-2 conference games</strong> (allowed, as in the FCS):{" "}
              {roundTwoFlags.map((f) => `${f.seed} ${name(bySeed(f.seed))} v ${f.opponent} ${name(bySeed(f.opponent))}`).join("; ")}.
            </p>
          )}
        </section>
      )}

      <section className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-2xl font-semibold">The bubble</h2>
          <p className="mb-3 text-sm text-muted">
            The last {BUBBLE_SIZE} at-large teams in and the first {BUBBLE_SIZE} eligible teams out, by committee order (average panel rank, lower is better).
          </p>
          <Card className="p-4 text-sm">
            <BubbleList title="Last in" ids={selection.lastIn} row={row} teams={teams} bid={selection.bid} chip={bidChip} />
            <BubbleList title="First out" ids={selection.firstOut} row={row} teams={teams} bid={selection.bid} chip={bidChip} />
            {selection.keptOut.length > 0 && (
              <p className="mt-3 border-t border-line pt-3 text-muted">
                <strong className="text-ink">Kept out by the {config.minFbsWins}-FBS-win rule</strong> despite ranking above the last at-large team:{" "}
                {selection.keptOut.map((id) => `${name(id)} (#${row.get(id)?.rank}, ${row.get(id)?.fbsWins} FBS wins${row.get(id)?.fcsWins ? ` + ${row.get(id)?.fcsWins} FCS` : ""})`).join(", ")}.
              </p>
            )}
          </Card>
        </div>
        <div>
          <h2 className="font-display text-2xl font-semibold">Bids and champions</h2>
          <p className="mb-3 text-sm text-muted">
            Every conference champion is in ({selection.champions.length} bids), leaving {atLargeCount} at-large spots. A bid guarantees entry, not a seed. Champion = title game
            winner, else best conference record. Independents are at-large only.
          </p>
          <Card className="p-4 text-sm">
            <p className="mb-2 tabular-nums">
              {[...bids]
                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                .map(([c, n]) => `${c} ${n}`)
                .join(" · ")}
            </p>
            <ul className="divide-y divide-line">
              {[...selection.champions]
                .sort((a, b) => (row.get(a.teamId)?.rank ?? 999) - (row.get(b.teamId)?.rank ?? 999))
                .map((c) => (
                  <li key={c.conference} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                    <span className="w-24 shrink-0 font-semibold">{short(c.conference)}</span>
                    <span className="flex flex-1">
                      <TeamName teams={teams} id={c.teamId} size={18} />
                    </span>
                    <span className="text-xs text-muted">{BY_LABEL[c.by]}</span>
                    <span className="text-xs text-muted tabular-nums">#{row.get(c.teamId)?.rank ?? "—"}</span>
                    <span className="w-14 text-right text-xs font-semibold text-up tabular-nums">{selection.seed.has(c.teamId) ? `${selection.seed.get(c.teamId)! <= SEEDS ? "Seed" : "Unseeded"} ${selection.seed.get(c.teamId)! <= SEEDS ? selection.seed.get(c.teamId) : ""}` : ""}</span>
                  </li>
                ))}
            </ul>
          </Card>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-display text-2xl font-semibold">Committee order</h2>
        <p className="mb-3 text-sm text-muted">
          Each team&apos;s rank in the four metrics and their weighted average (results metrics {Math.round(config.resultsWeight * 100)}%, predictive {Math.round((1 - config.resultsWeight) * 100)}%). Tap a header to sort.{" "}
          <span className="rounded bg-up/10 px-1 text-ink">Highlighted</span> rows are in the field. Schedule rank: 1 = hardest.
          {data.hasCommittee && <> CFP committee ranks {COMMITTEE_GAP}+ spots away are marked.</>}
        </p>
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className={`w-full text-sm tabular-nums transition-opacity ${stale ? "opacity-60" : ""}`}>
              <thead className="text-xs text-muted">
                <tr className="border-b border-line text-right">
                  {th("rank", "#")}
                  <th className="sticky left-0 z-10 bg-surface px-2 py-2 text-left font-medium">
                    <button type="button" className="hover:text-ink" onClick={() => setSort((s) => ({ key: "team", asc: s.key === "team" ? !s.asc : true }))}>
                      Team{sort.key === "team" && <span aria-hidden>{sort.asc ? " ▲" : " ▼"}</span>}
                    </button>
                  </th>
                  {th("conf", "Conf", { left: true })}
                  {th("record", "Record")}
                  {th("fbsWins", "FBS W", { title: "Wins over FBS teams (FCS wins don't count)" })}
                  <th className="px-2 py-2 font-medium" title="Weighted average of the four metric ranks">
                    Avg
                  </th>
                  {METRICS.map((m) => th(m, METRIC_LABELS[m], { title: `Stands in for ${METRIC_STANDS_FOR[m]}` }))}
                  {th("sos", "Sched", { title: "Schedule strength rank (1 = hardest)" })}
                  {th("composite", "Ours", { title: `Our ranking at blend ${data.compositeBlend}` })}
                  {data.hasCommittee && th("committee", "CFP")}
                  {th("status", "Status", { left: true })}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => {
                  const seed = selection.seed.get(r.teamId);
                  const st = status(r.teamId);
                  const committee = ranks[r.teamId]?.committee ?? null;
                  const gap = committee !== null && r.rank !== null && Math.abs(committee - r.rank) >= COMMITTEE_GAP;
                  const elig = selection.eligibility.get(r.teamId);
                  return (
                    <tr key={r.teamId} className={`text-right ${seed !== undefined ? "bg-up/[0.06]" : ""}`}>
                      <td className="px-2 py-1.5 text-muted">{r.rank ?? "—"}</td>
                      <td className={`sticky left-0 z-10 max-w-44 px-2 py-1.5 text-left ${seed !== undefined ? "bg-[color-mix(in_srgb,var(--up)_6%,var(--surface))]" : "bg-surface"}`}>
                        <TeamName teams={teams} id={r.teamId} size={18} />
                      </td>
                      <td className="px-2 py-1.5 text-left whitespace-nowrap text-muted">{short(selection.conference.get(r.teamId))}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{record(r)}</td>
                      <td className={`px-2 py-1.5 ${elig === "eligible" ? "" : "text-down"}`} title={elig === "eligible" ? undefined : elig === "fallback" ? "One win short of the minimum" : "Below the minimum"}>
                        {r.fbsWins}
                      </td>
                      <td className="px-2 py-1.5 font-semibold">{avg(r.score)}</td>
                      {METRICS.map((m) => (
                        <td key={m} className="px-2 py-1.5 text-muted">
                          {r.ranks[m] ?? "—"}
                        </td>
                      ))}
                      <td className="px-2 py-1.5 text-muted">{data.sosRank[r.teamId] ?? "—"}</td>
                      <td className="px-2 py-1.5 text-muted">{ranks[r.teamId]?.composite ?? "—"}</td>
                      {data.hasCommittee && <td className={`px-2 py-1.5 ${gap ? "font-semibold text-down" : "text-muted"}`}>{committee ?? "—"}</td>}
                      <td className="px-2 py-1.5 text-left whitespace-nowrap">
                        <span className={`text-xs font-semibold ${st === "out" ? "text-muted" : "text-up"}`}>
                          {st === "out" ? "Out" : st === "bye" ? `${seed} · Bye` : st === "host R1" ? `${seed} · Host R1` : "Unseeded"}
                        </span>{" "}
                        {bidChip(selection.bid.get(r.teamId))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        {sorted.length > TABLE_PREVIEW && (
          <Button className="mt-3" onClick={() => setShowAll((s) => !s)}>
            {showAll ? `Show top ${TABLE_PREVIEW}` : `Show all ${sorted.length} teams`}
          </Button>
        )}
      </section>

      <section className="mt-8 max-w-2xl text-sm text-muted">
        <h2 className="mb-2 font-display text-2xl font-semibold text-ink">How the FCS Selection Playoff works</h2>
        <p className="mb-2">
          The FCS picks its 24-team playoff with a committee. This page copies what the committee works from and the rules it follows, applied to FBS. Only regular-season games
          count (conference title games included), and only games played by the selected week.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink">Every conference champion gets in.</strong> The FCS gives all of its participating conferences an automatic bid; here that&apos;s every FBS
            conference with at least 8 members. The rest of the field is at-large.
          </li>
          <li>
            <strong className="text-ink">At-large teams need {FCS_DEFAULTS.minFbsWins} FBS wins.</strong> The FCS judges teams on wins over Division I opponents; the FBS version
            counts only wins over FBS teams, so a win over an FCS team doesn&apos;t help. If too few teams qualify, teams one win short fill the leftover spots.
          </li>
          <li>
            <strong className="text-ink">Four metrics, two kinds.</strong> The FCS committee&apos;s computer tools are two results metrics (KPI and an ESPN résumé metric) and two
            predictive ones (Massey and ESPN&apos;s FPI), all from this season&apos;s games only. Ours are the{" "}
            <Link href="/methodology" className="underline">
              Resume Model
            </Link>
            , a strength of record (how likely the 24th-best team would be to win as many games against this schedule), Open SRS (a least-squares margin rating, Massey&apos;s
            method) and our Best-Team Model with its preseason prior switched off. A team&apos;s committee order is its average rank across them. Record and schedule strength, the
            committee&apos;s primary criteria, are what all four measure. The FCS committee also uses regional advisory rankings and watches film; there&apos;s no stand-in for
            those.
          </li>
          <li>
            <strong className="text-ink">16 seeds, byes for the top 8.</strong> Seeds come from the committee order, champions included on merit. Seeds 1–8 get byes and seeds
            9–16 host round 1.
          </li>
          <li>
            <strong className="text-ink">Round 1 by geography.</strong> Like the FCS, the eight unseeded teams go to the nearest hosts: as few trips over {FCS_DEFAULTS.flightMiles}{" "}
            miles (the NCAA&apos;s line for bus travel) as possible, then the fewest miles. Teams from one conference can&apos;t meet unless they didn&apos;t play each other this
            season. Round 2 is fixed by seed (1 v the 16-seed&apos;s game, 8 v the 9-seed&apos;s), with no reseeding. This is a what-if, separate from{" "}
            <Link href="/rankings" className="underline">
              our rankings
            </Link>
            .
          </li>
        </ul>
      </section>
    </>
  );
}

function TravelRow({ g, teams, bySeed }: { g: PairedGame; teams: Teams; bySeed: (seed: number) => number }) {
  const notes = [
    g.sameConference && !g.conferenceClash && "same conference, didn't meet",
    g.conferenceClash && "conference rematch: no legal pairing avoided it",
    g.rematch && "rematch",
  ].filter(Boolean);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
      <span className="w-6 shrink-0 text-right text-xs font-semibold text-muted tabular-nums">{g.host}</span>
      <span className="flex min-w-0 flex-1 basis-40">
        <TeamName teams={teams} id={bySeed(g.host)} size={18} />
      </span>
      <span className="text-xs text-muted">hosts</span>
      <span className="flex min-w-0 flex-1 basis-40 items-center gap-1">
        <span className="w-6 shrink-0 text-right text-xs font-semibold text-muted tabular-nums">{g.visitor}</span>
        <TeamName teams={teams} id={bySeed(g.visitor)} size={18} />
      </span>
      <span className={`w-28 text-right text-xs tabular-nums ${g.flight ? "text-down" : "text-up"}`}>
        {mi(g.miles)} · {g.flight ? "flight" : "bus"}
      </span>
      {notes.length > 0 && <span className="w-full pl-9 text-xs text-muted">{notes.join(" · ")}</span>}
    </li>
  );
}

function BubbleList({
  title,
  ids,
  row,
  teams,
  bid,
  chip,
}: {
  title: string;
  ids: number[];
  row: Map<number, FcsRow>;
  teams: Teams;
  bid: Map<number, BidType>;
  chip: (b: BidType | undefined) => React.ReactNode;
}) {
  return (
    <div className="mb-3">
      <p className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">{title}</p>
      {ids.length === 0 ? (
        <p className="text-muted">None.</p>
      ) : (
        <ul className="divide-y divide-line">
          {ids.map((id) => {
            const r = row.get(id)!;
            return (
              <li key={id} className="flex items-center gap-2 py-1.5">
                <span className="w-7 shrink-0 text-right text-xs text-muted tabular-nums">#{r.rank}</span>
                <span className="flex min-w-0 flex-1">
                  <TeamName teams={teams} id={id} size={18} />
                </span>
                {chip(bid.get(id))}
                <span className="text-xs text-muted tabular-nums">
                  {record(r)}, {r.fbsWins} FBS W
                </span>
                <span className="w-12 text-right text-xs font-semibold tabular-nums">{avg(r.score)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
