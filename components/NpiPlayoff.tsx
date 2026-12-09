"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { BUBBLE_SIZE, COMMITTEE_GAP, FORMAT_CHOICES, HOCKEY_FORMAT, NPI_DEFAULTS, NPI_SLIDERS, type NpiConfig, type NpiFormat } from "@/lib/playoff-models/npi/config";
import type { NpiPageData } from "@/lib/playoff-models/npi/data";
import { conferenceAdjustment, type NpiGameRow } from "@/lib/playoff-models/npi/engine";
import { runNpiPlayoff } from "@/lib/playoff-models/npi/run";
import type { BracketSlot, BubbleTeam, ChampionBy, NpiTeamRow } from "@/lib/playoff-models/npi/select";
import { modelHref } from "@/lib/playoff-models/registry";
import { TeamLogo } from "./TeamLogo";
import { Button, Card, Select } from "./ui";

const BASE = modelHref("ncaa-hockey");
const TABLE_PREVIEW = 40;

const CONF_SHORT: Record<string, string> = {
  "American Athletic": "American",
  "Conference USA": "C-USA",
  "Mid-American": "MAC",
};
const short = (c: string | null) => (c === null ? "Independent" : CONF_SHORT[c] ?? c);
/** NPI is computed on 0–1 and shown ×100, like hockey's published NPI. */
const fmtNpi = (v: number) => (v * 100).toFixed(2);
const fmtGap = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(2)}`;
const formatKey = (f: NpiFormat) => `${f.fieldSize}-${f.autoBids}-${f.byes}`;
const formatLabel = (f: NpiFormat) => `${f.fieldSize} teams · ${f.autoBids} auto bids · ${f.byes} byes`;
const BY_LABEL: Record<ChampionBy, string> = { "title game": "won title game", record: "best conf. record", leader: "leads conference", override: "your pick" };

type Teams = NpiPageData["teams"];
const teamInfo = (teams: Teams, id: number) => teams[id] ?? { name: `Team ${id}`, cfbdId: null, color: null };

function Chip({ className = "", children, title }: { className?: string; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${className}`}>
      {children}
    </span>
  );
}
const AQ_CHIP = "border-up/40 bg-up/10 text-up";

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
    <button
      type="button"
      onClick={() => onOpen(id)}
      aria-haspopup="dialog"
      aria-label={`${t.name}: games behind its NPI`}
      className="flex min-w-0 items-center gap-2 text-left hover:underline"
    >
      {inner}
    </button>
  );
}

function SeedRow({ row, teams, onOpen, compact = false }: { row: NpiTeamRow | undefined; teams: Teams; onOpen: (id: number) => void; compact?: boolean }) {
  if (!row) return <p className="py-1 text-sm text-muted">—</p>;
  return (
    <div className={`flex items-center gap-2.5 ${compact ? "py-1" : "py-1.5"}`}>
      <span className={`w-6 shrink-0 text-right font-display font-semibold tabular-nums ${compact ? "text-base" : "text-lg"}`}>{row.seed}</span>
      <div className="min-w-0 flex-1">
        <TeamName teams={teams} id={row.teamId} size={compact ? 18 : 20} onOpen={onOpen} />
        {!compact && (
          <p className="text-xs text-muted tabular-nums">
            {row.wins}-{row.losses} · {short(row.conference)} · NPI {fmtNpi(row.npi)}
          </p>
        )}
      </div>
      {row.autoBid && <Chip className={AQ_CHIP}>AQ</Chip>}
    </div>
  );
}

/** One second-round matchup: two slots, each a bye seed or a first-round game. */
function Slot({ slot, bySeed, teams, onOpen }: { slot: BracketSlot; bySeed: Map<number, NpiTeamRow>; teams: Teams; onOpen: (id: number) => void }) {
  if ("seed" in slot) return <SeedRow row={bySeed.get(slot.seed)} teams={teams} onOpen={onOpen} />;
  const [hi, lo] = slot.game;
  return (
    <div className="my-1 rounded-lg border border-dashed border-line px-2 py-1">
      <p className="text-[11px] font-medium text-muted">
        First round · at #{hi}
      </p>
      <SeedRow row={bySeed.get(hi)} teams={teams} onOpen={onOpen} compact />
      <SeedRow row={bySeed.get(lo)} teams={teams} onOpen={onOpen} compact />
    </div>
  );
}

function BubbleList({ title, items, teams, onOpen }: { title: string; items: BubbleTeam[]; teams: Teams; onOpen: (id: number) => void }) {
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <ul className="divide-y divide-line">
        {items.map((b) => (
          <li key={b.row.teamId} className="flex items-center gap-2 py-1.5 text-sm">
            <span className="w-7 shrink-0 text-right text-xs text-muted tabular-nums">#{b.row.rank}</span>
            <span className="min-w-0 flex-1">
              <TeamName teams={teams} id={b.row.teamId} onOpen={onOpen} />
            </span>
            <span className="tabular-nums text-muted">{fmtNpi(b.row.npi)}</span>
            <span className={`w-14 text-right font-semibold tabular-nums ${b.gap > 0 ? "text-up" : b.gap < 0 ? "text-down" : ""}`}>{fmtGap(b.gap)}</span>
          </li>
        ))}
        {items.length === 0 && <li className="py-1.5 text-sm text-muted">None</li>}
      </ul>
    </div>
  );
}

function TeamDialog({
  row,
  games,
  teams,
  minWins,
  onClose,
}: {
  row: NpiTeamRow;
  games: NpiGameRow[];
  teams: Teams;
  minWins: number;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const t = teamInfo(teams, row.teamId);
  const excluded = games.filter((g) => g.excluded).length;
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-label={`${t.name} NPI games`}
      className="m-auto w-[calc(100%-1rem)] max-w-3xl rounded-xl bg-transparent p-0 text-ink backdrop:bg-black/50"
    >
      <Card className="relative p-4">
        <button
          onClick={() => ref.current?.close()}
          aria-label="Close"
          className="absolute top-3 right-3 rounded-md px-2 py-1 text-lg leading-none text-muted hover:bg-ink/[0.06] hover:text-ink"
        >
          ×
        </button>
        <div className="flex items-center gap-3 pr-8">
          <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={36} />
          <div>
            <h2 className="font-display text-xl font-semibold">{t.name}</h2>
            <p className="text-sm text-muted tabular-nums">
              NPI {fmtNpi(row.npi)} · #{row.rank} · {row.wins}-{row.losses} · {short(row.conference)}
              {row.champion && " champion"}
              {row.seed !== null ? ` · seed ${row.seed}` : " · out"}
            </p>
          </div>
        </div>
        <div className="-mx-4 mt-3 overflow-x-auto px-4">
          <table className="w-full text-sm tabular-nums">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line text-right">
                <th className="py-1.5 pr-2 text-left font-medium">Wk</th>
                <th className="py-1.5 pr-2 text-left font-medium">Opponent</th>
                <th className="py-1.5 pr-2 text-left font-medium">Score</th>
                <th className="px-1.5 py-1.5 font-medium" title="Margin adjusted for home field">Adj</th>
                <th className="px-1.5 py-1.5 font-medium" title="win/loss share × outcome + the rest × (0.5 + 0.5·tanh(adj / scale))">Result</th>
                <th className="px-1.5 py-1.5 font-medium">Opp NPI</th>
                <th className="px-1.5 py-1.5 font-medium" title="Conference adjustment added to the opponent's NPI">Conf</th>
                <th className="px-1.5 py-1.5 font-medium">Value</th>
                <th className="py-1.5 pl-1.5 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {games.map((g, i) => (
                <tr key={i} className={`text-right ${g.excluded ? "text-muted" : ""}`}>
                  <td className="py-1.5 pr-2 text-left">{g.week}</td>
                  <td className="py-1.5 pr-2 text-left whitespace-nowrap">
                    <span className="text-muted">{g.site === "home" ? "vs" : g.site === "away" ? "at" : "N"}</span>{" "}
                    {teamInfo(teams, g.opponent).name}
                    {!g.opponentFbs && <span className="text-muted"> (FCS)</span>}
                  </td>
                  <td className="py-1.5 pr-2 text-left whitespace-nowrap">
                    <span className={g.outcome === "W" ? "text-up" : g.outcome === "L" ? "text-down" : ""}>{g.outcome}</span> {g.pointsFor}–{g.pointsAgainst}
                  </td>
                  <td className="px-1.5 py-1.5">{g.adjMargin > 0 ? `+${g.adjMargin}` : g.adjMargin}</td>
                  <td className="px-1.5 py-1.5">{g.result.toFixed(3)}</td>
                  <td className="px-1.5 py-1.5">{fmtNpi(g.opponentNpi)}</td>
                  <td className="px-1.5 py-1.5 text-muted">{g.conferenceAdj === 0 ? "—" : fmtGap(g.conferenceAdj)}</td>
                  <td className="px-1.5 py-1.5 font-semibold">{fmtNpi(g.value)}</td>
                  <td className="py-1.5 pl-1.5 text-left">
                    {g.excluded && (
                      <Chip className="border-line text-muted" title="This win's value is below the team's NPI, so it doesn't count">
                        Excluded
                      </Chip>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">
          NPI is the average of the counted game values. Value = result and opponent NPI (plus its conference adjustment), weighted.{" "}
          {excluded > 0
            ? `${excluded} win${excluded === 1 ? " was" : "s were"} left out because ${excluded === 1 ? "its value was" : "their values were"} below the team's NPI (a win can't hurt).`
            : "No wins were left out."}
          {minWins > 0 && ` The best ${minWins === 1 ? "win always counts" : `${minWins} wins always count`}, even below the NPI.`}
        </p>
      </Card>
    </dialog>
  );
}

const configChanged = (c: NpiConfig) => NPI_SLIDERS.some(({ key }) => c[key] !== NPI_DEFAULTS[key]);

export function NpiPlayoff({ data }: { data: NpiPageData }) {
  const router = useRouter();
  const [config, setConfig] = useState<NpiConfig>(NPI_DEFAULTS);
  const [format, setFormat] = useState<NpiFormat>(HOCKEY_FORMAT);
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  // Sliders stay responsive: the model reruns on the deferred value.
  const deferredConfig = useDeferredValue(config);
  const lastWeek = data.weeks[data.weeks.length - 1];
  const conferenceOffsets = useMemo(() => new Map(Object.entries(data.conferenceOffsets).map(([id, v]) => [Number(id), v])), [data]);
  const { result, selection } = useMemo(
    () =>
      runNpiPlayoff({ games: data.games, fbs: data.fbs, week: data.week, lastRegularWeek: lastWeek, config: deferredConfig, format, overrides, conferenceOffsets }),
    [data, lastWeek, deferredConfig, format, overrides, conferenceOffsets],
  );
  const { teams, ranks } = data;
  const bySeed = new Map(selection.field.map((r) => [r.seed!, r]));
  const rowOf = new Map(selection.rows.map((r) => [r.teamId, r]));
  const custom = configChanged(config) || formatKey(format) !== formatKey(HOCKEY_FORMAT);
  const rows = showAll ? selection.rows : selection.rows.slice(0, TABLE_PREVIEW);
  const stale = deferredConfig !== config;
  const openRow = open === null ? undefined : rowOf.get(open);
  const matchups: [BracketSlot, BracketSlot][] = [];
  for (let i = 0; i + 1 < selection.bracket.slots.length; i += 2) matchups.push([selection.bracket.slots[i], selection.bracket.slots[i + 1]]);
  const roundName = (n: number) => (n === 2 ? "Final" : n === 4 ? "Semifinals" : n === 8 ? "Quarterfinals" : `Round of ${n}`);
  const outOfField = selection.field.filter((r) => r.autoBid && r.rank > format.fieldSize);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Select label="Season" value={data.season} onChange={(e) => router.push(`${BASE}/${e.target.value}`)}>
          {data.seasons.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <Select label="Through week" value={data.week} onChange={(e) => router.push(`${BASE}/${data.season}/${e.target.value}`)}>
          {data.weeks.map((w) => (
            <option key={w} value={w}>
              {w}
              {w === lastWeek ? " (final)" : ""}
            </option>
          ))}
        </Select>
        <span className="text-sm text-muted">
          Regular season and title games only · {result.passes} passes{result.converged ? "" : ", not converged"}
          {result.frozen && " (excluded wins frozen)"}
        </span>
      </div>

      {/* Bracket */}
      <section className={`transition-opacity ${stale ? "opacity-60" : ""}`}>
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
          <h2 className="font-display text-2xl font-semibold">The bracket</h2>
          <p className="text-sm text-muted">
            {formatLabel(format)}. Seeded strictly by NPI; higher seed hosts the first round; no reseeding.
          </p>
        </div>
        {outOfField.length > 0 && (
          <p className="mb-3 text-sm text-muted">
            In on an automatic bid from outside the top {format.fieldSize}:{" "}
            {outOfField.map((r) => `${teamInfo(teams, r.teamId).name} (NPI #${r.rank})`).join(", ")}.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {matchups.map(([a, b], i) => (
            <Card key={i} className="p-3">
              <p className="mb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">
                {roundName(selection.bracket.slots.length)} · game {i + 1}
                {i % 2 === 1 && matchups.length > 2 && <span className="font-normal normal-case"> · winner meets game {i} winner</span>}
              </p>
              <Slot slot={a} bySeed={bySeed} teams={teams} onOpen={setOpen} />
              <div className="my-1 border-t border-line" />
              <Slot slot={b} bySeed={bySeed} teams={teams} onOpen={setOpen} />
            </Card>
          ))}
        </div>
      </section>

      {/* Bubble */}
      <section className="mt-8">
        <h2 className="font-display text-2xl font-semibold">The bubble</h2>
        <p className="mb-3 text-sm text-muted">
          Last {BUBBLE_SIZE} at-large teams in and first {BUBBLE_SIZE} out, with each team&apos;s NPI gap to the cut line
          {selection.cutLine !== null && <> (the last at-large team, {fmtNpi(selection.cutLine)})</>}.
        </p>
        <Card className="grid gap-6 p-4 sm:grid-cols-2">
          <BubbleList title="Last in" items={selection.lastIn} teams={teams} onOpen={setOpen} />
          <BubbleList title="First out" items={selection.firstOut} teams={teams} onOpen={setOpen} />
        </Card>
      </section>

      {/* Full ranking */}
      <section className="mt-8">
        <h2 className="font-display text-2xl font-semibold">NPI ranking</h2>
        <p className="mb-3 text-sm text-muted">
          Tap a team for every game behind its NPI. Compared with our Most Deserving (résumé) rank, our rankings at the default
          {` ${data.compositeBlend}`} blend, and the CFP committee{data.hasCommittee ? "" : " (no committee ranking this week)"}.{" "}
          <span className="rounded bg-accent/10 px-1 text-ink">Highlighted</span> rows differ from the committee by {COMMITTEE_GAP}+ spots.
        </p>
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className={`w-full text-sm tabular-nums transition-opacity ${stale ? "opacity-60" : ""}`}>
              <thead className="text-xs text-muted">
                <tr className="border-b border-line text-right">
                  <th className="px-2 py-2 font-medium">#</th>
                  <th className="sticky left-0 z-10 bg-surface px-2 py-2 text-left font-medium">Team</th>
                  <th className="px-2 py-2 text-left font-medium">Conf</th>
                  <th className="px-2 py-2 font-medium">Record</th>
                  <th className="px-2 py-2 font-medium">NPI</th>
                  <th className="px-2 py-2 text-left font-medium">Field</th>
                  <th className="px-2 py-2 font-medium" title="Most Deserving (résumé model) rank">Résumé</th>
                  <th className="px-2 py-2 font-medium" title={`Our ranking at blend ${data.compositeBlend}`}>Ours</th>
                  <th className="px-2 py-2 font-medium">CFP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => {
                  const c = ranks[r.teamId];
                  const gap = c?.committee != null ? r.rank - c.committee : null;
                  const flagged = gap !== null && Math.abs(gap) >= COMMITTEE_GAP;
                  const isCut = selection.cutLine !== null && r.npi === selection.cutLine && !r.autoBid;
                  return (
                    <tr key={r.teamId} className={`text-right ${flagged ? "bg-accent/[0.07]" : ""} ${isCut ? "border-b-2 border-b-ink/30" : ""}`}>
                      <td className="px-2 py-1.5 text-muted">{r.rank}</td>
                      <td className={`sticky left-0 z-10 max-w-44 px-2 py-1.5 text-left ${flagged ? "bg-[color-mix(in_srgb,var(--accent)_7%,var(--surface))]" : "bg-surface"}`}>
                        <TeamName teams={teams} id={r.teamId} size={18} onOpen={setOpen} />
                      </td>
                      <td className="px-2 py-1.5 text-left whitespace-nowrap text-muted">{short(r.conference)}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        {r.wins}-{r.losses}
                      </td>
                      <td className="px-2 py-1.5 font-semibold">{fmtNpi(r.npi)}</td>
                      <td className="px-2 py-1.5 text-left whitespace-nowrap">
                        <span className={`text-xs font-semibold ${r.inField ? "text-up" : "text-muted"}`}>{r.inField ? `IN · ${r.seed}` : "OUT"}</span>
                        {r.autoBid && <Chip className={`ml-1.5 ${AQ_CHIP}`}>AQ</Chip>}
                        {r.champion && !r.autoBid && (
                          <Chip className="ml-1.5 border-line text-muted" title="Conference champion without an automatic bid">
                            Champ
                          </Chip>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-muted">{c?.resume ?? "—"}</td>
                      <td className="px-2 py-1.5 text-muted">{c?.composite ?? "—"}</td>
                      <td className="px-2 py-1.5" title={gap !== null ? `NPI ${gap > 0 ? `${gap} spots lower` : gap < 0 ? `${-gap} spots higher` : "same"} than the committee` : undefined}>
                        {c?.committee ?? <span className="text-muted">—</span>}
                        {flagged && <span className={`ml-1 text-xs ${gap! > 0 ? "text-down" : "text-up"}`}>{gap! > 0 ? "▼" : "▲"}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        {selection.rows.length > TABLE_PREVIEW && (
          <Button className="mt-3" onClick={() => setShowAll((s) => !s)}>
            {showAll ? `Show top ${TABLE_PREVIEW}` : `Show all ${selection.rows.length} teams`}
          </Button>
        )}
      </section>

      {/* Champions */}
      <section className="mt-8">
        <div className="mb-1 flex flex-wrap items-baseline gap-3">
          <h2 className="font-display text-2xl font-semibold">Conference champions</h2>
          {Object.keys(overrides).length > 0 && (
            <Button className="!py-1 text-xs" onClick={() => setOverrides({})}>
              Reset champions
            </Button>
          )}
        </div>
        <p className="mb-3 text-sm text-muted">
          The {format.autoBids} champions with the highest NPI get automatic bids. Champion = title game winner, else best conference record
          (NPI breaks ties). Pick a different champion to see what changes.
        </p>
        <Card className="divide-y divide-line">
          {[...selection.champions]
            .sort((a, b) => (rowOf.get(a.teamId)?.rank ?? 999) - (rowOf.get(b.teamId)?.rank ?? 999))
            .map((c) => {
              const row = rowOf.get(c.teamId);
              return (
                <div key={c.conference} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                  <span className="w-32 shrink-0 text-sm font-semibold">{short(c.conference)}</span>
                  <label className="min-w-0 flex-1">
                    <span className="sr-only">{c.conference} champion</span>
                    <select
                      value={c.teamId}
                      onChange={(e) => setOverrides((o) => ({ ...o, [c.conference]: Number(e.target.value) }))}
                      className="w-full max-w-64 rounded-lg border border-line bg-surface px-2 py-1 text-sm font-medium hover:border-muted"
                    >
                      {c.members.map((id) => {
                        const r = rowOf.get(id);
                        return (
                          <option key={id} value={id}>
                            {teamInfo(teams, id).name}
                            {r ? ` (${r.confWins}-${r.confLosses} conf, NPI #${r.rank})` : ""}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <span className="text-xs text-muted">{BY_LABEL[c.by]}</span>
                  <span className="text-xs text-muted tabular-nums">NPI #{row?.rank ?? "—"}</span>
                  {row?.autoBid ? <Chip className={AQ_CHIP}>Auto bid</Chip> : <Chip className="border-line text-muted">{row?.inField ? "At-large" : "Out"}</Chip>}
                </div>
              );
            })}
          {selection.champions.length === 0 && <p className="px-4 py-2 text-sm text-muted">No conferences with enough members.</p>}
        </Card>
      </section>

      {/* Conference adjustment */}
      <section className="mt-8">
        <h2 className="font-display text-2xl font-semibold">Conference adjustment</h2>
        <p className="mt-1 mb-3 max-w-2xl text-sm text-muted">
          How each conference&apos;s current teams did outside their conference in{" "}
          {data.conferenceSeasons.length > 0 ? (
            <>
              {data.conferenceSeasons[0]}–{data.conferenceSeasons[data.conferenceSeasons.length - 1]}
              {data.conferenceSeasons[0] < 2020 && data.conferenceSeasons[data.conferenceSeasons.length - 1] > 2020 ? " (2020 skipped)" : ""} and this season
            </>
          ) : (
            "this season"
          )}{" "}
          through week {data.week}
          {data.conferenceSeasons.length === 0 ? " (no earlier seasons in our data)" : ""}, in points against an average team. Every opponent from that conference counts this much higher or lower
          {config.conferenceWeight === 0 ? " (turned off under Advanced settings)." : "."}
        </p>
        {data.conferenceStrength.length > 0 && (
          <Card className="max-w-md divide-y divide-line">
            {data.conferenceStrength.map((c) => (
              <div key={c.conference} className="flex items-center justify-between gap-3 px-4 py-1.5 text-sm tabular-nums">
                <span className="font-semibold">{short(c.conference)}</span>
                <span>
                  {c.points >= 0 ? "+" : "−"}
                  {Math.abs(c.points).toFixed(1)} pts
                  <span className="ml-3 inline-block w-20 text-right text-muted">{fmtGap(conferenceAdjustment(c.points, config))} NPI</span>
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>

      {/* Advanced */}
      <section className="mt-8">
        <details className="group">
          <summary className="cursor-pointer list-none">
            <span className="font-display text-2xl font-semibold">Advanced settings</span>
            <span className="ml-2 text-sm text-muted group-open:hidden">show</span>
            <span className="ml-2 hidden text-sm text-muted group-open:inline">hide</span>
          </summary>
          <div className="mt-3">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <Select
                label="Format"
                value={formatKey(format)}
                onChange={(e) => setFormat(FORMAT_CHOICES.find((f) => formatKey(f) === e.target.value) ?? HOCKEY_FORMAT)}
              >
                {FORMAT_CHOICES.map((f) => (
                  <option key={formatKey(f)} value={formatKey(f)}>
                    {formatLabel(f)}
                  </option>
                ))}
              </Select>
              <Button
                disabled={!custom}
                onClick={() => {
                  setConfig(NPI_DEFAULTS);
                  setFormat(HOCKEY_FORMAT);
                }}
              >
                Reset to defaults
              </Button>
            </div>
            <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {NPI_SLIDERS.map((s) => (
                <label key={s.key} className="block text-sm">
                  <span className="flex justify-between gap-2">
                    <span>{s.label}</span>
                    <span className="font-semibold tabular-nums">
                      {s.format(config[s.key])}
                      {config[s.key] !== NPI_DEFAULTS[s.key] && <span className="ml-1 font-normal text-muted">(default {s.format(NPI_DEFAULTS[s.key])})</span>}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={config[s.key]}
                    onChange={(e) => setConfig((c) => ({ ...c, [s.key]: Number(e.target.value) }))}
                    className="mt-1 w-full accent-[var(--accent)]"
                  />
                </label>
              ))}
            </div>
          </div>
        </details>
      </section>

      {/* Explainer */}
      <section className="mt-8 max-w-2xl text-sm text-muted">
        <h2 className="mb-2 font-display text-2xl font-semibold text-ink">How this model works</h2>
        <p className="mb-2">
          College hockey picks and seeds its NCAA tournament with a formula, the NPI (NCAA Power Index), not a committee&apos;s judgment. Each
          game is worth a mix of how you did and how good your opponent is, and your NPI is the average. This is a football version of it,
          built only from scores.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink">Result.</strong> Mostly whether you won: {Math.round(NPI_DEFAULTS.winShare * 100)}% of it is the outcome
            (win 1, tie ½, loss 0, as in hockey). The other {Math.round((1 - NPI_DEFAULTS.winShare) * 100)}% is the margin, minus{" "}
            {NPI_DEFAULTS.hfa} points at home or plus {NPI_DEFAULTS.hfa} on the road, through a curve: 0.5 + 0.5 × tanh(adjusted margin ÷{" "}
            {NPI_DEFAULTS.marginScale}), so a {NPI_DEFAULTS.marginScale}-point win is about 0.88 and bigger wins flatten out toward 1. A close win
            always counts well above a loss, a blowout loss is still one loss, and running up the score on a weak team adds little.
          </li>
          <li>
            <strong className="text-ink">Game value</strong> = {Math.round(NPI_DEFAULTS.resultWeight * 100)}% result +{" "}
            {Math.round((1 - NPI_DEFAULTS.resultWeight) * 100)}% the opponent&apos;s NPI. A team&apos;s NPI is the average of its game values
            (shown ×100).
          </li>
          <li>
            <strong className="text-ink">It&apos;s circular, so it iterates.</strong> Everyone starts at 50; each pass rescores every game with
            the last pass&apos;s NPIs, until nothing moves (usually 10–20 passes). FCS opponents count as a fixed {fmtNpi(NPI_DEFAULTS.fcsRating)}{" "}
            and aren&apos;t rated themselves.
          </li>
          <li>
            <strong className="text-ink">Conference adjustment.</strong> One season can&apos;t tell conferences apart: most teams play only 3–4
            games outside their league, so a results-only rating overrates Group of Five teams. Like UEFA&apos;s coefficient, we rate each
            conference from its current members&apos; non-conference results over the previous five seasons (2020 skipped) and this season so
            far, and add that to every
            opponent&apos;s NPI, counted like a result by that many points. Beating an SEC team is worth more than beating a C-USA team with the
            same NPI. It still uses only scores. This season alone isn&apos;t enough (3–4 games per team), so past seasons steady it.
          </li>
          <li>
            <strong className="text-ink">A win can&apos;t hurt.</strong> As in hockey, a win whose value is below your NPI is left out, so
            beating a weak team never lowers your number. Losses always count, and so do your best{" "}
            {NPI_DEFAULTS.minWins} wins (hockey keeps a minimum too: without one, an unbeaten team would count only its
            single best win). In backtests that minimum predicted games slightly better.
          </li>
          <li>
            <strong className="text-ink">Selection.</strong> The {HOCKEY_FORMAT.autoBids} conference champions with the highest NPI get automatic
            bids; the other {HOCKEY_FORMAT.fieldSize - HOCKEY_FORMAT.autoBids} spots go to the highest NPIs left. Independents (and conferences
            under 8 FBS teams) can only get in at-large.
          </li>
          <li>
            <strong className="text-ink">Seeding.</strong> All {HOCKEY_FORMAT.fieldSize} are seeded strictly by NPI, champions included. Seeds 1–
            {HOCKEY_FORMAT.byes} get byes; the first round is 9 v 24, 10 v 23 … 16 v 17 at the higher seed, then a fixed bracket (1 meets the
            16/17 winner, 8 meets the 9/24 winner).
          </li>
          <li>
            <strong className="text-ink">How well it predicts.</strong> Tested on 2014–2025 (each week predicting the next from games
            before it), the default settings pick the winner about 70% of the time. The conference adjustment cut how much it overrates Group
            of Five teams against power-conference teams from about 21 to 13 points of win probability (8 at full strength), but didn&apos;t remove it, so treat
            Group of Five teams near the cut line with some caution. Counting margin more (a lower win/loss share, a larger margin scale)
            predicts games slightly better, about 72%. Like hockey&apos;s NPI, this is a résumé: it rewards winning and who you beat, not
            how much you won by.
          </li>
          <li>
            Only completed regular-season games count (conference title games included, bowls and the CFP never). Week by week, it uses only
            games played by then. Pick past seasons and weeks above, or tune the numbers under Advanced settings. This is a what-if; see the{" "}
            <Link href="/methodology" className="underline">
              methodology
            </Link>{" "}
            for how our rankings work.
          </li>
        </ul>
      </section>

      {open !== null && openRow && (
        <TeamDialog row={openRow} games={result.games.get(open) ?? []} teams={teams} minWins={config.minWins} onClose={() => setOpen(null)} />
      )}
    </>
  );
}
