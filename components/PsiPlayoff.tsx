"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { quadrants, type SeedSlot, type R1Game } from "@/lib/playoff-models/shared/bracket";
import { BUBBLE_SIZE, BYES, FIELD_SIZES, PANEL_LABELS, PANEL_MODELS, PSI_DEFAULTS, TABLE_PREVIEW, type FieldSize, type PanelModel, type PsiConfig } from "@/lib/playoff-models/psi/config";
import type { PsiPageData } from "@/lib/playoff-models/psi/data";
import type { PsiGameRow, PsiRow } from "@/lib/playoff-models/psi/psi";
import { runPsiPlayoff } from "@/lib/playoff-models/psi/run";
import type { ChampionBy } from "@/lib/playoff-models/shared/select";
import { modelHref } from "@/lib/playoff-models/registry";
import { TeamLogo } from "./TeamLogo";
import { Button, Card, Select, Toggle } from "./ui";

const BASE = modelHref("psi");

const CONF_SHORT: Record<string, string> = {
  "American Athletic": "American",
  "Conference USA": "C-USA",
  "Mid-American": "MAC",
};
const short = (c: string | null | undefined) => (c == null ? "Independent" : CONF_SHORT[c] ?? c);
/** 24 -> "24th". */
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const BENCH = ordinal(PSI_DEFAULTS.benchmarkRank);
const BY_LABEL: Record<ChampionBy, string> = { "title game": "won title game", record: "best conf. record", leader: "leads conference", override: "override" };
const fmtSor = (v: number | null) => (v === null ? "—" : v >= 0.001 ? v.toPrecision(2) : v.toExponential(1));
const fmtZ = (v: number | null) => (v === null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);

type Teams = PsiPageData["teams"];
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
    <button type="button" onClick={() => onOpen(id)} aria-haspopup="dialog" aria-label={`${t.name}: schedule behind its résumé`} className="flex min-w-0 items-center gap-2 text-left hover:underline">
      {inner}
    </button>
  );
}

interface Ctx {
  teams: Teams;
  field: number[];
  row: Map<number, PsiRow>;
  champBid: Set<number>;
  swapped: Set<number>;
  conference: Map<number, string | null>;
  onOpen: (id: number) => void;
  fmtPsi: (v: number | null) => string;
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
            {r.wins}-{r.losses} · {short(ctx.conference.get(id))} · PSI {ctx.fmtPsi(r.psi)}
          </p>
        )}
      </div>
      {ctx.champBid.has(id) && <Chip className={CHAMP_CHIP} title="Conference champion bid">Champ</Chip>}
      {ctx.swapped.has(seed) && <Chip className={SWAP_CHIP} title="Moved by the round-1 conference-avoidance rule">Swapped</Chip>}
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

/** Two smallest seeds (bye seeds or round-1 hosts) in a quadrant, e.g. "1/8". */
const quadrantName = (q: SeedSlot[]) =>
  q
    .map((s) => ("seed" in s ? s.seed : s.host))
    .sort((a, b) => a - b)
    .slice(0, 2)
    .join("/");

function TeamDialog({ row, games, teams, benchmark, onClose }: { row: PsiRow; games: PsiGameRow[]; teams: Teams; benchmark: number | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const t = teamInfo(teams, row.teamId);
  const expected = games.reduce((s, g) => s + (Number.isFinite(g.benchmarkWin) ? g.benchmarkWin : 0), 0);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-label={`${t.name} schedule`}
      className="m-auto w-[calc(100%-1rem)] max-w-2xl rounded-xl bg-transparent p-0 text-ink backdrop:bg-black/50"
    >
      <Card className="relative p-4">
        <button onClick={() => ref.current?.close()} aria-label="Close" className="absolute top-3 right-3 rounded-md px-2 py-1 text-lg leading-none text-muted hover:bg-ink/[0.06] hover:text-ink">
          ×
        </button>
        <div className="flex items-center gap-3 pr-8">
          <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={36} />
          <div>
            <h2 className="font-display text-xl font-semibold">{t.name}</h2>
            <p className="text-sm text-muted tabular-nums">
              {row.wins}-{row.losses} · SOR {fmtSor(row.sor)} (résumé #{row.resumeRank ?? "—"}) · power #{row.powerRank ?? "—"}
            </p>
          </div>
        </div>
        <div className="-mx-4 mt-3 overflow-x-auto px-4">
          <table className="w-full text-sm tabular-nums">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line text-right">
                <th className="py-1.5 pr-2 text-left font-medium">Wk</th>
                <th className="py-1.5 pr-2 text-left font-medium">Opponent</th>
                <th className="py-1.5 pr-2 text-left font-medium">Result</th>
                <th className="px-1.5 py-1.5 font-medium" title="Opponent power_pts (FCS teams: the Open SRS FCS rating)">Opp pts</th>
                <th className="py-1.5 pl-1.5 font-medium" title={`Chance the benchmark team (${BENCH}-best power) wins this game at this site`}>Bench wins</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {games.map((g, i) => (
                <tr key={i} className="text-right">
                  <td className="py-1.5 pr-2 text-left">{g.week}</td>
                  <td className="py-1.5 pr-2 text-left whitespace-nowrap">
                    <span className="text-muted">{g.site === "home" ? "vs" : g.site === "away" ? "at" : "N"}</span> {teamInfo(teams, g.opponent).name}
                    {!g.opponentFbs && <span className="text-muted"> (FCS)</span>}
                  </td>
                  <td className="py-1.5 pr-2 text-left whitespace-nowrap">
                    <span className={g.outcome === "W" ? "text-up" : g.outcome === "L" ? "text-down" : ""}>{g.outcome}</span> {g.pointsFor}–{g.pointsAgainst}
                  </td>
                  <td className="px-1.5 py-1.5">{Number.isFinite(g.opponentRating) ? g.opponentRating.toFixed(1) : "—"}</td>
                  <td className="py-1.5 pl-1.5">{Number.isFinite(g.benchmarkWin) ? `${Math.round(g.benchmarkWin * 100)}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">
          The benchmark team ({BENCH}-best, power {benchmark === null ? "—" : benchmark.toFixed(1)} pts) would expect {expected.toFixed(1)} wins against this schedule. SOR is its chance of
          winning at least {row.wins}; the margin of each game never counts.
        </p>
      </Card>
    </dialog>
  );
}

type SortKey = "rank" | "team" | "conf" | "record" | "psi" | "resumeZ" | "resumeRank" | "sor" | "powerZ" | "powerRank" | `m:${PanelModel}` | "champ" | "status";

export function PsiPlayoff({ data }: { data: PsiPageData }) {
  const router = useRouter();
  const [config, setConfig] = useState<PsiConfig>(PSI_DEFAULTS);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "rank", asc: true });
  const deferred = useDeferredValue(config);
  const stale = deferred !== config;

  const inputs = useMemo(() => {
    const ratings = new Map(Object.entries(data.ratings).map(([m, r]) => [m as PanelModel, new Map(Object.entries(r).map(([id, v]) => [Number(id), v]))]));
    const cfbdIds = new Map(data.fbs.map(([id]) => [id, data.teams[id]?.cfbdId ?? null]));
    return { ratings, cfbdIds };
  }, [data]);
  const out = useMemo(
    () => runPsiPlayoff({ games: data.games, fbs: data.fbs, week: data.week, lastRegularWeek: data.lastRegularWeek, ...inputs, config: deferred, overrides: data.overrides }),
    [data, inputs, deferred],
  );
  const { psi, selection, bracket } = out;
  const { teams } = data;
  const row = useMemo(() => new Map(psi.rows.map((r) => [r.teamId, r])), [psi]);
  const fmtPsi = (v: number | null) => (v === null ? "—" : v.toFixed(2));
  const available = new Set<PanelModel>(["Open SRS", ...(Object.keys(data.ratings) as PanelModel[])]);
  const checkedAvailable = config.models.filter((m) => available.has(m));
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
    fmtPsi,
  };
  const r1 = new Map((bracket?.firstRound ?? []).map((g) => [g.host, g]));
  const quads = bracket ? quadrants(bracket.slots) : [];

  // Bids per conference.
  const bids = new Map<string, number>();
  for (const id of selection.field) {
    const c = short(selection.conference.get(id));
    bids.set(c, (bids.get(c) ?? 0) + 1);
  }

  const set = <K extends keyof PsiConfig>(k: K, v: PsiConfig[K]) => setConfig((c) => ({ ...c, [k]: v }));
  const custom = JSON.stringify(config) !== JSON.stringify(PSI_DEFAULTS);

  // Table.
  const sortVal = (r: PsiRow, key: SortKey): number | string | null => {
    switch (key) {
      case "rank":
        return r.rank;
      case "team":
        return teamInfo(teams, r.teamId).name;
      case "conf":
        return short(selection.conference.get(r.teamId));
      case "record":
        return r.wins + r.losses ? -(r.wins / (r.wins + r.losses)) : null;
      case "psi":
        return r.psi === null ? null : -r.psi;
      case "resumeZ":
        return r.resumeZ === null ? null : -r.resumeZ;
      case "resumeRank":
        return r.resumeRank;
      case "sor":
        return r.sor;
      case "powerZ":
        return r.power.powerZ === null ? null : -r.power.powerZ;
      case "powerRank":
        return r.powerRank;
      case "champ":
        return selection.championBids.has(r.teamId) ? 0 : selection.champions.some((c) => c.teamId === r.teamId) ? 1 : 2;
      case "status":
        return ["bye", "host R1", "road R1", "out"].indexOf(status(r.teamId));
      default:
        return r.modelRanks[key.slice(2) as PanelModel] ?? null;
    }
  };
  const sorted = [...psi.rows].sort((a, b) => {
    const va = sortVal(a, sort.key);
    const vb = sortVal(b, sort.key);
    if (va === null || vb === null) return va === vb ? (a.rank ?? 999) - (b.rank ?? 999) : va === null ? 1 : -1;
    const d = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
    return (sort.asc ? d : -d) || (a.rank ?? 999) - (b.rank ?? 999);
  });
  const shown = showAll ? sorted : sorted.slice(0, TABLE_PREVIEW);
  // A plain render helper (not a component), so it isn't recreated as a new component type every render.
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
  const fieldCount = selection.field.length;

  return (
    <>
      {/* Snapshot controls */}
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
        <label className="block text-sm">
          <span className="flex justify-between gap-2">
            <span>
              Résumé {Math.round(config.resumeWeight * 100)}% · Power {Math.round((1 - config.resumeWeight) * 100)}%
            </span>
            {config.resumeWeight !== PSI_DEFAULTS.resumeWeight && <span className="text-muted">default 60/40</span>}
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={config.resumeWeight}
            onChange={(e) => set("resumeWeight", Number(e.target.value))}
            className="mt-1 w-full accent-[var(--accent)]"
            aria-label="Résumé weight"
          />
        </label>
        <label className="block text-sm">
          <span className="flex justify-between gap-2">
            <span>Champion bids: {config.championBids}</span>
            {config.championBids !== PSI_DEFAULTS.championBids && <span className="text-muted">default {PSI_DEFAULTS.championBids}</span>}
          </span>
          <input
            type="range"
            min={0}
            max={10}
            step={1}
            value={config.championBids}
            onChange={(e) => set("championBids", Number(e.target.value))}
            className="mt-1 w-full accent-[var(--accent)]"
            aria-label="Champion bids"
          />
        </label>
        <div className="text-sm">
          <p className="mb-1.5">
            Power panel <span className="text-muted">(at least {PSI_DEFAULTS.minModels})</span>
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {PANEL_MODELS.map((m) => {
              const has = available.has(m);
              const on = config.models.includes(m);
              const locked = on && has && checkedAvailable.length <= PSI_DEFAULTS.minModels;
              return (
                <label key={m} className={`inline-flex items-center gap-1.5 ${has ? "" : "text-muted"}`} title={has ? undefined : "No stored ratings for this week"}>
                  <input
                    type="checkbox"
                    checked={on && has}
                    disabled={!has || locked}
                    onChange={(e) => set("models", e.target.checked ? [...config.models, m] : config.models.filter((x) => x !== m))}
                    className="accent-[var(--accent)]"
                  />
                  {PANEL_LABELS[m]}
                  {!has && <span className="text-xs">(no data)</span>}
                </label>
              );
            })}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Toggle
            checked={config.avoidConference}
            onChange={(v) => set("avoidConference", v)}
            label="Round-1 conference avoidance"
            hint={bracket && bracket.swapped.length ? `${bracket.swapped.length} teams swapped` : undefined}
          />
          <details className="text-sm">
            <summary className="cursor-pointer text-muted hover:text-ink">Advanced</summary>
            <div className="mt-2 grid gap-3">
              <label className="block">
                <span className="flex justify-between">
                  <span>Open SRS margin cap: ±{config.marginCap}</span>
                  {config.marginCap !== PSI_DEFAULTS.marginCap && <span className="text-muted">default {PSI_DEFAULTS.marginCap}</span>}
                </span>
                <input type="range" min={7} max={50} step={1} value={config.marginCap} onChange={(e) => set("marginCap", Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" />
              </label>
              <label className="block">
                <span className="flex justify-between">
                  <span>SOR spread (SD): {config.sorSd} pts</span>
                  {config.sorSd !== PSI_DEFAULTS.sorSd && <span className="text-muted">default {PSI_DEFAULTS.sorSd}</span>}
                </span>
                <input type="range" min={7} max={21} step={0.5} value={config.sorSd} onChange={(e) => set("sorSd", Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" />
              </label>
            </div>
          </details>
          <Button className="self-start" disabled={!custom} onClick={() => setConfig(PSI_DEFAULTS)}>
            Reset to defaults
          </Button>
        </div>
      </Card>

      {/* Snapshot summary */}
      <section className="mb-6 text-sm text-muted">
        <p>
          <strong className="text-ink">Models used:</strong> {psi.models.map((m) => PANEL_LABELS[m]).join(", ") || "none"}
          {psi.unavailable.length > 0 && <> · no data this week: {psi.unavailable.map((m) => PANEL_LABELS[m]).join(", ")}</>}
. Open SRS home field {psi.hfa.toFixed(1)} pts; benchmark ({BENCH}-best power){" "}
          {psi.benchmark === null ? "—" : `${psi.benchmark.toFixed(1)} pts`}.
        </p>
        {data.lookAhead && (
          <p className="mt-1">
            Past season: SP+, FPI, CFBD SRS and CORE are CFBD end-of-season values in every week (CFBD keeps no weekly history for them), so earlier weeks see
            later results. Elo and Open SRS use only games played by then.
          </p>
        )}
        {psi.partialPower.length > 0 && (
          <p className="mt-1">
            Power from fewer models (a model doesn&apos;t rate them):{" "}
            {psi.partialPower.map((id) => `${teamInfo(teams, id).name} (no ${row.get(id)!.power.missing.map((m) => PANEL_LABELS[m]).join(", ")})`).join("; ")}.
          </p>
        )}
      </section>

      {/* Bracket */}
      <section className={`transition-opacity ${stale ? "opacity-60" : ""}`}>
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
          <h2 className="font-display text-2xl font-semibold">The bracket</h2>
          <p className="text-sm text-muted">
            {config.fieldSize} teams, seeded straight from PSI{byes ? `; seeds 1–${byes} get byes` : ""}. Round 1{byes ? " and round 2 are" : " is"} on campus; neutral sites from the quarterfinals on.
          </p>
        </div>
        {!bracket ? (
          <Card className="p-4 text-sm text-muted">
            Only {fieldCount} teams are rated with these settings, not enough for a {config.fieldSize}-team field. Check more panel models.
          </Card>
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
                        <p className="text-[11px] font-medium text-muted">
                          Round 2{"seed" in a ? ` · campus of seed ${a.seed}` : ""}
                        </p>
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

      {/* Bubble and bids */}
      <section className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-2xl font-semibold">The bubble</h2>
          <p className="mb-3 text-sm text-muted">
            Last {BUBBLE_SIZE} at-large teams in and first {BUBBLE_SIZE} out.
          </p>
          <Card className="grid gap-6 p-4 sm:grid-cols-2">
            {(
              [
                ["Last 4 in", selection.lastIn],
                ["First 4 out", selection.firstOut],
              ] as const
            ).map(([title, ids]) => (
              <div key={title}>
                <h3 className="mb-1 text-sm font-semibold">{title}</h3>
                <ul className="divide-y divide-line">
                  {ids.map((id) => (
                    <li key={id} className="flex items-center gap-2 py-1.5 text-sm">
                      <span className="w-7 shrink-0 text-right text-xs text-muted tabular-nums">#{row.get(id)?.rank}</span>
                      <span className="min-w-0 flex-1">
                        <TeamName teams={teams} id={id} size={18} onOpen={setOpen} />
                      </span>
                      <span className="tabular-nums text-muted">{fmtPsi(row.get(id)?.psi ?? null)}</span>
                    </li>
                  ))}
                  {ids.length === 0 && <li className="py-1.5 text-sm text-muted">None</li>}
                </ul>
              </div>
            ))}
          </Card>
        </div>
        <div>
          <h2 className="font-display text-2xl font-semibold">Bids and champions</h2>
          <p className="mb-3 text-sm text-muted">
            The {config.championBids} highest-PSI conference champions are guaranteed a spot (entry, not seeding). Champion = title game winner, else best conference record
            with PSI breaking ties. Independents can&apos;t earn a champion bid.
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
                    <span className="text-xs text-muted tabular-nums">PSI #{row.get(c.teamId)?.rank ?? "—"}</span>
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

      {/* Table */}
      <section className="mt-8">
        <h2 className="font-display text-2xl font-semibold">PSI ranking</h2>
        <p className="mb-3 text-sm text-muted">
          Tap a header to sort, a team for its schedule. <span className="rounded bg-up/10 px-1 text-ink">Highlighted</span> rows are in the field. SOR = the chance the benchmark
          team would match the team&apos;s wins against its schedule (lower is better).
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
                  {th("psi", "PSI", { title: "w_r · résumé z + w_p · power z" })}
                  {th("resumeZ", "Rés z", { title: "Résumé z: z-score of −log10(SOR)" })}
                  {th("resumeRank", "Rés #")}
                  {th("sor", "SOR", { title: "P(benchmark wins ≥ this team's wins)" })}
                  {th("powerZ", "Pow z", { title: "Median z across the panel" })}
                  {th("powerRank", "Pow #")}
                  {psi.models.map((m) => th(`m:${m}`, PANEL_LABELS[m], { title: `${PANEL_LABELS[m]} rank` }))}
                  {th("champ", "Champ", { left: true })}
                  {th("status", "Status", { left: true })}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => {
                  const seed = selection.seed.get(r.teamId);
                  const isChamp = selection.champions.some((c) => c.teamId === r.teamId);
                  const st = status(r.teamId);
                  return (
                    <tr key={r.teamId} className={`text-right ${seed !== undefined ? "bg-up/[0.06]" : ""}`}>
                      <td className="px-2 py-1.5 text-muted">{r.rank ?? "—"}</td>
                      <td className={`sticky left-0 z-10 max-w-44 px-2 py-1.5 text-left ${seed !== undefined ? "bg-[color-mix(in_srgb,var(--up)_6%,var(--surface))]" : "bg-surface"}`}>
                        <TeamName teams={teams} id={r.teamId} size={18} onOpen={setOpen} />
                      </td>
                      <td className="px-2 py-1.5 text-left whitespace-nowrap text-muted">{short(selection.conference.get(r.teamId))}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        {r.wins}-{r.losses}
                        {r.ties ? `-${r.ties}` : ""}
                      </td>
                      <td className="px-2 py-1.5 font-semibold">{fmtPsi(r.psi)}</td>
                      <td className="px-2 py-1.5">{fmtZ(r.resumeZ)}</td>
                      <td className="px-2 py-1.5 text-muted">{r.resumeRank ?? "—"}</td>
                      <td className="px-2 py-1.5">{fmtSor(r.sor)}</td>
                      <td className="px-2 py-1.5">{fmtZ(r.power.powerZ)}</td>
                      <td className="px-2 py-1.5 text-muted">
                        {r.powerRank ?? "—"}
                        {r.power.missing.length > 0 && (
                          <span className="ml-0.5 text-down" title={`Not rated by ${r.power.missing.map((m) => PANEL_LABELS[m]).join(", ")}`}>
                            *
                          </span>
                        )}
                      </td>
                      {psi.models.map((m) => (
                        <td key={m} className="px-2 py-1.5 text-muted">
                          {r.modelRanks[m] ?? "—"}
                        </td>
                      ))}
                      <td className="px-2 py-1.5 text-left">
                        {selection.championBids.has(r.teamId) ? <Chip className={CHAMP_CHIP}>Champ bid</Chip> : isChamp ? <Chip className="border-line text-muted">Champ</Chip> : null}
                      </td>
                      <td className="px-2 py-1.5 text-left whitespace-nowrap">
                        <span className={`text-xs font-semibold ${st === "out" ? "text-muted" : "text-up"}`}>
                          {st === "out" ? "Out" : `${seed} · ${st === "bye" ? "Bye" : st === "host R1" ? "Host R1" : "Road R1"}`}
                        </span>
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

      {/* Methodology */}
      <section className="mt-8 max-w-2xl text-sm text-muted">
        <h2 className="mb-2 font-display text-2xl font-semibold text-ink">How PSI works</h2>
        <p className="mb-2">
          No committee and no judgment calls: every step is a published formula using CollegeFootballData.com data. Only regular-season games count (conference title games
          included; bowls and the CFP never), and only games played by the selected week.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink">Power ({Math.round((1 - PSI_DEFAULTS.resumeWeight) * 100)}% by default).</strong> Each computer rating in the panel (SP+, FPI, Elo,
            CFBD SRS, our Open SRS, and CFBD&apos;s CORE when stored) is turned into a z-score across FBS teams for that week. A team&apos;s power score is the{" "}
            <em>median</em> of its z-scores, so no single model can carry it. At least {PSI_DEFAULTS.minModels} models are required.
          </li>
          <li>
            <strong className="text-ink">Open SRS</strong>, our own transparent rating: every completed regular-season game with at least one FBS team, all FCS teams pooled
            into one &ldquo;FCS&rdquo; team, each margin capped at ±{PSI_DEFAULTS.marginCap}. It solves margin = home rating − away rating + home field (zero at neutral sites)
            for every rating and one home-field value at once by least squares, with a tiny ridge penalty ({PSI_DEFAULTS.ridge}) so the answer is unique, then shifts FBS
            ratings to average 0.
          </li>
          <li>
            <strong className="text-ink">Résumé ({Math.round(PSI_DEFAULTS.resumeWeight * 100)}% by default): strength of record.</strong> Wins and losses only; margin never
            counts. Power scores are put on Open SRS&apos;s points scale, and the benchmark is the {BENCH}-best FBS team, the last team in a 24-team field. For each game, we find the
            chance the benchmark would have won it at the same site: Φ((benchmark − opponent ± home field) ÷ {PSI_DEFAULTS.sorSd}). FCS opponents use Open SRS&apos;s FCS
            rating. Adding those chances up exactly (a Poisson-binomial distribution) gives the SOR value: the chance the benchmark wins at least as many games as the team
            did. Lower is more impressive. The résumé score is the z-score of −log10 of it.
          </li>
          <li>
            <strong className="text-ink">PSI</strong> = {Math.round(PSI_DEFAULTS.resumeWeight * 100)}% résumé z + {Math.round((1 - PSI_DEFAULTS.resumeWeight) * 100)}% power
            z. Z-scores keep how far apart teams are, not just their order. Ties go to the better SOR
            value, then head-to-head, then CFBD team id.
          </li>
          <li>
            <strong className="text-ink">Selection.</strong> The {PSI_DEFAULTS.championBids} highest-PSI conference champions are in; the rest of the{" "}
            {PSI_DEFAULTS.fieldSize} spots go to the highest PSI left. Seeds come straight from PSI. Conferences with fewer than 8 FBS teams count as independents.
          </li>
          <li>
            <strong className="text-ink">Bracket.</strong> Seeds 1–8 get byes; round 1 (9 v 24 … 16 v 17) and round 2 are at the higher seed&apos;s campus, then neutral
            quarterfinals, semifinals and final, never reseeded. If a round-1 game pairs two teams from one conference, the visitor swaps with the nearest seed from 17–24
            (up to 3 seeds away, moving down first) that creates no new same-conference game. The swapped team plays in its new slot&apos;s path.
          </li>
          <li>
            SP+, FPI, SRS and CORE come from CFBD as season-level values: the current season uses weekly snapshots we&apos;ve saved, and past seasons use end-of-season
            values. This is a what-if, separate from{" "}
            <Link href="/rankings" className="underline">
              our rankings
            </Link>
            ; see the{" "}
            <Link href="/methodology" className="underline">
              methodology
            </Link>
            .
          </li>
        </ul>
      </section>

      {open !== null && openRow && <TeamDialog row={openRow} games={psi.games.get(open) ?? []} teams={teams} benchmark={psi.benchmark} onClose={() => setOpen(null)} />}
    </>
  );
}
