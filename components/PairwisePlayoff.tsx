"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { BYES, COMMITTEE_GAP, CYCLE_POOL, FIELD_SIZES, MAX_CYCLES, NEIGHBORS, PAIRWISE_DEFAULTS, TABLE_PREVIEW, type FieldSize, type PairwiseConfig } from "@/lib/playoff-models/pairwise/config";
import type { PairwisePageData } from "@/lib/playoff-models/pairwise/data";
import { findCycles, type Comparison, type PairwiseRow, type Record2 } from "@/lib/playoff-models/pairwise/engine";
import { runPairwisePlayoff } from "@/lib/playoff-models/pairwise/run";
import { modelHref } from "@/lib/playoff-models/registry";
import { quadrants, type R1Game, type SeedSlot } from "@/lib/playoff-models/shared/bracket";
import { BUBBLE_SIZE, type ChampionBy } from "@/lib/playoff-models/shared/select";
import { TeamLogo } from "./TeamLogo";
import { Button, Card, Select, Toggle } from "./ui";

const BASE = modelHref("pairwise");

const CONF_SHORT: Record<string, string> = {
  "American Athletic": "American",
  "Conference USA": "C-USA",
  "Mid-American": "MAC",
};
const short = (c: string | null | undefined) => (c == null ? "Independent" : CONF_SHORT[c] ?? c);
const BY_LABEL: Record<ChampionBy, string> = { "title game": "won title game", record: "best conf. record", leader: "leads conference", override: "override" };
const rec = (r: Record2) => `${r.wins}-${r.losses}`;
const pts = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
/** Comparison counts come in halves (a tied comparison is half a win each): 131.5 -> "131½". */
const half = (v: number) => (Number.isInteger(v) ? String(v) : `${Math.floor(v) || ""}½`);

type Teams = PairwisePageData["teams"];
const teamInfo = (teams: Teams, id: number) => teams[id] ?? { name: `Team ${id}`, cfbdId: null, color: null };

function Chip({ className = "", children, title }: { className?: string; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap ${className}`}>
      {children}
    </span>
  );
}
const CHAMP_CHIP = "border-up/40 bg-up/10 text-up";
const SWAP_CHIP = "border-accent/40 bg-accent/10 text-ink";

function TeamName({ teams, id, size = 20, onOpen }: { teams: Teams; id: number; size?: number; onOpen?: (id: number) => void }) {
  const t = teamInfo(teams, id);
  const inner = (
    <>
      <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={size} />
      <span className="truncate font-medium">{t.name}</span>
    </>
  );
  if (!onOpen) return <span className="flex min-w-0 items-center gap-2">{inner}</span>;
  return (
    <button type="button" onClick={() => onOpen(id)} aria-haspopup="dialog" aria-label={`${t.name}: comparisons`} className="flex min-w-0 items-center gap-2 text-left hover:underline">
      {inner}
    </button>
  );
}

/** Which side took a criterion, from `side`'s point of view. */
function Mark({ mine, theirs }: { mine: number; theirs: number }) {
  if (mine > theirs) return <span className="text-up">✓</span>;
  if (mine < theirs) return <span className="text-down">✗</span>;
  return <span className="text-muted">–</span>;
}

/** One comparison, from team `c.a`'s point of view. */
function ComparisonDetail({ c }: { c: Comparison }) {
  const [p, q] = c.points;
  const h2hGames = c.h2h[0] + c.h2h[1] + c.h2h[2];
  return (
    <p className="text-xs text-muted tabular-nums">
      <span title="Higher résumé score">
        Résumé <Mark mine={p.rating} theirs={q.rating} />
      </span>
      {" · "}
      <span title="Head-to-head games this season">
        H2H {h2hGames ? `${c.h2h[0]}-${c.h2h[1]}${c.h2h[2] ? `-${c.h2h[2]}` : ""}` : "none"} {h2hGames > 0 && <Mark mine={p.h2h} theirs={q.h2h} />}
      </span>
      {" · "}
      <span title={`${c.common.opponents} common opponents`}>
        Common{" "}
        {c.common.opponents === 0 ? (
          "none"
        ) : (
          <>
            {rec(c.common.records[0])} v {rec(c.common.records[1])}
            {!c.common.counted && <> (too few)</>} <Mark mine={p.common} theirs={q.common} />
          </>
        )}
      </span>
      {" · "}
      <span title="Win % against quality opponents (the two teams compared excluded)">
        Quality {rec(c.quality[0])} v {rec(c.quality[1])} <Mark mine={p.quality} theirs={q.quality} />
      </span>
      {" · "}
      <span className="text-ink">
        {pts(p.total)}–{pts(q.total)}
      </span>
      {c.winner === null && <> (tie: half a win each)</>}
    </p>
  );
}

function TeamDialog({
  row,
  rows,
  compare,
  teams,
  onOpen,
  onClose,
}: {
  row: PairwiseRow;
  rows: PairwiseRow[];
  compare: (a: number, b: number) => Comparison;
  teams: Teams;
  onOpen: (id: number) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const t = teamInfo(teams, row.teamId);
  const i = row.rank - 1;
  // Only teams in the contender pool have comparisons.
  const pool = rows.filter((r) => r.inPool);
  const near = pool.slice(Math.max(0, i - NEIGHBORS), i + NEIGHBORS + 1).filter((r) => r.teamId !== row.teamId);
  const nearIds = new Set(near.map((r) => r.teamId));
  // The surprising comparisons beyond the neighbors: wins over higher-ranked teams, losses to lower-ranked ones.
  const beatsAbove = pool.slice(0, i).filter((r) => !nearIds.has(r.teamId) && compare(row.teamId, r.teamId).winner === row.teamId);
  const upsets = pool.slice(i + 1).filter((r) => !nearIds.has(r.teamId) && compare(row.teamId, r.teamId).winner === r.teamId);
  const line = (r: PairwiseRow) => {
    const c = compare(row.teamId, r.teamId);
    const outcome = c.winner === null ? "T" : c.winner === row.teamId ? "W" : "L";
    return (
      <li key={r.teamId} className="py-2">
        <div className="flex items-center gap-2 text-sm">
          <span className="w-7 shrink-0 text-right text-xs text-muted tabular-nums">#{r.rank}</span>
          <span className={`w-4 shrink-0 font-semibold ${outcome === "W" ? "text-up" : outcome === "L" ? "text-down" : "text-muted"}`}>{outcome}</span>
          <span className="min-w-0 flex-1">
            <TeamName teams={teams} id={r.teamId} size={18} onOpen={onOpen} />
          </span>
          {c.h2hDecided && (
            <Chip className={SWAP_CHIP} title="Head-to-head changed the outcome of this comparison">
              H2H
            </Chip>
          )}
        </div>
        <div className="pl-[3.25rem]">
          <ComparisonDetail c={c} />
        </div>
      </li>
    );
  };
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-label={`${t.name} comparisons`}
      className="m-auto w-[calc(100%-1rem)] max-w-2xl rounded-xl bg-transparent p-0 text-ink backdrop:bg-black/50"
    >
      <Card className="relative p-4">
        <button onClick={() => ref.current?.close()} aria-label="Close" className="absolute top-3 right-3 rounded-md px-2 py-1 text-lg leading-none text-muted hover:bg-ink/[0.06] hover:text-ink">
          ×
        </button>
        <div className="flex items-center gap-3 pr-8">
          <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={36} />
          <div>
            <h2 className="font-display text-xl font-semibold">
              #{row.rank} {t.name}
            </h2>
            <p className="text-sm text-muted tabular-nums">
              {row.record.wins}-{row.record.losses}
              {row.record.ties ? `-${row.record.ties}` : ""} ·{" "}
              {row.inPool ? (
                <>
                  wins {half(row.won)} of {row.won + row.lost} comparisons{row.tied ? ` (${row.tied} tied)` : ""}
                </>
              ) : (
                "not compared"
              )}{" "}
              · résumé #{row.ratingRank ?? "—"} · quality {rec(row.quality)}
            </p>
          </div>
        </div>
        {!row.inPool && (
          <p className="mt-4 text-sm text-muted">
            Outside the {pool.length} contenders by résumé score, so it isn&apos;t compared with anyone and ranks below them in résumé order.
          </p>
        )}
        {row.inPool && (
          <>
            <h3 className="mt-4 text-sm font-semibold">Against the teams ranked around it</h3>
            <ul className="divide-y divide-line">{near.map(line)}</ul>
          </>
        )}
        {beatsAbove.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold">Also beats these higher-ranked teams</h3>
            <ul className="divide-y divide-line">{beatsAbove.map(line)}</ul>
          </>
        )}
        {upsets.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold">Also loses to these lower-ranked teams</h3>
            <ul className="divide-y divide-line">{upsets.map(line)}</ul>
          </>
        )}
        <p className="mt-3 text-xs text-muted">
          ✓ = this team takes the criterion, ✗ = the opponent does. Records are this team&apos;s first.
        </p>
      </Card>
    </dialog>
  );
}

interface Ctx {
  teams: Teams;
  field: number[];
  row: Map<number, PairwiseRow>;
  champBid: Set<number>;
  swapped: Set<number>;
  conference: Map<number, string | null>;
  onOpen: (id: number) => void;
}

function SeedLine({ seed, ctx, compact = false }: { seed: number; ctx: Ctx; compact?: boolean }) {
  const id = ctx.field[seed - 1];
  if (id === undefined) return <p className="py-1 text-sm text-muted">—</p>;
  const r = ctx.row.get(id);
  return (
    <div className={`flex items-center gap-2 ${compact ? "py-0.5" : "py-1"}`}>
      <span className={`w-6 shrink-0 text-right font-display font-semibold tabular-nums ${compact ? "text-base" : "text-lg"}`}>{seed}</span>
      <div className="min-w-0 flex-1">
        <TeamName teams={ctx.teams} id={id} size={compact ? 18 : 20} onOpen={ctx.onOpen} />
        {!compact && r && (
          <p className="text-xs text-muted tabular-nums">
            {r.record.wins}-{r.record.losses} · {short(ctx.conference.get(id))} · {r.inPool ? `${half(r.won)}-${half(r.lost)} in comparisons` : "not compared"}
          </p>
        )}
      </div>
      {ctx.champBid.has(id) && (
        <Chip className={CHAMP_CHIP} title="Conference champion bid">
          Champ
        </Chip>
      )}
      {ctx.swapped.has(seed) && (
        <Chip className={SWAP_CHIP} title="Moved by the round-1 conference-avoidance rule">
          Swapped
        </Chip>
      )}
    </div>
  );
}

function FirstRoundBox({ game, ctx }: { game: R1Game; ctx: Ctx }) {
  return (
    <div className={`my-1 rounded-lg border border-dashed px-2 py-1 ${game.sameConference ? "border-down/60" : "border-line"}`}>
      <p className="text-[11px] font-medium text-muted">
        Round 1 · campus of seed {game.host}
        {game.swapped && <> · {game.host}v{game.slot} slot</>}
        {game.sameConference && <span className="text-down"> · same conference, no valid swap</span>}
      </p>
      <SeedLine seed={game.host} ctx={ctx} compact />
      <SeedLine seed={game.visitor} ctx={ctx} compact />
    </div>
  );
}

function SlotView({ slot, games, ctx }: { slot: SeedSlot; games: Map<number, R1Game>; ctx: Ctx }) {
  if ("seed" in slot) return <SeedLine seed={slot.seed} ctx={ctx} />;
  return <FirstRoundBox game={games.get(slot.host)!} ctx={ctx} />;
}

const quadrantName = (q: SeedSlot[]) =>
  q
    .map((s) => ("seed" in s ? s.seed : s.host))
    .sort((a, b) => a - b)
    .slice(0, 2)
    .join("/");

const POINT_SLIDERS: { key: "ratingPoints" | "h2hPoints" | "commonPoints" | "qualityPoints"; label: string }[] = [
  { key: "ratingPoints", label: "Résumé" },
  { key: "h2hPoints", label: "Head-to-head (per win)" },
  { key: "commonPoints", label: "Common opponents" },
  { key: "qualityPoints", label: "Quality record" },
];

type SortKey = "rank" | "team" | "conf" | "record" | "won" | "ratingRank" | "quality" | "h2h" | "composite" | "committee" | "status";

export function PairwisePlayoff({ data }: { data: PairwisePageData }) {
  const router = useRouter();
  const [config, setConfig] = useState<PairwiseConfig>(PAIRWISE_DEFAULTS);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "rank", asc: true });
  const deferred = useDeferredValue(config);
  const stale = deferred !== config;

  const rating = useMemo(() => new Map(Object.entries(data.rating).map(([id, v]) => [Number(id), v])), [data]);
  const out = useMemo(
    () => runPairwisePlayoff({ games: data.games, fbs: data.fbs, week: data.week, lastRegularWeek: data.lastRegularWeek, rating, config: deferred, overrides: data.overrides }),
    [data, rating, deferred],
  );
  const { pairwise, selection, bracket } = out;
  const { teams, ranks } = data;
  const row = useMemo(() => new Map(pairwise.rows.map((r) => [r.teamId, r])), [pairwise]);
  const cycles = useMemo(() => findCycles(pairwise, CYCLE_POOL, MAX_CYCLES), [pairwise]);
  const byes = BYES[config.fieldSize];
  const status = (id: number) => {
    const seed = selection.seed.get(id);
    if (seed === undefined || !bracket) return "out";
    if (seed <= bracket.byes) return "bye";
    return bracket.firstRound.some((g) => g.host === seed) ? "host R1" : "road R1";
  };
  const ctx: Ctx = {
    teams,
    field: selection.field,
    row,
    champBid: selection.championBids,
    swapped: new Set(bracket?.swapped ?? []),
    conference: selection.conference,
    onOpen: setOpen,
  };
  const r1 = new Map((bracket?.firstRound ?? []).map((g) => [g.host, g]));
  const quads = bracket ? quadrants(bracket.slots) : [];

  const bids = new Map<string, number>();
  for (const id of selection.field) {
    const c = short(selection.conference.get(id));
    bids.set(c, (bids.get(c) ?? 0) + 1);
  }

  const set = <K extends keyof PairwiseConfig>(k: K, v: PairwiseConfig[K]) => setConfig((c) => ({ ...c, [k]: v }));
  const custom = JSON.stringify(config) !== JSON.stringify(PAIRWISE_DEFAULTS);
  const moved = pairwise.rows.filter((r) => r.ratingRank !== null && r.rank !== r.ratingRank && r.rank <= config.fieldSize + BUBBLE_SIZE);

  const sortVal = (r: PairwiseRow, key: SortKey): number | string | null => {
    switch (key) {
      case "rank":
        return r.rank;
      case "team":
        return teamInfo(teams, r.teamId).name;
      case "conf":
        return short(selection.conference.get(r.teamId));
      case "record":
        return r.record.wins + r.record.losses ? -(r.record.wins / (r.record.wins + r.record.losses)) : null;
      case "won":
        return -r.won;
      case "ratingRank":
        return r.ratingRank;
      case "quality":
        return r.quality.wins + r.quality.losses ? -(r.quality.wins / (r.quality.wins + r.quality.losses)) : null;
      case "h2h":
        return -(r.h2hWon - r.h2hLost);
      case "composite":
        return ranks[r.teamId]?.composite ?? null;
      case "committee":
        return ranks[r.teamId]?.committee ?? null;
      case "status":
        return ["bye", "host R1", "road R1", "out"].indexOf(status(r.teamId));
    }
  };
  const sorted = [...pairwise.rows].sort((a, b) => {
    const va = sortVal(a, sort.key);
    const vb = sortVal(b, sort.key);
    if (va === null || vb === null) return va === vb ? a.rank - b.rank : va === null ? 1 : -1;
    const d = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
    return (sort.asc ? d : -d) || a.rank - b.rank;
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
  const openRow = open === null ? undefined : row.get(open);
  const lastWeek = data.weeks[data.weeks.length - 1];
  const name = (id: number) => teamInfo(teams, id).name;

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
        <Select label="Field" value={config.fieldSize} onChange={(e) => set("fieldSize", Number(e.target.value) as FieldSize)}>
          {FIELD_SIZES.map((f) => (
            <option key={f} value={f}>
              {f} teams{BYES[f] ? `, ${BYES[f]} byes` : ""}
            </option>
          ))}
        </Select>
      </div>

      <Card className="mb-6 grid gap-x-8 gap-y-4 p-4 sm:grid-cols-2">
        <div className="grid gap-3 text-sm">
          <p className="font-medium">Points per criterion</p>
          {POINT_SLIDERS.map(({ key, label }) => (
            <label key={key} className="block">
              <span className="flex justify-between gap-2">
                <span>
                  {label}: {pts(config[key])}
                </span>
                {config[key] !== PAIRWISE_DEFAULTS[key] && <span className="text-muted">default {PAIRWISE_DEFAULTS[key]}</span>}
              </span>
              <input type="range" min={0} max={3} step={0.5} value={config[key]} onChange={(e) => set(key, Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" aria-label={`${label} points`} />
            </label>
          ))}
        </div>
        <div className="grid content-start gap-3 text-sm">
          <label className="block">
            <span className="flex justify-between gap-2">
              <span>Champion bids: {config.championBids}</span>
              {config.championBids !== PAIRWISE_DEFAULTS.championBids && <span className="text-muted">default {PAIRWISE_DEFAULTS.championBids}</span>}
            </span>
            <input type="range" min={0} max={10} step={1} value={config.championBids} onChange={(e) => set("championBids", Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" aria-label="Champion bids" />
          </label>
          <label className="block">
            <span className="flex justify-between gap-2">
              <span>Common opponents needed: {config.minCommon}</span>
              {config.minCommon !== PAIRWISE_DEFAULTS.minCommon && <span className="text-muted">default {PAIRWISE_DEFAULTS.minCommon}</span>}
            </span>
            <input type="range" min={1} max={5} step={1} value={config.minCommon} onChange={(e) => set("minCommon", Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" aria-label="Common opponents needed" />
          </label>
          <label className="block">
            <span className="flex justify-between gap-2">
              <span>Quality games needed: {config.minQuality}</span>
              {config.minQuality !== PAIRWISE_DEFAULTS.minQuality && <span className="text-muted">default {PAIRWISE_DEFAULTS.minQuality}</span>}
            </span>
            <input type="range" min={1} max={5} step={1} value={config.minQuality} onChange={(e) => set("minQuality", Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" aria-label="Quality games needed" />
          </label>
          <label className="block">
            <span className="flex justify-between gap-2">
              <span>Quality opponents: top {pairwise.qualityN}</span>
              {config.qualityN !== PAIRWISE_DEFAULTS.qualityN && <span className="text-muted">default {PAIRWISE_DEFAULTS.qualityN}</span>}
            </span>
            <input type="range" min={10} max={80} step={5} value={config.qualityN} onChange={(e) => set("qualityN", Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" aria-label="Quality opponents" />
          </label>
          <label className="block">
            <span className="flex justify-between gap-2">
              <span>Teams compared: {config.poolN === null ? "every FBS team" : `top ${pairwise.poolSize}`}</span>
              {config.poolN !== PAIRWISE_DEFAULTS.poolN && <span className="text-muted">default top {PAIRWISE_DEFAULTS.poolN}</span>}
            </span>
            <input
              type="range"
              min={20}
              max={140}
              step={5}
              value={config.poolN ?? 140}
              onChange={(e) => set("poolN", Number(e.target.value) >= 140 ? null : Number(e.target.value))}
              className="mt-1 w-full accent-[var(--accent)]"
              aria-label="Teams compared"
            />
          </label>
          <Toggle
            checked={config.avoidConference}
            onChange={(v) => set("avoidConference", v)}
            label="Round-1 conference avoidance"
            hint={bracket && bracket.swapped.length ? `${bracket.swapped.length} teams swapped` : undefined}
          />
          <Button className="self-start" disabled={!custom} onClick={() => setConfig(PAIRWISE_DEFAULTS)}>
            Reset to defaults
          </Button>
        </div>
      </Card>

      <section className="mb-6 text-sm text-muted">
        <p>
          <strong className="text-ink">How far it moves from the résumé order:</strong>{" "}
          {moved.length === 0
            ? `no team in the top ${config.fieldSize + BUBBLE_SIZE} changes places.`
            : moved
                .slice(0, 12)
                .map((r) => `${name(r.teamId)} ${r.ratingRank}→${r.rank}`)
                .join(", ") + (moved.length > 12 ? `, and ${moved.length - 12} more` : "")}
          {moved.length > 0 && "."}
        </p>
        {cycles.length > 0 && (
          <p className="mt-1">
            <strong className="text-ink">Cycles</strong> (each team beats the next, and the last beats the first; ranked by comparisons won):{" "}
            {cycles.map((c) => [...c, c[0]].map(name).join(" > ")).join("; ")}.
          </p>
        )}
      </section>

      <section className={`transition-opacity ${stale ? "opacity-60" : ""}`}>
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
          <h2 className="font-display text-2xl font-semibold">The bracket</h2>
          <p className="text-sm text-muted">
            {config.fieldSize} teams, seeded by comparisons won{byes ? `; seeds 1–${byes} get byes` : ""}. Round 1{byes ? " and round 2 are" : " is"} on campus; neutral sites from the
            quarterfinals on.
          </p>
        </div>
        {!bracket ? (
          <Card className="p-4 text-sm text-muted">Not enough FBS teams this season to fill a {config.fieldSize}-team field.</Card>
        ) : (
          <>
            <div className="grid gap-3 lg:grid-cols-2">
              {quads.map((q, qi) => {
                const pairs: [SeedSlot, SeedSlot][] = [];
                for (let i = 0; i + 1 < q.length; i += 2) pairs.push([q[i], q[i + 1]]);
                return (
                  <Card key={qi} className="p-3">
                    <p className="mb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">
                      {quadrantName(q)} quadrant <span className="font-normal normal-case">· winner plays in a neutral-site quarterfinal</span>
                    </p>
                    {pairs.map(([a, b], i) => (
                      <div key={i} className={i > 0 ? "mt-2 border-t border-line pt-2" : ""}>
                        <p className="text-[11px] font-medium text-muted">Round 2{"seed" in a ? ` · campus of seed ${a.seed}` : ""}</p>
                        <SlotView slot={a} games={r1} ctx={ctx} />
                        <SlotView slot={b} games={r1} ctx={ctx} />
                      </div>
                    ))}
                  </Card>
                );
              })}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Card className="p-3 text-sm">
                <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">Semifinal · neutral</p>
                <p className="mt-1">
                  {quadrantName(quads[0])} quadrant winner vs {quadrantName(quads[1])} quadrant winner
                </p>
              </Card>
              <Card className="p-3 text-sm">
                <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">Semifinal · neutral</p>
                <p className="mt-1">
                  {quadrantName(quads[2])} quadrant winner vs {quadrantName(quads[3])} quadrant winner
                </p>
              </Card>
              <Card className="p-3 text-sm">
                <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">Final · neutral</p>
                <p className="mt-1">Semifinal winners</p>
              </Card>
            </div>
          </>
        )}
      </section>

      <section className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-2xl font-semibold">The bubble</h2>
          <p className="mb-3 text-sm text-muted">
            The last {BUBBLE_SIZE} at-large teams in against the first {BUBBLE_SIZE} out. Each cell is the comparison between the row team and the column team; ✓ means the team
            that&apos;s in wins it, = a tie. Tap a cell for the criteria.
          </p>
          <BubbleGrid lastIn={selection.lastIn} firstOut={selection.firstOut} compare={pairwise.compare} teams={teams} row={row} onOpen={setOpen} />
        </div>
        <div>
          <h2 className="font-display text-2xl font-semibold">Bids and champions</h2>
          <p className="mb-3 text-sm text-muted">
            The {config.championBids} best-ranked conference champions are guaranteed a spot (entry, not seeding). Champion = title game winner, else best conference record, with
            the Pairwise rank breaking ties. Independents can&apos;t earn a champion bid.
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
                      <TeamName teams={teams} id={c.teamId} size={18} onOpen={setOpen} />
                    </span>
                    <span className="text-xs text-muted">{BY_LABEL[c.by]}</span>
                    <span className="text-xs text-muted tabular-nums">#{row.get(c.teamId)?.rank ?? "—"}</span>
                    {selection.championBids.has(c.teamId) ? (
                      <Chip className={CHAMP_CHIP}>Champion bid</Chip>
                    ) : (
                      <Chip className="border-line text-muted">{selection.seed.has(c.teamId) ? "At-large" : "Out"}</Chip>
                    )}
                  </li>
                ))}
            </ul>
          </Card>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-display text-2xl font-semibold">Pairwise ranking</h2>
        <p className="mb-3 text-sm text-muted">
          Tap a header to sort, a team for its comparisons. <span className="rounded bg-up/10 px-1 text-ink">Highlighted</span> rows are in the field. &ldquo;H2H&rdquo; counts
          comparisons that head-to-head decided (won / lost).
          {data.hasCommittee && <> Committee ranks {COMMITTEE_GAP}+ spots away are marked.</>}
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
                  {th("won", "Comparisons", { title: `Comparisons won-lost against the other ${pairwise.poolSize} contenders (a tie counts half)` })}
                  {th("ratingRank", "Résumé #", { title: "Rank by our Resume Model score" })}
                  {th("quality", "Quality", { title: `Record against the top ${pairwise.qualityN} by résumé score` })}
                  {th("h2h", "H2H", { title: "Comparisons head-to-head decided: won / lost" })}
                  {th("composite", "Ours", { title: `Our ranking at blend ${data.compositeBlend}` })}
                  {data.hasCommittee && th("committee", "Committee")}
                  {th("status", "Status", { left: true })}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => {
                  const seed = selection.seed.get(r.teamId);
                  const st = status(r.teamId);
                  const committee = ranks[r.teamId]?.committee ?? null;
                  const gap = committee !== null && Math.abs(committee - r.rank) >= COMMITTEE_GAP;
                  return (
                    <tr key={r.teamId} className={`text-right ${seed !== undefined ? "bg-up/[0.06]" : ""}`}>
                      <td className="px-2 py-1.5 text-muted">{r.rank}</td>
                      <td className={`sticky left-0 z-10 max-w-44 px-2 py-1.5 text-left ${seed !== undefined ? "bg-[color-mix(in_srgb,var(--up)_6%,var(--surface))]" : "bg-surface"}`}>
                        <TeamName teams={teams} id={r.teamId} size={18} onOpen={setOpen} />
                      </td>
                      <td className="px-2 py-1.5 text-left whitespace-nowrap text-muted">{short(selection.conference.get(r.teamId))}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        {r.record.wins}-{r.record.losses}
                        {r.record.ties ? `-${r.record.ties}` : ""}
                      </td>
                      <td className="px-2 py-1.5 font-semibold whitespace-nowrap">
                        {r.inPool ? `${half(r.won)}-${half(r.lost)}` : "—"}
                      </td>
                      <td className="px-2 py-1.5 text-muted">{r.ratingRank ?? "—"}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{rec(r.quality)}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap text-muted">{r.h2hWon || r.h2hLost ? `+${half(r.h2hWon)} / −${half(r.h2hLost)}` : "—"}</td>
                      <td className="px-2 py-1.5 text-muted">{ranks[r.teamId]?.composite ?? "—"}</td>
                      {data.hasCommittee && <td className={`px-2 py-1.5 ${gap ? "font-semibold text-down" : "text-muted"}`}>{committee ?? "—"}</td>}
                      <td className="px-2 py-1.5 text-left whitespace-nowrap">
                        <span className={`text-xs font-semibold ${st === "out" ? "text-muted" : "text-up"}`}>
                          {st === "out" ? "Out" : `${seed} · ${st === "bye" ? "Bye" : st === "host R1" ? "Host R1" : "Road R1"}`}
                        </span>
                        {selection.championBids.has(r.teamId) && <Chip className={`ml-1 ${CHAMP_CHIP}`}>Champ</Chip>}
                        {bracket?.swapped.includes(seed ?? -1) && <Chip className={`ml-1 ${SWAP_CHIP}`}>Swapped</Chip>}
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
        <h2 className="mb-2 font-display text-2xl font-semibold text-ink">How Pairwise works</h2>
        <p className="mb-2">
          Instead of boiling each team down to one number, Pairwise asks &ldquo;should A be ahead of B?&rdquo; for every pair of
          contenders: the top {PAIRWISE_DEFAULTS.poolN} FBS teams by résumé score (scaled to the number of FBS teams). Everyone else ranks below them in résumé
          order. Only regular-season games count
          (conference title games included; bowls and the CFP never), and only games played by the selected week. Margins never count. Early in the
          season few teams share opponents or have played two quality teams, so until about week 6 the order is the résumé order.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink">Résumé ({PAIRWISE_DEFAULTS.ratingPoints} point).</strong> To the team with the higher score in our{" "}
            <Link href="/methodology" className="underline">
              Resume Model
            </Link>
            : each game&apos;s result minus the chance the 24th-best team would have won it at that site.
          </li>
          <li>
            <strong className="text-ink">Head-to-head ({PAIRWISE_DEFAULTS.h2hPoints} points a win).</strong> If they played, the winner gets {PAIRWISE_DEFAULTS.h2hPoints} points
            (a rematch counts again). So the winner takes the comparison unless the other team wins more of the next two criteria: one more makes it a tie, both makes it a loss.
          </li>
          <li>
            <strong className="text-ink">Common opponents ({PAIRWISE_DEFAULTS.commonPoints} point).</strong> Better win % against teams both have played (FCS teams included; a
            team played twice counts twice). Needs at least {PAIRWISE_DEFAULTS.minCommon} common opponents.
          </li>
          <li>
            <strong className="text-ink">Quality record ({PAIRWISE_DEFAULTS.qualityPoints} point).</strong> Better win % against the top {PAIRWISE_DEFAULTS.qualityN} FBS teams by
            résumé score (scaled to the number of FBS teams), leaving out the two teams being compared. Both need at least {PAIRWISE_DEFAULTS.minQuality} such games.
          </li>
          <li>
            <strong className="text-ink">Who wins the comparison.</strong> More points wins; equal points is a tied comparison, worth half a win to each. A team&apos;s Pairwise rank
            comes from how many comparisons it wins against the other contenders. Two teams level on that are ordered by their own comparison; otherwise (or if that is a tie too) by résumé score. Comparisons don&apos;t have to be consistent: A can beat
            B, B beat C, and C beat A. Those cycles are listed above.
          </li>
          <li>
            <strong className="text-ink">Selection and bracket.</strong> The {PAIRWISE_DEFAULTS.championBids} best-ranked conference champions are in; the rest of the{" "}
            {PAIRWISE_DEFAULTS.fieldSize} spots go by rank, and seeds come straight from it. Seeds 1–8 get byes; round 1 (9 v 24 … 16 v 17) and round 2 are on campus. A round-1 game
            between two teams from one conference is avoided by swapping the visitor with a nearby seed. This is a what-if, separate from{" "}
            <Link href="/rankings" className="underline">
              our rankings
            </Link>
            .
          </li>
        </ul>
      </section>

      {open !== null && openRow && <TeamDialog row={openRow} rows={pairwise.rows} compare={pairwise.compare} teams={teams} onOpen={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}

function BubbleGrid({
  lastIn,
  firstOut,
  compare,
  teams,
  row,
  onOpen,
}: {
  lastIn: number[];
  firstOut: number[];
  compare: (a: number, b: number) => Comparison;
  teams: Teams;
  row: Map<number, PairwiseRow>;
  onOpen: (id: number) => void;
}) {
  const [cell, setCell] = useState<[number, number] | null>(null);
  if (lastIn.length === 0 || firstOut.length === 0) return <Card className="p-4 text-sm text-muted">No at-large bubble with these settings.</Card>;
  const c = cell ? compare(cell[0], cell[1]) : null;
  return (
    <Card className="p-3">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="p-1 text-left text-[11px] font-medium text-muted">In ↓ · Out →</th>
              {firstOut.map((id) => (
                <th key={id} className="p-1 text-center font-medium">
                  <button type="button" onClick={() => onOpen(id)} className="inline-flex flex-col items-center gap-0.5 hover:underline" aria-label={`${teamInfo(teams, id).name}: comparisons`}>
                    <TeamLogo cfbdId={teamInfo(teams, id).cfbdId} name={teamInfo(teams, id).name} color={teamInfo(teams, id).color} size={22} />
                    <span className="text-[10px] text-muted tabular-nums">#{row.get(id)?.rank}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lastIn.map((a) => (
              <tr key={a} className="border-t border-line">
                <td className="max-w-36 p-1">
                  <span className="flex items-center gap-1">
                    <span className="w-6 shrink-0 text-right text-[10px] text-muted tabular-nums">#{row.get(a)?.rank}</span>
                    <TeamName teams={teams} id={a} size={18} onOpen={onOpen} />
                  </span>
                </td>
                {firstOut.map((b) => {
                  const x = compare(a, b);
                  const outcome = x.winner === null ? "tie" : x.winner === a ? "in" : "out";
                  const active = cell?.[0] === a && cell?.[1] === b;
                  return (
                    <td key={b} className="p-1 text-center">
                      <button
                        type="button"
                        onClick={() => setCell(active ? null : [a, b])}
                        aria-pressed={active}
                        aria-label={`${teamInfo(teams, a).name} vs ${teamInfo(teams, b).name}: ${outcome === "tie" ? "tie" : outcome === "in" ? "in team wins" : "out team wins"}`}
                        className={`h-8 w-full min-w-10 rounded-md border text-xs font-semibold tabular-nums ${outcome === "in" ? "border-up/40 bg-up/10 text-up" : outcome === "out" ? "border-down/40 bg-down/10 text-down" : "border-line text-muted"} ${active ? "ring-2 ring-accent" : ""}`}
                      >
                        {outcome === "in" ? "✓" : outcome === "out" ? "✗" : "="} {pts(x.points[0].total)}–{pts(x.points[1].total)}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {c && (
        <div className="mt-2 border-t border-line pt-2 text-sm">
          <p className="font-medium">
            {teamInfo(teams, c.a).name} vs {teamInfo(teams, c.b).name}: {c.winner === null ? "tie, half a win each" : `${teamInfo(teams, c.winner).name} wins`}
            {c.h2hDecided && <span className="text-muted"> (head-to-head decided it)</span>}
          </p>
          <ComparisonDetail c={c} />
        </div>
      )}
    </Card>
  );
}
