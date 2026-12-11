"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { lineOf } from "@/lib/playoff-models/basketball/bracketing";
import {
  BASKETBALL_DEFAULTS,
  BUBBLE_SIZE,
  COMMITTEE_GAP,
  FIELD_MODES,
  LINES,
  METRIC_LABELS,
  METRIC_STANDS_FOR,
  METRICS,
  QUADRANT_POINTS,
  REGIONS,
  SEPARATE_LINES,
  TABLE_PREVIEW,
  type BasketballConfig,
  type FieldMode,
  type Metric,
} from "@/lib/playoff-models/basketball/config";
import type { BasketballPageData } from "@/lib/playoff-models/basketball/data";
import type { QuadRecord, SheetRow } from "@/lib/playoff-models/basketball/engine";
import { runBasketballPlayoff } from "@/lib/playoff-models/basketball/run";
import { modelHref } from "@/lib/playoff-models/registry";
import type { ChampionBy } from "@/lib/playoff-models/shared/select";
import { PlayoffBracket, type BracketSlot, type BracketTeam } from "./PlayoffBracket";
import { TeamLogo } from "./TeamLogo";
import { Button, Card, Select } from "./ui";

const BASE = modelHref("ncaa-basketball");

const CONF_SHORT: Record<string, string> = {
  "American Athletic": "American",
  "Conference USA": "C-USA",
  "Mid-American": "MAC",
};
const short = (c: string | null | undefined) => (c == null ? "Independent" : (CONF_SHORT[c] ?? c));
const BY_LABEL: Record<ChampionBy, string> = { "title game": "won title game", record: "best conf. record", leader: "leads conference", override: "override" };
const fmt = (v: number | null) => (v === null ? "—" : v.toFixed(1));
const wl = (q: QuadRecord) => `${q.w}-${q.l}`;
const record = (r: SheetRow) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}`;

/** One region drawn as its own bracket: lines 1 and 2 wait for the 4 v 5 and 3 v 6 winners. */
const REGION_SLOTS: BracketSlot[] = [{ seed: 1 }, { host: 4, visitor: 5 }, { seed: 2 }, { host: 3, visitor: 6 }];
const REGION_COLUMNS = ["First round", "Second round", "Regional final"];

type Teams = BasketballPageData["teams"];
const teamInfo = (teams: Teams, id: number) => teams[id] ?? { name: `Team ${id}`, cfbdId: null, color: null };

function Chip({ className = "", children, title }: { className?: string; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap ${className}`}>
      {children}
    </span>
  );
}
const CHAMP_CHIP = "border-up/40 bg-up/10 text-up";
const FF_CHIP = "border-accent/40 bg-accent/10 text-ink";

function TeamName({ teams, id, size = 20 }: { teams: Teams; id: number; size?: number }) {
  const t = teamInfo(teams, id);
  return (
    <span className="flex min-w-0 items-center gap-2">
      <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={size} />
      <span className="truncate font-medium">{t.name}</span>
    </span>
  );
}

type SortKey = "rank" | "team" | "conf" | "record" | "net" | Metric | "q1" | "bad" | "sos" | "composite" | "committee" | "status";
type Weight = "netWeight" | "resultsWeight" | "predictiveWeight" | "quadrantWeight";

export function BasketballPlayoff({ data }: { data: BasketballPageData }) {
  const router = useRouter();
  const [config, setConfig] = useState<BasketballConfig>(BASKETBALL_DEFAULTS);
  const [showAll, setShowAll] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "rank", asc: true });
  const deferred = useDeferredValue(config);
  const stale = deferred !== config;

  const inputs = useMemo(() => {
    const num = (o: Record<number, number>) => new Map(Object.entries(o).map(([id, v]) => [Number(id), v]));
    return {
      resume: num(data.resume),
      bestRank: num(data.bestRank),
      cfbdIds: new Map(Object.entries(data.teams).map(([id, t]) => [Number(id), t.cfbdId])),
    };
  }, [data]);
  const out = useMemo(
    () => runBasketballPlayoff({ games: data.games, fbs: data.fbs, week: data.week, lastRegularWeek: data.lastRegularWeek, ...inputs, config: deferred, overrides: data.overrides }),
    [data, inputs, deferred],
  );
  const { sheet, selection, bracket } = out;
  const { teams, ranks } = data;
  const row = useMemo(() => new Map(sheet.rows.map((r) => [r.teamId, r])), [sheet]);
  const name = (id: number) => teamInfo(teams, id).name;
  const entry = new Map(selection.entries.map((e) => [e.seed, e]));
  const ffOf = new Map(selection.firstFour.flatMap((g) => g.teams.map((t) => [t, g] as const)));

  // Where each team sits: region and seed line (a First Four team shows the line it plays into).
  const placement = new Map<number, { region: number; line: number }>();
  if (bracket)
    bracket.regions.forEach((r, ri) =>
      r.forEach((s, li) => {
        for (const t of entry.get(s)!.teams) placement.set(t, { region: ri, line: li + 1 });
      }),
    );
  const status = (id: number) => {
    const p = placement.get(id);
    if (!p) return selection.bid.has(id) ? "In" : "Out";
    return `${p.line} ${REGIONS[p.region]}${ffOf.has(id) ? " (FF)" : ""}`;
  };

  const bracketTeam = (region: number) => (line: number): BracketTeam | undefined => {
    if (!bracket) return undefined;
    const e = entry.get(bracket.regions[region][line - 1]);
    if (!e) return undefined;
    if (e.teams.length === 2) {
      const [a, b] = e.teams;
      return {
        id: a,
        name: `${name(a)} / ${name(b)}`,
        cfbdId: null,
        color: null,
        title: `First Four winner: ${name(a)} or ${name(b)}`,
        badge: { label: "FF", title: "First Four game winner", tone: "accent" },
      };
    }
    const id = e.teams[0];
    const r = row.get(id);
    return {
      id,
      ...teamInfo(teams, id),
      title: r ? `${record(r)} · ${short(selection.conference.get(id))} · seed list #${e.seed} · NET ${r.netRank}` : undefined,
      badge: selection.bid.get(id) === "champion" ? { label: "Champ", title: "Conference champion (automatic bid)", tone: "up" } : undefined,
    };
  };

  const set = <K extends keyof BasketballConfig>(k: K, v: BasketballConfig[K]) => setConfig((c) => ({ ...c, [k]: v }));
  const custom = JSON.stringify({ ...config, fieldMode: null }) !== JSON.stringify({ ...BASKETBALL_DEFAULTS, fieldMode: null });
  const lastWeek = data.weeks[data.weeks.length - 1];
  const weightTotal = config.netWeight + config.resultsWeight + config.predictiveWeight + config.quadrantWeight;
  const pct = (w: number) => (weightTotal > 0 ? `${Math.round((100 * w) / weightTotal)}%` : "—");

  const badLosses = (r: SheetRow) => r.quadrants[2].l + r.quadrants[3].l;
  const sortVal = (r: SheetRow, key: SortKey): number | string | null => {
    switch (key) {
      case "rank":
        return r.rank;
      case "team":
        return name(r.teamId);
      case "conf":
        return short(selection.conference.get(r.teamId));
      case "record":
        return r.wins + r.losses ? -(r.wins / (r.wins + r.losses)) : null;
      case "net":
        return r.netRank;
      case "q1":
        return -r.quadrants[0].w;
      case "bad":
        return badLosses(r);
      case "sos":
        return data.sosRank[r.teamId] ?? null;
      case "composite":
        return ranks[r.teamId]?.composite ?? null;
      case "committee":
        return ranks[r.teamId]?.committee ?? null;
      case "status": {
        const p = placement.get(r.teamId);
        return p ? p.line * 10 + p.region : selection.bid.has(r.teamId) ? 99 : null;
      }
      default:
        return r.ranks[key] ?? null;
    }
  };
  const order = (r: SheetRow) => r.rank ?? 9999;
  const sorted = [...sheet.rows].sort((a, b) => {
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
  const firstFour = config.fieldMode === "first-four";

  const slider = (key: Weight | "netResultsShare", label: string, min: number, max: number, step: number, show: (v: number) => string) => (
    <label className="block">
      <span className="flex justify-between gap-2">
        <span>
          {label}: {show(config[key])}
        </span>
        {config[key] !== BASKETBALL_DEFAULTS[key] && <span className="text-muted">default {show(BASKETBALL_DEFAULTS[key])}</span>}
      </span>
      <input type="range" min={min} max={max} step={step} value={config[key]} onChange={(e) => set(key, Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" aria-label={label} />
    </label>
  );
  const weightLabel = (k: Weight) => (v: number) => `${v} (${pct(config[k])})`;

  const entryLabel = (s: number) => entry.get(s)!.teams.map(name).join(" / ");
  const movedNotes = bracket
    ? [
        ...bracket.lineMoved.map((s) => {
          const r = bracket.regionOf.get(s)!;
          const line = bracket.regions[r].indexOf(s) + 1;
          return `${entryLabel(s)} moved from line ${lineOf(s)} to line ${line}`;
        }),
      ]
    : [];
  const regionMoves = bracket ? bracket.moved.filter((s) => !bracket.lineMoved.includes(s)).length : 0;
  const hardConflicts = bracket ? bracket.conflicts.filter((c) => c.kind !== "rematch") : [];
  const rematches = bracket ? bracket.conflicts.filter((c) => c.kind === "rematch") : [];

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
        <Select label="Field" value={config.fieldMode} onChange={(e) => set("fieldMode", e.target.value as FieldMode)}>
          {FIELD_MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </Select>
      </div>

      <Card className="mb-6 grid gap-x-8 gap-y-4 p-4 sm:grid-cols-2">
        <div className="grid content-start gap-3 text-sm">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Committee weights</p>
          {slider("netWeight", "NET rank", 0, 3, 0.5, weightLabel("netWeight"))}
          {slider("resultsWeight", "Results metrics", 0, 3, 0.5, weightLabel("resultsWeight"))}
          {slider("predictiveWeight", "Predictive metrics", 0, 3, 0.5, weightLabel("predictiveWeight"))}
          {slider("quadrantWeight", "Quadrant record", 0, 3, 0.5, weightLabel("quadrantWeight"))}
        </div>
        <div className="grid content-start gap-3 text-sm">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">NET</p>
          {slider("netResultsShare", "Results vs efficiency", 0, 1, 0.25, (v) => `${Math.round(v * 100)} / ${Math.round((1 - v) * 100)}`)}
          <Button className="self-start" disabled={!custom} onClick={() => setConfig((c) => ({ ...BASKETBALL_DEFAULTS, fieldMode: c.fieldMode }))}>
            Reset to defaults
          </Button>
        </div>
      </Card>

      <section className={`transition-opacity ${stale ? "opacity-60" : ""}`}>
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
          <h2 className="font-display text-2xl font-semibold">The bracket</h2>
          <p className="text-sm text-muted">
            {firstFour ? "28 teams: 24 in the bracket and 4 First Four games for the last 2 spots on each of two lines." : "24 teams, no First Four."} Four regions seeded 1–{LINES}{" "}
            on the S-curve; 1 and 2 seeds get byes. All games at neutral sites.
          </p>
        </div>
        {!bracket ? (
          <Card className="p-4 text-sm text-muted">Only {selection.field.length} teams are rated by this week, so there&apos;s no full bracket yet.</Card>
        ) : (
          <>
            {selection.firstFour.length > 0 && (
              <Card className="mb-4 p-4 text-sm">
                <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">First Four</p>
                <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                  {selection.firstFour.map((g) => {
                    const r = bracket.regionOf.get(g.seed)!;
                    const line = bracket.regions[r].indexOf(g.seed) + 1;
                    return (
                      <li key={g.teams.join(":")} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="flex min-w-0 items-center gap-1">
                          <TeamName teams={teams} id={g.teams[0]} size={18} />
                        </span>
                        <span className="text-xs text-muted">v</span>
                        <span className="flex min-w-0 items-center gap-1">
                          <TeamName teams={teams} id={g.teams[1]} size={18} />
                        </span>
                        <span className="w-full text-xs text-muted">
                          {g.kind === "at-large" ? "Last four at-large" : "Lowest four champions"} · winner is the {REGIONS[r]} {line} seed
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}
            <div className="grid gap-6">
              {bracket.semis.flat().map((r) => (
                <div key={r}>
                  <h3 className="mb-1 font-display text-lg font-semibold">{REGIONS[r]}</h3>
                  <PlayoffBracket slots={REGION_SLOTS} team={bracketTeam(r)} columnLabels={REGION_COLUMNS} />
                </div>
              ))}
            </div>
            <Card className="mt-4 p-4 text-sm">
              <p className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">Final Four</p>
              <p>
                {bracket.semis.map(([a, b]) => `${REGIONS[a]} champion v ${REGIONS[b]} champion`).join(" · ")}. The overall 1 seed&apos;s region meets the 4th-best 1 seed&apos;s.
              </p>
            </Card>
            <p className="mt-3 text-sm text-muted">
              <strong className="text-ink">Bracketing.</strong> {regionMoves === 0 && movedNotes.length === 0 ? "Every team is in its S-curve spot." : `${regionMoves} team${regionMoves === 1 ? "" : "s"} moved to another region on the same line`}
              {movedNotes.length > 0 && <>; {movedNotes.join("; ")}</>}
              {regionMoves > 0 || movedNotes.length > 0 ? ", to keep conference mates apart." : ""}
              {hardConflicts.length > 0 && (
                <span className="text-down">
                  {" "}
                  Couldn&apos;t avoid: {hardConflicts.map((c) => `${entryLabel(c.a)} / ${entryLabel(c.b)}`).join("; ")}.
                </span>
              )}
              {rematches.length > 0 && <> First-round rematch kept: {rematches.map((c) => `${entryLabel(c.a)} v ${entryLabel(c.b)}`).join("; ")}.</>}
            </p>
          </>
        )}
      </section>

      <section className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-2xl font-semibold">The bubble</h2>
          <p className="mb-3 text-sm text-muted">The last {BUBBLE_SIZE} at-large teams in and the first {BUBBLE_SIZE} out, by committee order (lower score is better).</p>
          <Card className="p-4 text-sm">
            <BubbleList title={firstFour ? "Last in (First Four)" : "Last in"} ids={selection.lastIn} row={row} teams={teams} />
            <BubbleList title="First out" ids={selection.firstOut} row={row} teams={teams} />
          </Card>
        </div>
        <div>
          <h2 className="font-display text-2xl font-semibold">Bids and champions</h2>
          <p className="mb-3 text-sm text-muted">
            Every conference champion is in ({selection.champions.length} automatic bids), leaving {atLargeCount} at-large spots. Champion = title game winner, else best conference
            record. Independents are at-large only.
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
                    <span className="w-24 text-right text-xs font-semibold text-up tabular-nums">{status(c.teamId)}</span>
                  </li>
                ))}
            </ul>
          </Card>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-display text-2xl font-semibold">Team sheets</h2>
        <p className="mb-3 text-sm text-muted">
          The committee order is a weighted average of four ranks: NET ({pct(config.netWeight)}), the results metrics ({pct(config.resultsWeight)}), the predictive metrics (
          {pct(config.predictiveWeight)}) and the quadrant score ({pct(config.quadrantWeight)}). Quadrants by opponent NET rank: Q1 is top {sheet.cutoffs.home[0]} at home, top{" "}
          {sheet.cutoffs.neutral[0]} neutral, top {sheet.cutoffs.away[0]} away; Q2 to {sheet.cutoffs.home[1]} / {sheet.cutoffs.neutral[1]} / {sheet.cutoffs.away[1]}; Q3 to{" "}
          {sheet.cutoffs.home[2]} / {sheet.cutoffs.neutral[2]} / {sheet.cutoffs.away[2]}; FCS opponents are Q4. Tap a header to sort.{" "}
          <span className="rounded bg-up/10 px-1 text-ink">Highlighted</span> rows are in the field.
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
                  <th className="px-2 py-2 font-medium" title="Committee score: weighted average rank (lower is better)">
                    Score
                  </th>
                  {th("net", "NET")}
                  {METRICS.map((m) => th(m, METRIC_LABELS[m], { title: `Stands in for ${METRIC_STANDS_FOR[m]}` }))}
                  {th("q1", "Q1", { title: "Record vs Quadrant 1" })}
                  <th className="px-2 py-2 font-medium">Q2</th>
                  <th className="px-2 py-2 font-medium">Q3</th>
                  {th("bad", "Q4", { title: "Record vs Quadrant 4 (sort: Q3 + Q4 losses)" })}
                  <th className="px-2 py-2 font-medium" title="Road record">
                    Road
                  </th>
                  {th("sos", "Sched", { title: "Schedule strength rank (1 = hardest)" })}
                  {th("composite", "Ours", { title: `Our ranking at blend ${data.compositeBlend}` })}
                  {data.hasCommittee && th("committee", "CFP")}
                  {th("status", "Seed", { left: true })}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => {
                  const inField = selection.bid.has(r.teamId);
                  const committee = ranks[r.teamId]?.committee ?? null;
                  const gap = committee !== null && r.rank !== null && Math.abs(committee - r.rank) >= COMMITTEE_GAP;
                  return (
                    <tr key={r.teamId} className={`text-right ${inField ? "bg-up/[0.06]" : ""}`}>
                      <td className="px-2 py-1.5 text-muted">{r.rank ?? "—"}</td>
                      <td className={`sticky left-0 z-10 max-w-44 px-2 py-1.5 text-left ${inField ? "bg-[color-mix(in_srgb,var(--up)_6%,var(--surface))]" : "bg-surface"}`}>
                        <TeamName teams={teams} id={r.teamId} size={18} />
                      </td>
                      <td className="px-2 py-1.5 text-left whitespace-nowrap text-muted">{short(selection.conference.get(r.teamId))}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{record(r)}</td>
                      <td className="px-2 py-1.5 font-semibold">{fmt(r.score)}</td>
                      <td className="px-2 py-1.5">{r.netRank ?? "—"}</td>
                      {METRICS.map((m) => (
                        <td key={m} className="px-2 py-1.5 text-muted">
                          {r.ranks[m] ?? "—"}
                        </td>
                      ))}
                      {r.quadrants.map((q, i) => (
                        <td key={i} className={`px-2 py-1.5 whitespace-nowrap ${i === 0 && q.w > 0 ? "font-semibold text-up" : i >= 2 && q.l > 0 ? "font-semibold text-down" : "text-muted"}`}>
                          {wl(q)}
                        </td>
                      ))}
                      <td className="px-2 py-1.5 whitespace-nowrap text-muted">{wl(r.road)}</td>
                      <td className="px-2 py-1.5 text-muted">{data.sosRank[r.teamId] ?? "—"}</td>
                      <td className="px-2 py-1.5 text-muted">{ranks[r.teamId]?.composite ?? "—"}</td>
                      {data.hasCommittee && <td className={`px-2 py-1.5 ${gap ? "font-semibold text-down" : "text-muted"}`}>{committee ?? "—"}</td>}
                      <td className="px-2 py-1.5 text-left whitespace-nowrap">
                        <span className={`text-xs font-semibold ${inField ? "text-up" : "text-muted"}`}>{status(r.teamId)}</span>{" "}
                        {selection.bid.get(r.teamId) === "champion" && <Chip className={CHAMP_CHIP}>Champ</Chip>}{" "}
                        {ffOf.has(r.teamId) && (
                          <Chip className={FF_CHIP} title="Plays in the First Four">
                            FF
                          </Chip>
                        )}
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
        <h2 className="mb-2 font-display text-2xl font-semibold text-ink">How the Selection Sunday Playoff works</h2>
        <p className="mb-2">
          The men&apos;s basketball committee picks 68 of about 364 teams, about one in five. Scaled to FBS that&apos;s about 25, so this field is 24 teams plus an optional First Four.
          Only regular-season games count (conference title games included), and only games played by the selected week.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink">Every conference champion gets in</strong>, like every basketball conference tournament winner. Here that&apos;s every FBS conference with at
            least 8 members. The rest of the field is at-large.
          </li>
          <li>
            <strong className="text-ink">A football NET.</strong> Basketball&apos;s NET blends a results-based Team Value Index with adjusted net efficiency. Ours is half our{" "}
            <Link href="/methodology" className="underline">
              Resume Model
            </Link>{" "}
            (wins above a bubble team, the same idea as WAB) and half Open SRS (scoring margin adjusted for opponent and site), both from this season&apos;s games only.
          </li>
          <li>
            <strong className="text-ink">Quadrants.</strong> Every game is sorted by the opponent&apos;s NET rank and the site, with basketball&apos;s cutoffs (top 30 home, 50
            neutral, 75 away for Q1) scaled to the number of FBS teams. Teams get {QUADRANT_POINTS.q1Win} point per Q1 win and {QUADRANT_POINTS.q2Win} per Q2 win, and lose{" "}
            {-QUADRANT_POINTS.q3Loss} per Q3 loss and {-QUADRANT_POINTS.q4Loss} per Q4 loss: the &quot;quality wins, bad losses&quot; read of a team sheet.
          </li>
          <li>
            <strong className="text-ink">Team sheet metrics.</strong> Basketball&apos;s sheets list results metrics (KPI, SOR, WAB) and predictive ones (KenPom, BPI, Torvik).
            Ours: Résumé and a strength of record (results), and our Best-Team Model and Open SRS (predictive). The committee order averages NET, the two groups and the quadrant
            score. The real committee votes; this is a formula standing in for it.
          </li>
          <li>
            <strong className="text-ink">First Four.</strong> The last four at-large teams play for two spots, and so do the four lowest-ranked champions. Each game takes one spot on
            the seed list, between its two teams.
          </li>
          <li>
            <strong className="text-ink">S-curve and bracketing.</strong> Teams fill four regions on the S-curve (overall 1 seed with the weakest 2 seed, and so on). Then the
            committee&apos;s principles: a conference&apos;s top four teams on lines 1–{SEPARATE_LINES} go to different regions; conference mates can&apos;t meet in the first
            round, or before the regional final if they already played twice; first-round non-conference rematches are avoided. Teams move within their line first, and a line up
            or down only when that isn&apos;t enough. This is a what-if, separate from{" "}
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

function BubbleList({ title, ids, row, teams }: { title: string; ids: number[]; row: Map<number, SheetRow>; teams: Teams }) {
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
                <span className="text-xs text-muted tabular-nums">
                  {record(r)} · NET {r.netRank} · Q1 {wl(r.quadrants[0])}
                </span>
                <span className="w-10 text-right text-xs font-semibold tabular-nums">{fmt(r.score)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
