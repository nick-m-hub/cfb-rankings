"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { PANEL_LABELS, type PanelModel } from "@/lib/playoff-models/psi/config";
import { modelHref } from "@/lib/playoff-models/registry";
import { drawnSlots } from "@/lib/playoff-models/shared/bracket";
import type { ChampionBy } from "@/lib/playoff-models/shared/select";
import { armyNavyDate } from "@/lib/playoff-models/wab/army-navy";
import { BRACKET_SIZE, BYES, FIELD_SIZES, PANEL, TABLE_PREVIEW, WAB_DEFAULTS, type WabConfig } from "@/lib/playoff-models/wab/config";
import type { WabPageData } from "@/lib/playoff-models/wab/data";
import type { WabCredit } from "@/lib/playoff-models/wab/load";
import { runWabPlayoff, type WabRow } from "@/lib/playoff-models/wab/run";
import { PlayoffBracket, type BracketTeam } from "./PlayoffBracket";
import { TeamLogo } from "./TeamLogo";
import { Button, Card, Select, Toggle } from "./ui";

const BASE = modelHref("wab");

const CONF_SHORT: Record<string, string> = {
  "American Athletic": "American",
  "Conference USA": "C-USA",
  "Mid-American": "MAC",
};
const short = (c: string | null | undefined) => (c == null ? "Independent" : CONF_SHORT[c] ?? c);
const BY_LABEL: Record<ChampionBy, string> = { "title game": "won title game", record: "best conf. record", leader: "leads conference", override: "override" };
const list = (names: string[]) => new Intl.ListFormat("en-US").format(names);
const signed = (v: number | null) => (v === null ? "—" : `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(2)}`);

type Teams = WabPageData["teams"];
const teamInfo = (teams: Teams, id: number) => teams[id] ?? { name: `Team ${id}`, cfbdId: null, color: null };

const CHAMP_CHIP = "border-up/40 bg-up/10 text-up";
const PLAY_IN_CHIP = "border-accent/40 bg-accent/10 text-ink";

function Chip({ className = "", children, title }: { className?: string; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap ${className}`}>
      {children}
    </span>
  );
}

function TeamName({ teams, id, size = 18, onOpen }: { teams: Teams; id: number; size?: number; onOpen: (id: number) => void }) {
  const t = teamInfo(teams, id);
  return (
    <button type="button" onClick={() => onOpen(id)} aria-haspopup="dialog" aria-label={`${t.name}: wins above bubble by game`} className="flex min-w-0 items-center gap-2 text-left hover:underline">
      <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={size} />
      <span className="truncate font-medium">{t.name}</span>
    </button>
  );
}

/** Two or more exclusive choices side by side. */
function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            className={`rounded-md px-3 py-1 font-medium transition ${o.value === value ? "bg-ink text-bg" : "text-muted hover:text-ink"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function TeamDialog({ row, credits, teams, fbs, onClose }: { row: WabRow; credits: WabCredit[]; teams: Teams; fbs: ReadonlySet<number>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const t = teamInfo(teams, row.teamId);
  const expected = credits.reduce((s, c) => s + c[5], 0);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-label={`${t.name} wins above bubble`}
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
              {row.wins}-{row.losses} · WAB {signed(row.wab)} (#{row.wabRank}) · power #{row.powerRank ?? "—"}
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
                <th className="px-1.5 py-1.5 font-medium" title="Chance a bubble team wins this game at this site">Bubble wins</th>
                <th className="py-1.5 pl-1.5 font-medium" title="Result (1 or 0) minus the bubble team's chance">WAB</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {credits.map(([week, opp, site, pf, pa, p], i) => (
                <tr key={i} className="text-right">
                  <td className="py-1.5 pr-2 text-left">{week}</td>
                  <td className="py-1.5 pr-2 text-left whitespace-nowrap">
                    <span className="text-muted">{site === 1 ? "vs" : site === -1 ? "at" : "N"}</span> {teamInfo(teams, opp).name}
                    {!fbs.has(opp) && <span className="text-muted"> (FCS)</span>}
                  </td>
                  <td className="py-1.5 pr-2 text-left whitespace-nowrap">
                    <span className={pf > pa ? "text-up" : "text-down"}>{pf > pa ? "W" : "L"}</span> {pf}–{pa}
                  </td>
                  <td className="px-1.5 py-1.5">{Math.round(p * 100)}%</td>
                  <td className={`py-1.5 pl-1.5 font-medium ${pf > pa ? "text-up" : "text-down"}`}>{signed((pf > pa ? 1 : 0) - p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">
          A bubble team would expect {expected.toFixed(1)} wins against this schedule. {t.name} won {row.wins}, so its WAB is {signed(row.wab)}. The margin of its own games never
          counts.
        </p>
      </Card>
    </dialog>
  );
}

type SortKey = "wabRank" | "team" | "conf" | "record" | "powerRank" | `m:${PanelModel}` | "committee" | "seed";

export function WabPlayoff({ data }: { data: WabPageData }) {
  const router = useRouter();
  const [config, setConfig] = useState<WabConfig>(WAB_DEFAULTS);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "wabRank", asc: true });
  const deferred = useDeferredValue(config);
  const stale = deferred !== config;

  const inputs = useMemo(() => {
    const num = (o: Record<number, number>) => new Map(Object.entries(o).map(([id, v]) => [Number(id), v]));
    return {
      wab: num(data.wab),
      ratings: new Map(Object.entries(data.ratings).map(([m, r]) => [m as PanelModel, num(r)])),
      fbsIds: new Set(data.fbs.map(([id]) => id)),
    };
  }, [data]);
  const out = useMemo(
    () => runWabPlayoff({ games: data.games, fbs: data.fbs, week: data.week, lastRegularWeek: data.lastRegularWeek, wab: inputs.wab, ratings: inputs.ratings, config: deferred, overrides: data.overrides }),
    [data, inputs, deferred],
  );
  const { selection, lines, playIn, bracket, power, rows } = out;
  const { teams } = data;
  const name = (id: number) => teamInfo(teams, id).name;
  const row = useMemo(() => new Map(rows.map((r) => [r.teamId, r])), [rows]);
  const seedOf = useMemo(() => new Map(lines.flatMap((ids, i) => ids.map((id): [number, number] => [id, i + 1]))), [lines]);
  const inPlayIn = new Set(playIn.flatMap((g) => [g.host, g.visitor]));
  const conferences = selection.champions.length;
  const hasCommittee = Object.keys(data.committee).length > 0;
  const playInDay = armyNavyDate(data.season).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const academies = data.armyNavy.filter((id) => inPlayIn.has(id));
  const playInChampions = [...inPlayIn].filter((id) => selection.championBids.has(id));
  const lastWeek = data.weeks[data.weeks.length - 1];
  const custom = JSON.stringify(config) !== JSON.stringify(WAB_DEFAULTS);
  const set = <K extends keyof WabConfig>(k: K, v: WabConfig[K]) => setConfig((c) => ({ ...c, [k]: v }));

  const bracketTeam = (seed: number): BracketTeam | undefined => {
    const ids = lines[seed - 1];
    if (!ids) return undefined;
    if (ids.length === 2) {
      return {
        id: ids[0],
        name: ids.map(name).join(" / "),
        cfbdId: null,
        color: null,
        title: `Play-in winner: ${name(ids[1])} at ${name(ids[0])}`,
        badge: { label: "PI", title: "Winner of a play-in game", tone: "accent" },
      };
    }
    const id = ids[0];
    const r = row.get(id)!;
    return {
      id,
      ...teamInfo(teams, id),
      title: `${r.wins}-${r.losses} · ${short(selection.conference.get(id))} · power #${r.powerRank ?? "—"} · WAB ${signed(r.wab)} (#${r.wabRank})`,
      badge: selection.championBids.has(id) ? { label: "Champ", title: "Conference champion bid", tone: "up" } : undefined,
    };
  };

  const bids = new Map<string, number>();
  for (const id of selection.field) {
    const c = short(selection.conference.get(id));
    bids.set(c, (bids.get(c) ?? 0) + 1);
  }

  const sortVal = (r: WabRow, key: SortKey): number | string | null => {
    switch (key) {
      case "wabRank":
        return r.wabRank;
      case "team":
        return name(r.teamId);
      case "conf":
        return short(selection.conference.get(r.teamId));
      case "record":
        return r.wins + r.losses ? -(r.wins / (r.wins + r.losses)) : null;
      case "powerRank":
        return r.powerRank;
      case "committee":
        return data.committee[r.teamId] ?? null;
      case "seed":
        return seedOf.get(r.teamId) ?? null;
      default:
        return r.modelRanks[key.slice(2) as PanelModel] ?? null;
    }
  };
  const sorted = [...rows].sort((a, b) => {
    const va = sortVal(a, sort.key);
    const vb = sortVal(b, sort.key);
    if (va === null || vb === null) return va === vb ? a.wabRank - b.wabRank : va === null ? 1 : -1;
    const d = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
    return (sort.asc ? d : -d) || a.wabRank - b.wabRank;
  });
  const shown = showAll ? sorted : sorted.slice(0, TABLE_PREVIEW);
  const th = (k: SortKey, children: React.ReactNode, { className = "", title }: { className?: string; title?: string } = {}) => (
    <th key={k} className={`px-2 py-2 font-medium ${className}`} title={title} aria-sort={sort.key === k ? (sort.asc ? "ascending" : "descending") : undefined}>
      <button type="button" className="hover:text-ink" onClick={() => setSort((s) => ({ key: k, asc: s.key === k ? !s.asc : true }))}>
        {children}
        {sort.key === k && <span aria-hidden>{sort.asc ? " ▲" : " ▼"}</span>}
      </button>
    </th>
  );
  const openRow = open === null ? undefined : row.get(open);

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
              {w === lastWeek ? " (latest)" : ""}
            </option>
          ))}
        </Select>
        <Segmented label="Teams" value={config.fieldSize} options={FIELD_SIZES.map((f) => ({ value: f, label: String(f) }))} onChange={(v) => set("fieldSize", v)} />
      </div>

      <Card className="mb-6 grid gap-x-8 gap-y-4 p-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="flex justify-between gap-2">
            <span>Conference champions guaranteed: {Math.min(config.championBids, conferences)}</span>
            {config.championBids !== WAB_DEFAULTS.championBids && <span className="text-muted">default {WAB_DEFAULTS.championBids}</span>}
          </span>
          <input
            type="range"
            min={0}
            max={conferences}
            step={1}
            value={Math.min(config.championBids, conferences)}
            onChange={(e) => set("championBids", Number(e.target.value))}
            className="mt-1 w-full accent-[var(--accent)]"
            aria-label="Conference champions guaranteed a spot"
          />
          <span className="text-xs text-muted">The best champions by WAB. Others can still get in at-large.</span>
        </label>
        <div className="flex flex-col items-start gap-3">
          <Segmented
            label="Seed by"
            value={config.seedBy}
            options={[
              { value: "median", label: "Median" },
              { value: "mean", label: "Average" },
            ]}
            onChange={(v) => set("seedBy", v)}
          />
          <Toggle checked={config.avoidConference} onChange={(v) => set("avoidConference", v)} label="Avoid early conference games" />
          <Button disabled={!custom} onClick={() => setConfig(WAB_DEFAULTS)}>
            Reset to defaults
          </Button>
        </div>
      </Card>

      <p className="mb-6 text-sm text-muted">
        <strong className="text-ink">Seeding ratings:</strong> {power.models.map((m) => PANEL_LABELS[m]).join(", ")}.
        {data.lookAhead && " Past season: SP+, FPI, CFBD SRS and CORE are end-of-season values in every week, so seeds see later results. WAB, Elo and Open SRS use only games played by then."}
      </p>

      <div className={`transition-opacity ${stale ? "opacity-60" : ""}`}>
        {!bracket ? (
          <Card className="p-4 text-sm text-muted">Only {selection.field.length} teams are rated by this week, so there&apos;s no full bracket yet.</Card>
        ) : (
          <>
            {playIn.length > 0 && (
              <section className="mb-8">
                <h2 className="font-display text-2xl font-semibold">The play-in</h2>
                <p className="mb-3 text-sm text-muted">
                  {playInDay}, Army–Navy day. Four extra teams visit the last four in by WAB. Winners take seeds {BRACKET_SIZE - playIn.length + 1}–{BRACKET_SIZE}.
                </p>
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {playIn.map((g) => (
                    <li key={g.seed}>
                      <Card className="p-3 text-sm">
                        <p className="mb-1 text-xs text-muted">For the {g.seed} seed</p>
                        {[g.visitor, g.host].map((id) => (
                          <div key={id} className="flex items-center gap-2 py-1">
                            <span className="w-4 shrink-0 text-xs text-muted">{id === g.host ? "at" : ""}</span>
                            <span className="min-w-0 flex-1">
                              <TeamName teams={teams} id={id} onOpen={setOpen} />
                            </span>
                            <span className="text-xs text-muted tabular-nums">{signed(row.get(id)!.wab)}</span>
                          </div>
                        ))}
                        {g.sameConference && <p className="mt-1 text-xs text-muted">Conference game, no valid swap</p>}
                      </Card>
                    </li>
                  ))}
                </ul>
                {academies.length > 0 && (
                  <p className="mt-3 text-sm">
                    <strong>Schedule clash:</strong> {list(academies.map(name))} would have a play-in game and Army–Navy on the same day.
                  </p>
                )}
                {playInChampions.length > 0 && (
                  <p className="mt-3 text-sm text-muted">
                    {list(playInChampions.map(name))} earned a champion bid but {playInChampions.length === 1 ? "is" : "are"} low enough by WAB to play in.
                  </p>
                )}
              </section>
            )}
            <section>
              <h2 className="font-display text-2xl font-semibold">The bracket</h2>
              <p className="mb-2 text-sm text-muted">
                Seeded by the {out.config.seedBy === "median" ? "median" : "average"} of the ratings, not by WAB. Seeds 1–{BYES} get byes. Rounds 1 and 2 are on campus; neutral sites from the
                quarterfinals on.
              </p>
              <PlayoffBracket slots={drawnSlots(bracket)} team={bracketTeam} onOpen={setOpen} campusRounds={2} neutralFrom={4} />
            </section>
          </>
        )}

        <section className="mt-8 grid gap-6 lg:grid-cols-2">
          <div>
            <h2 className="font-display text-2xl font-semibold">The bubble</h2>
            <p className="mb-3 text-sm text-muted">Last four at-large teams in and first four out, by WAB.</p>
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
                        <span className="w-7 shrink-0 text-right text-xs text-muted tabular-nums">#{row.get(id)!.wabRank}</span>
                        <span className="min-w-0 flex-1">
                          <TeamName teams={teams} id={id} onOpen={setOpen} />
                        </span>
                        <span className="text-muted tabular-nums">{signed(row.get(id)!.wab)}</span>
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
            <p className="mb-3 text-sm text-muted">Champion = title game winner, else best conference record with WAB breaking ties. Independents can&apos;t earn a champion bid.</p>
            <Card className="p-4 text-sm">
              <p className="mb-2 tabular-nums">
                {[...bids]
                  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                  .map(([c, n]) => `${c} ${n}`)
                  .join(" · ")}
              </p>
              <ul className="divide-y divide-line">
                {[...selection.champions]
                  .sort((a, b) => (row.get(a.teamId)?.wabRank ?? 999) - (row.get(b.teamId)?.wabRank ?? 999))
                  .map((c) => (
                    <li key={c.conference} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                      <span className="w-24 shrink-0 font-semibold">{short(c.conference)}</span>
                      <span className="flex min-w-0 flex-1">
                        <TeamName teams={teams} id={c.teamId} onOpen={setOpen} />
                      </span>
                      <span className="text-xs text-muted">{BY_LABEL[c.by]}</span>
                      <span className="text-xs text-muted tabular-nums">WAB #{row.get(c.teamId)?.wabRank ?? "—"}</span>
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
          <h2 className="font-display text-2xl font-semibold">WAB ranking</h2>
          <p className="mb-3 text-sm text-muted">
            Tap a header to sort, a team for its game-by-game WAB. <span className="rounded bg-up/10 px-1 text-ink">Highlighted</span> rows are in the field.
          </p>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead className="text-xs text-muted">
                  <tr className="border-b border-line text-right">
                    {th("wabRank", "#")}
                    {th("team", "Team", { className: "sticky left-0 z-10 bg-surface text-left" })}
                    {th("conf", "Conf", { className: "text-left" })}
                    {th("record", "Record")}
                    <th className="px-2 py-2 font-medium" title="Wins above bubble">WAB</th>
                    {th("seed", "Seed", { title: "Bracket seed (PI = through the play-in)" })}
                    {th("powerRank", "Power #", { title: "Rank by the seeding score" })}
                    {power.models.map((m) => th(`m:${m}`, PANEL_LABELS[m], { title: `${PANEL_LABELS[m]} rank` }))}
                    {hasCommittee && th("committee", "CFP #", { title: "Committee ranking this week" })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {shown.map((r) => {
                    const seed = seedOf.get(r.teamId);
                    return (
                      <tr key={r.teamId} className={`text-right ${seed !== undefined ? "bg-up/[0.06]" : ""}`}>
                        <td className="px-2 py-1.5 text-muted">{r.wabRank}</td>
                        <td className={`sticky left-0 z-10 max-w-44 px-2 py-1.5 text-left ${seed !== undefined ? "bg-[color-mix(in_srgb,var(--up)_6%,var(--surface))]" : "bg-surface"}`}>
                          <TeamName teams={teams} id={r.teamId} onOpen={setOpen} />
                        </td>
                        <td className="px-2 py-1.5 text-left whitespace-nowrap text-muted">
                          {short(selection.conference.get(r.teamId))}
                          {selection.championBids.has(r.teamId) && <Chip className={`ml-1.5 ${CHAMP_CHIP}`}>Champ bid</Chip>}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {r.wins}-{r.losses}
                        </td>
                        <td className="px-2 py-1.5 font-semibold">{signed(r.wab)}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {inPlayIn.has(r.teamId) && <Chip className={`mr-1 ${PLAY_IN_CHIP}`}>PI</Chip>}
                          {seed ?? <span className="text-muted">—</span>}
                        </td>
                        <td className="px-2 py-1.5">{r.powerRank ?? "—"}</td>
                        {power.models.map((m) => (
                          <td key={m} className="px-2 py-1.5 text-muted">
                            {r.modelRanks[m] ?? "—"}
                          </td>
                        ))}
                        {hasCommittee && <td className="px-2 py-1.5 text-muted">{data.committee[r.teamId] ?? "—"}</td>}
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
      </div>

      <section className="mt-8 max-w-2xl text-sm text-muted">
        <h2 className="mb-2 font-display text-2xl font-semibold text-ink">How it works</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink">Wins above bubble picks the teams.</strong> For each game we find the chance that a bubble team, the 24th-best in FBS, would win it at the
            same site. A win earns 1 minus that chance and a loss costs that chance; WAB is the sum. Beating a great team on the road is worth nearly a full win, and beating a weak
            one is worth almost nothing. This is the same number as the Most Deserving score on{" "}
            <Link href="/rankings" className="underline">
              our rankings
            </Link>
            . The bubble team is the same for {FIELD_SIZES.join(" and ")} teams.
          </li>
          <li>
            <strong className="text-ink">Champions.</strong> The {WAB_DEFAULTS.championBids} best conference champions by WAB are guaranteed a spot, and the rest of the field is the best
            WAB left. Conferences with fewer than 8 FBS teams count as independents.
          </li>
          <li>
            <strong className="text-ink">Computer ratings set the seeds.</strong> Each rating is turned into a z-score across FBS (how far a team is above average), and a team&apos;s seed
            comes from the median, or the average, of its z-scores. At least {PANEL.minModels} ratings are required. A guaranteed spot doesn&apos;t protect a seed.
          </li>
          <li>
            <strong className="text-ink">28 teams.</strong> The bottom eight by WAB play in on Army–Navy day: 21st hosts 28th, 22nd hosts 27th, 23rd hosts 26th and 24th hosts 25th. The
            other 20 teams take seeds 1–20 by the ratings. The four winners take 21–24, placed by the stronger team in each game, so the bracket is set before the play-in.
            A strong team with a thin résumé can go from a bye at 24 teams to the play-in at 28.
          </li>
          <li>
            <strong className="text-ink">Timing.</strong> The field is set after conference title weekend, so the Army–Navy result doesn&apos;t count here (except in 2019 and 2020, when our data
            files it with other games).
          </li>
          <li>
            <strong className="text-ink">Early conference games</strong> are avoided by swapping visitors up to {PANEL.maxSwapDistance} places, in the play-in and round 1. A play-in spot counts as both of
            its possible winners. A moved team keeps its seed.
          </li>
          <li>
            More in the{" "}
            <Link href="/methodology" className="underline">
              methodology
            </Link>
            .
          </li>
        </ul>
      </section>

      {open !== null && openRow && <TeamDialog row={openRow} credits={data.credits[open] ?? []} teams={teams} fbs={inputs.fbsIds} onClose={() => setOpen(null)} />}
    </>
  );
}
