"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
  DEFAULT_POINTS,
  FORMATS,
  SCORING_CONFIG,
  TWELVE_TEAM_FROM,
  type CoefficientPoints,
  type FormatConfig,
  type FormatId,
  DEFAULT_FORMAT,
  parseFormat,
} from "@/lib/coefficient/config";
import type { CoefficientData } from "@/lib/coefficient/data";
import { computePlayoff, type FieldTeam, type Standing, type Via } from "@/lib/coefficient/engine";
import { bracketOrder } from "@/lib/playoff-models/npi/select";
import { PlayoffBracket, type BracketTeam } from "./PlayoffBracket";
import { TeamLogo } from "./TeamLogo";
import { Button, Card, Select } from "./ui";

const POINT_LABELS: { key: keyof CoefficientPoints; label: string }[] = [
  { key: "fbsWin", label: "FBS win (other conference or independent)" },
  { key: "fcsWin", label: "Win vs FCS" },
  { key: "upsetBonus", label: "Beat a higher-ranked conference" },
  { key: "bowlWin", label: "Bowl win" },
  { key: "cfpBerth", label: "CFP berth" },
  { key: "cfpWin", label: "CFP win" },
];

const CONF_SHORT: Record<string, string> = {
  "American Athletic": "American",
  "Conference USA": "C-USA",
  "Mid-American": "MAC",
  "Mountain West": "Mountain West",
};
const short = (c: string | null) => (c === null ? "Independent" : CONF_SHORT[c] ?? c);

function viaLabel(via: Via): string {
  switch (via.kind) {
    case "conference":
      return `Conf #${via.rank}`;
    case "performance":
      return "Performance Spot";
    case "independent":
      return "Independent";
    case "champions":
      return "Champions Path";
  }
}

const VIA_BADGE: Record<Via["kind"], { label: string; tone: "up" | "accent" | "muted" } | null> = {
  conference: null,
  performance: { label: "PS", tone: "accent" },
  independent: { label: "Ind", tone: "muted" },
  champions: { label: "CP", tone: "up" },
};

const VIA_STYLE: Record<Via["kind"], string> = {
  conference: "border-line text-muted",
  performance: "border-accent/40 bg-accent/10 text-accent",
  independent: "border-ink/20 bg-ink/[0.05] text-ink",
  champions: "border-up/40 bg-up/10 text-up",
};

function Chip({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${className}`}>{children}</span>;
}

type Teams = CoefficientData["teams"];
const teamInfo = (teams: Teams, id: number) => teams[id] ?? { name: `Team ${id}`, cfbdId: null, color: null };

function TeamName({ teams, id, size = 20 }: { teams: Teams; id: number; size?: number }) {
  const t = teamInfo(teams, id);
  return (
    <span className="flex min-w-0 items-center gap-2">
      <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={size} />
      <span className="truncate font-medium">{t.name}</span>
    </span>
  );
}

function FieldRow({ t, teams, bye = false }: { t: FieldTeam; teams: Teams; bye?: boolean }) {
  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="w-6 shrink-0 text-right font-display text-lg font-semibold tabular-nums">{t.seed}</span>
      <div className="min-w-0 flex-1">
        <TeamName teams={teams} id={t.teamId} />
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="tabular-nums">
            {t.wins}-{t.losses}
          </span>
          <span>{short(t.conference)}</span>
          {t.champion && t.via.kind !== "champions" && <span>· champion</span>}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-1">
        {bye && <Chip className="border-line text-muted">Bye</Chip>}
        <Chip className={VIA_STYLE[t.via.kind]}>{viaLabel(t.via)}</Chip>
      </div>
    </div>
  );
}

function PlayInRow({ s, presumed, teams }: { s: Standing & { conference: string }; presumed: boolean; teams: Teams }) {
  return (
    <div className="flex items-center gap-3 py-1.5">
      <div className="min-w-0 flex-1">
        <TeamName teams={teams} id={s.teamId} />
        <div className="mt-0.5 text-xs text-muted">
          <span className="tabular-nums">
            {s.wins}-{s.losses}
          </span>{" "}
          · {short(s.conference)} champion
        </div>
      </div>
      {presumed && <Chip className={VIA_STYLE.champions}>Presumed winner</Chip>}
    </div>
  );
}

const ordinal = (n: number) => ["", "one", "two", "three", "four", "five", "six", "seven", "eight"][n] ?? String(n);

/** "Champions of the top five conferences, then runners-up of the top three." from the format's bye slots. */
function describeByes(format: FormatConfig): string {
  const champs = format.byeSlots.filter((b) => b.finish === 1).length;
  const runners = format.byeSlots.filter((b) => b.finish === 2).length;
  const parts = [`Champions of the top ${ordinal(champs)} conferences`];
  if (runners) parts.push(`then runners-up of the top ${ordinal(runners)}`);
  return `${parts.join(", ")}.`;
}

function FormatToggle({ value, onChange }: { value: FormatId; onChange: (f: FormatId) => void }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted">Field</span>
      <div role="radiogroup" aria-label="Playoff field size" className="inline-flex rounded-lg border border-line bg-surface p-0.5">
        {(["12", "24"] as const).map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={value === f}
            onClick={() => onChange(f)}
            className={`rounded-md px-3 py-1 font-medium tabular-nums transition ${value === f ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}
          >
            {f} teams
          </button>
        ))}
      </div>
    </div>
  );
}

/** Reads `?format=` from the URL. Render inside Suspense; the fallback should be the default format's view. */
export function CoefficientPlayoffFromUrl(props: { data: CoefficientData; seasons: number[] }) {
  const format = parseFormat(useSearchParams().get("format"));
  return <CoefficientPlayoff {...props} format={format} />;
}

export function CoefficientPlayoff({ data, seasons, format: formatId }: { data: CoefficientData; seasons: number[]; format: FormatId }) {
  const router = useRouter();
  const pathname = usePathname();
  const format = FORMATS[formatId];
  const formatQuery = (f: FormatId) => (f === DEFAULT_FORMAT ? "" : `?format=${f}`);
  const query = formatQuery(formatId);
  const [points, setPoints] = useState<CoefficientPoints>(DEFAULT_POINTS);
  const custom = POINT_LABELS.some(({ key }) => points[key] !== DEFAULT_POINTS[key]);
  const result = useMemo(
    () => computePlayoff(data.dataset, data.season, format, { ...SCORING_CONFIG, points }),
    [data, format, points],
  );
  const team = (id: number) => teamInfo(data.teams, id);
  const { season } = data;

  const fieldIds = new Set(result.field.map((t) => t.teamId));
  const actualIds = new Set(result.actual);
  const newIn = result.field.filter((t) => !actualIds.has(t.teamId));
  const leftOut = result.actual.filter((id) => !fieldIds.has(id));
  const bySeed = new Map(result.field.map((t) => [t.seed, t]));
  const lastCounted = result.window[result.window.length - 1];
  const currentBasis = format.performanceBasis === "currentSeason";
  const skipped = SCORING_CONFIG.excludedSeasons.filter((s) => s > result.window[0] && s < season);
  const visitorOf = new Map(result.firstRound.map(([hi, lo]) => [hi.seed, lo.seed]));
  const drawn = bracketOrder(result.byes + result.firstRound.length).map((k) => (k <= result.byes ? { seed: k } : { host: k, visitor: visitorOf.get(k)! }));
  const bracketTeam = (seed: number): BracketTeam | undefined => {
    const t = bySeed.get(seed);
    if (!t) return undefined;
    const badge = VIA_BADGE[t.via.kind];
    return {
      id: t.teamId,
      ...team(t.teamId),
      title: `${t.wins}-${t.losses} · ${short(t.conference)}${t.champion ? " champion" : ""} · ${viaLabel(t.via)}`,
      badge: badge ? { ...badge, title: viaLabel(t.via) } : undefined,
    };
  };
  // Champions Path teams in the field, and the rest of the pool (the play-in loser is shown in the play-in).
  const cpIn = result.field.filter((t) => t.via.kind === "champions");
  const cpShown = new Set([...cpIn.map((t) => t.teamId), ...(result.playIn ? [result.playIn.a.teamId, result.playIn.b.teamId] : [])]);
  const cpRest = result.championsPath.filter((s) => !cpShown.has(s.teamId));

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Select label="Season" value={season} onChange={(e) => router.push(`/playoff-models/uefa/${e.target.value}${query}`)}>
          {seasons.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <FormatToggle
          value={formatId}
          onChange={(f) => router.replace(`${pathname}${formatQuery(f)}`, { scroll: false })}
        />
        <span className="text-sm text-muted">
          Coefficient from {result.window[0]}–{lastCounted}
          {skipped.length > 0 && ` (skipping ${skipped.join(", ")})`}
          {data.inProgress && ` · projected from results through week ${data.throughWeek}`}
        </span>
      </div>
      {season === 2020 && (
        <p className="-mt-2 mb-5 text-sm text-muted">
          2020 schedules were too uneven to spot conference title games, so every 2020 champion here is the team with the best conference record.
        </p>
      )}

      <section className="mb-6">
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
          <h2 className="font-display text-2xl font-semibold">The bracket</h2>
          <p className="text-sm text-muted">
            {result.field.length} teams. Byes: {describeByes(format).replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())}. First round at the higher seed, never between
            conference mates; no reseeding.
          </p>
        </div>
        <PlayoffBracket slots={drawn} team={bracketTeam} campusRounds={1} />
        {result.swaps.length > 0 && (
          <p className="mt-2 text-xs text-muted">
            {result.swaps.map((s) =>
              s.swapped
                ? `#${s.pair[0]} vs #${s.pair[1]} would have been a conference rematch, so seeds ${s.swapped[0]} and ${s.swapped[1]} swapped. `
                : `#${s.pair[0]} vs #${s.pair[1]} is a conference rematch no swap could fix. `,
            )}
          </p>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-1 font-display text-xl font-semibold">Champions Path</h2>
          <p className="mb-2 text-xs text-muted">
            Champions of conferences without a bid, ranked by record (then coefficient).{" "}
            {format.championsPathPlayIn
              ? "The top two meet in a play-in for the last spot."
              : `The top ${ordinal(format.championsPathSpots)} go straight in; there is no play-in.`}
          </p>
          {format.championsPathPlayIn ? (
            result.playIn ? (
              <div className="divide-y divide-line">
                <PlayInRow teams={data.teams} s={result.playIn.a} presumed />
                <PlayInRow teams={data.teams} s={result.playIn.b} presumed={false} />
              </div>
            ) : (
              <p className="text-sm text-muted">Fewer than two champions without a bid, so no play-in.</p>
            )
          ) : cpIn.length > 0 ? (
            <div className="divide-y divide-line">
              {cpIn.map((t) => (
                <FieldRow key={t.teamId} t={t} teams={data.teams} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">No champions without a bid.</p>
          )}
          {cpRest.length > 0 && (
            <p className="mt-2 text-xs text-muted">
              {format.championsPathPlayIn ? "Also eligible" : "Left out"}:{" "}
              {cpRest.map((s) => `${team(s.teamId).name} (${s.wins}-${s.losses})`).join(", ")}
            </p>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="mb-1 font-display text-xl font-semibold">vs. the actual CFP</h2>
          {result.actual.length === 0 ? (
            <p className="text-sm text-muted">The {season} playoff hasn&apos;t been played yet.</p>
          ) : (
            <>
              <p className="mb-3 text-xs text-muted">
                The real playoff had 4 teams before {TWELVE_TEAM_FROM} and 12 from {TWELVE_TEAM_FROM}, so the real {season} field had{" "}
                {result.actual.length} teams
                {result.field.length > result.actual.length ? ` and at least ${result.field.length - result.actual.length} teams here are new by default` : ""}.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <h3 className="mb-1 text-sm font-semibold text-up">In here, not in the real CFP ({newIn.length})</h3>
                  <ul className="space-y-1 text-sm">
                    {newIn.map((t) => (
                      <li key={t.teamId}>
                        <TeamName teams={data.teams} id={t.teamId} size={18} />
                      </li>
                    ))}
                    {newIn.length === 0 && <li className="text-muted">None</li>}
                  </ul>
                </div>
                <div>
                  <h3 className="mb-1 text-sm font-semibold text-down">In the real CFP, left out here ({leftOut.length})</h3>
                  <ul className="space-y-1 text-sm">
                    {leftOut.map((id) => (
                      <li key={id}>
                        <TeamName teams={data.teams} id={id} size={18} />
                      </li>
                    ))}
                    {leftOut.length === 0 && <li className="text-muted">None</li>}
                  </ul>
                </div>
              </div>
            </>
          )}
        </Card>
      </div>

      {formatId === "24" && (
        <Card className="mt-4 p-4 text-sm">
          <h2 className="mb-2 font-display text-xl font-semibold">How the 24-team format works</h2>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>
              The top seven conferences by coefficient get {format.bidsByRank.join(", ")} bids. Two Performance Spots add one bid each for the two
              conferences with the best non-conference results this season: regular-season coefficient points per member ({DEFAULT_POINTS.fbsWin}{" "}
              per FBS win, +{DEFAULT_POINTS.upsetBonus} for beating a higher-ranked conference). They&apos;re won on the field, so they can change
              week to week{data.inProgress ? ` (projected from games through week ${data.throughWeek})` : ""}; see the &ldquo;{season} so far&rdquo; column below. A conference without a bid that wins one sends its runner-up, and its
              champion still competes in the Champions Path.
            </li>
            <li>
              The best independent gets in only by beating the #{format.bidsByRank.length} conference&apos;s coefficient, and then takes that
              conference&apos;s bid.
            </li>
            <li>
              Champions of every conference without a bid form the Champions Path. The two with the best records go straight in; no play-in.
            </li>
            <li>
              Eight byes: the champions of the top five conferences (seeds 1–5) and the runners-up of the top three (seeds 6–8). Everyone else is
              seeded 9–24 by conference rank, then finish.
            </li>
            <li>
              Eight first-round games, 9 vs 24 through 16 vs 17, never between conference mates. The winners meet the byes in round two (1 plays
              the 16–17 winner, 8 plays the 9–24 winner): five rounds, 23 games.
            </li>
          </ul>
        </Card>
      )}

      <section className="mt-8">
        <h2 className="mb-1 font-display text-2xl font-semibold">Conference coefficients</h2>
        <p className="mb-3 max-w-2xl text-sm text-muted">
          Each season&apos;s score is the conference&apos;s non-conference points divided by its members, using {season} membership, so
          teams that switched conferences bring their history with them.
        </p>
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th className="px-3 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">Conference</th>
                {result.window.map((s) => (
                  <th key={s} className="px-2 py-2 text-right font-medium tabular-nums">
                    {s}
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-medium">Coefficient</th>
                {currentBasis && (
                  <th className="px-3 py-2 text-right font-medium whitespace-nowrap" title="Regular-season non-conference points per member, for the Performance Spots">
                    {season} so far
                  </th>
                )}
                <th className="px-3 py-2 text-right font-medium">Bids</th>
                <th className="px-3 py-2 font-medium">Champion</th>
              </tr>
            </thead>
            <tbody>
              {result.conferences.map((c) => (
                <tr key={c.conference} className="border-b border-line last:border-0">
                  <td className="px-3 py-2 tabular-nums text-muted">{c.rank}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium whitespace-nowrap">{c.conference}</span>
                      {c.performanceSpot && <Chip className={VIA_STYLE.performance}>Performance Spot</Chip>}
                      {c.lostToIndependent && <Chip className="border-line text-muted">Bid to independent</Chip>}
                    </div>
                  </td>
                  {c.seasons.map((s) => (
                    <td
                      key={s.season}
                      className={`px-2 py-2 text-right tabular-nums ${c.performanceSpot && !currentBasis && s.season === lastCounted ? "font-semibold text-accent" : "text-muted"}`}
                    >
                      {s.score.toFixed(2)}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{c.coefficient.toFixed(2)}</td>
                  {currentBasis && (
                    <td className={`px-3 py-2 text-right tabular-nums ${c.performanceSpot ? "font-semibold text-accent" : "text-muted"}`}>
                      {c.seasonScore?.toFixed(2) ?? "–"}
                    </td>
                  )}
                  <td className="px-3 py-2 text-right tabular-nums">{c.bids || "–"}</td>
                  <td className="px-3 py-2">
                    {c.champion !== null && (
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <TeamLogo {...team(c.champion)} size={16} />
                        {team(c.champion).name}
                        <span className="text-xs text-muted">{c.championBy === "title game" ? "title game" : "record"}</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {result.independents.slice(0, 3).map((i) => (
                <tr key={i.teamId} className="border-b border-line bg-ink/[0.02] last:border-0">
                  <td className="px-3 py-2 text-muted">–</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium whitespace-nowrap">{team(i.teamId).name}</span>
                      <Chip className={i.qualifies ? VIA_STYLE.independent : "border-line text-muted"}>{i.qualifies ? "Independent, in" : "Independent"}</Chip>
                    </div>
                  </td>
                  {i.seasons.map((s) => (
                    <td key={s.season} className="px-2 py-2 text-right tabular-nums text-muted" title={`${s.raw} points before scaling`}>
                      {s.scaled.toFixed(2)}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{i.coefficient.toFixed(2)}</td>
                  {currentBasis && <td className="px-3 py-2" />}
                  <td className="px-3 py-2 text-right tabular-nums">{i.qualifies ? 1 : "–"}</td>
                  <td className="px-3 py-2" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">
          Independents (and conferences under {SCORING_CONFIG.minConferenceSize} members) have each season scaled to a typical conference
          team&apos;s number of non-conference games, and those seasons stay scaled when the team joins a conference. The best one gets in only by beating the #{format.bidsByRank.length}{" "}
          conference&apos;s coefficient, and takes that conference&apos;s bid. Top three shown.
        </p>
      </section>

      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-baseline gap-3">
          <h2 className="font-display text-2xl font-semibold">Tweak the points</h2>
          {custom && (
            <Button className="!py-1 text-xs" onClick={() => setPoints(DEFAULT_POINTS)}>
              Reset
            </Button>
          )}
        </div>
        <p className="mb-3 max-w-2xl text-sm text-muted">
          Every season since 2014 is rescored with your values, so coefficients, bids and the field all update.
        </p>
        <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {POINT_LABELS.map(({ key, label }) => (
            <label key={key} className="block text-sm">
              <span className="flex justify-between gap-2">
                <span>{label}</span>
                <span className="font-semibold tabular-nums">{points[key]}</span>
              </span>
              <input
                type="range"
                min={0}
                max={6}
                step={1}
                value={points[key]}
                onChange={(e) => setPoints((p) => ({ ...p, [key]: Number(e.target.value) }))}
                className="mt-1 w-full accent-[var(--accent)]"
              />
            </label>
          ))}
        </div>
      </section>

      <section className="mt-8 max-w-2xl text-sm text-muted">
        <h2 className="mb-2 font-display text-2xl font-semibold text-ink">The rules</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Only games outside a team&apos;s own conference score: {DEFAULT_POINTS.fbsWin} for an FBS win, {DEFAULT_POINTS.fcsWin} for beating FCS,
            +{DEFAULT_POINTS.upsetBonus} for beating a team from a higher-ranked conference, +{DEFAULT_POINTS.bowlWin} for a bowl win. CFP games score
            only {DEFAULT_POINTS.cfpBerth} for the berth and {DEFAULT_POINTS.cfpWin} per win.
          </li>
          <li>
            A season&apos;s coefficient sums the five seasons before it, so every bid is known before kickoff. 2020 doesn&apos;t count: COVID
            cut many schedules to conference games only, so each window reaches back one season further instead (2025 uses 2019 and
            2021–2024), and the 12-team format&apos;s 2021 Performance Spot goes by 2019.
          </li>
          <li>
            Realigned teams bring their history to their new conference. Seasons a team spent as an independent (or in a conference
            under {SCORING_CONFIG.minConferenceSize} members, like the two-team Pac-12 of 2024–25) are scaled to a typical team&apos;s
            number of non-conference games first, so a full independent schedule doesn&apos;t outweigh a conference team&apos;s three or four games.
          </li>
          {formatId === "12" && (
            <>
              <li>
                Bids by rank: {format.bidsByRank.join(", ")}. The Performance Spot adds one for the conference with the best score last season.
              </li>
              <li>Seeds 1–4 are the top four conferences&apos; champions; 5–12 go by conference rank, then finish within the conference.</li>
            </>
          )}
          <li>
            Bids go to the conference champion first (title game winner, else best conference record), then by conference win %,
            head-to-head for two-team ties, and overall win %. Records are regular season only.
          </li>
          <li>
            Data starts in 2014, so the upset bonus begins in 2015 (with a partial ranking until 2019). This is a what-if; see the{" "}
            <Link href="/methodology" className="underline">
              methodology
            </Link>{" "}
            for how the main rankings work.
          </li>
        </ul>
      </section>
    </>
  );
}
