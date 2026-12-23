"use client";

// The "Real results / Simulated schedule" switch and what comes with it, shared by the promotion pages.

import { useState } from "react";
import type { SwapRange } from "@/lib/promotion/config";
import { parseRun, simulatedShare, type SimSchedule } from "@/lib/promotion/simulate";
import { TeamButton, type Teams } from "./PromotionShared";
import { Button, Card } from "./ui";

export interface Schedule {
  simulated: boolean;
  run: number;
}
export const REAL_RESULTS: Schedule = { simulated: false, run: 1 };

/** What a page calls games inside and outside a team's tier. */
export interface GameLabels {
  inside: string;
  outside: string;
  /** "conference games" */
  games: string;
  /** "Teams play their own conference" */
  own: string;
  /** "Every team keeps the schedule it really played, whatever conference it's in here" */
  real: string;
}

/** `?schedule=simulated&run=2` */
export const parseSchedule = (q: { get(name: string): string | null }): Schedule => ({ simulated: q.get("schedule") === "simulated", run: parseRun(q.get("run")) });

/** The schedule setting, kept in the URL (left out for real results), and every setting as a query string. */
export function useSchedule(initial: Schedule, swaps: number, range: SwapRange) {
  const [{ simulated, run }, setSchedule] = useState(initial);
  function change(next: Schedule) {
    setSchedule(next);
    const url = new URL(window.location.href);
    if (next.simulated) url.searchParams.set("schedule", "simulated");
    else url.searchParams.delete("schedule");
    if (next.simulated && next.run > 1) url.searchParams.set("run", String(next.run));
    else url.searchParams.delete("run");
    window.history.replaceState(null, "", url);
  }
  const params = new URLSearchParams();
  if (swaps !== range.default) params.set("swaps", String(swaps));
  if (simulated) params.set("schedule", "simulated");
  if (simulated && run > 1) params.set("run", String(run));
  return { simulated, run, change, query: params.size ? `?${params}` : "" };
}

export function NotSimulated({ season }: { season: number }) {
  return (
    <Card className="p-5">
      <h2 className="font-display text-2xl font-semibold">{season} isn&apos;t simulated yet</h2>
      <p className="mt-2 max-w-2xl text-sm text-muted">Schedules are simulated after the regular season ends. Until then, pick an earlier season or switch to real results.</p>
    </Card>
  );
}

export function ScheduleControls({ simulated, run, season, schedule, labels, onChange }: Schedule & { season: number; schedule?: SimSchedule; labels: GameLabels; onChange: (next: Schedule) => void }) {
  return (
    <Card className="mb-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span id="schedule-label" className="text-muted">Games</span>
          <div role="group" aria-labelledby="schedule-label" className="inline-flex rounded-lg border border-line bg-surface p-0.5">
            {[false, true].map((v) => (
              <button
                key={String(v)}
                type="button"
                aria-pressed={simulated === v}
                onClick={() => onChange({ simulated: v, run })}
                className={`rounded-md px-3 py-1 font-medium transition ${simulated === v ? "bg-ink text-bg" : "text-muted hover:text-ink"}`}
              >
                {v ? "Simulated schedule" : "Real results"}
              </button>
            ))}
          </div>
        </div>
        {simulated && (
          <div className="flex items-center gap-3">
            <Button onClick={() => onChange({ simulated: true, run: run + 1 })}>Simulate again</Button>
            <span className="text-muted tabular-nums" aria-live="polite">History #{run}</span>
          </div>
        )}
      </div>
      <p className="mt-3 text-xs text-muted">
        {simulated
          ? `Teams play ${labels.own} in this what-if. Real results are kept where two teams really met.${schedule ? ` In ${season}, ${Math.round(simulatedShare(schedule) * 100)}% of ${labels.games} here are simulated.` : ""}`
          : `Every team keeps the schedule it really played, ${labels.real}.`}
      </p>
    </Card>
  );
}

export function TeamSchedule({ id, season, schedule, teams, labels, onOpen }: { id: number; season: number; schedule: SimSchedule; teams: Teams; labels: GameLabels; onOpen: (id: number) => void }) {
  const games = schedule.games.filter((g) => g.home === id || g.away === id).sort((a, b) => Number(b.conference) - Number(a.conference));
  const fcs = schedule.fcs.filter(([team]) => team === id);
  const result = (won: boolean) => <span className={`font-semibold ${won ? "text-up" : "text-down"}`}>{won ? "W" : "L"}</span>;
  return (
    <section aria-labelledby="schedule" className="mt-5">
      <h3 id="schedule" className="mb-1 text-sm font-semibold">{season} schedule in this history</h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th scope="col" className="py-1.5 font-medium">Opponent</th>
            <th scope="col" className="py-1.5 font-medium">Game</th>
            <th scope="col" className="py-1.5 text-right font-medium">Result</th>
          </tr>
        </thead>
        <tbody>
          {games.map((g) => {
            const home = g.home === id;
            const won = home === g.homeWon;
            const score = g.score && (home ? g.score : [g.score[1], g.score[0]]);
            return (
              <tr key={`${g.home}-${g.away}`} className="border-b border-line/60 tabular-nums">
                <td className="py-1">
                  <span className="flex items-center gap-1.5">
                    <span className="w-5 shrink-0 text-xs text-muted">{g.neutral ? "vs" : home ? "vs" : "at"}</span>
                    <TeamButton teams={teams} id={home ? g.away : g.home} onOpen={onOpen} size={18} />
                  </span>
                </td>
                <td className="py-1 text-xs text-muted">{g.conference ? labels.inside : labels.outside}</td>
                <td className="py-1 text-right whitespace-nowrap">
                  {result(won)} {score ? score.join("-") : <span className="text-xs text-muted italic">simulated</span>}
                </td>
              </tr>
            );
          })}
          {fcs.map(([, pf, pa], i) => (
            <tr key={`fcs-${i}`} className="border-b border-line/60 tabular-nums">
              <td className="py-1 pl-[26px]">FCS opponent</td>
              <td className="py-1 text-xs text-muted">{labels.outside}</td>
              <td className="py-1 text-right">{result(pf > pa)} {pf}-{pa}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
