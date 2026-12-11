"use client";

// The homepage's rankings teaser: the blend slider and the top 10, linking to /rankings at the same blend.

import Link from "next/link";
import { useMemo, useState } from "react";
import { TeamLogo } from "@/components/TeamLogo";
import { blendLabel, rankTeams, type TeamInput } from "@/lib/rankings/rank";

const SHOWN = 10;
const DEFAULT_BLEND = 50;

export function HomeRankings({ season, week, teams }: { season: number; week: number; teams: TeamInput[] }) {
  const [blend, setBlend] = useState(DEFAULT_BLEND);
  const top = useMemo(() => rankTeams(teams, blend).slice(0, SHOWN), [teams, blend]);
  const href = blend === DEFAULT_BLEND ? "/rankings" : `/rankings?blend=${blend}`;
  return (
    <section aria-labelledby="home-rankings" className="mt-10 border-t border-line pt-6">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="home-rankings" className="font-display text-2xl font-semibold">
          Our rankings
        </h2>
        <Link href={href} className="text-sm font-medium text-accent hover:underline">
          Full top 25 <span aria-hidden>→</span>
        </Link>
      </div>
      <p className="mt-1 text-sm text-muted">
        {season}, week {week}. Slide between the most deserving teams and the best teams.
      </p>
      <div className="mt-4 grid grid-cols-[auto_1fr_auto] items-center gap-3 text-xs font-semibold">
        <span>Most deserving</span>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={blend}
          onChange={(e) => setBlend(Number(e.target.value))}
          aria-label="Blend between most deserving (0) and best team (100)"
          className="blend w-full"
          style={{ "--fill": `${blend}%` } as React.CSSProperties}
        />
        <span>Best team</span>
      </div>
      <p className="mt-1 text-center text-xs font-medium text-accent">{blendLabel(blend)}</p>
      <ol className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {top.map((t) => (
          <li key={t.id} className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
            <span className="w-5 text-right tabular-nums text-muted">{t.rank}</span>
            <TeamLogo cfbdId={t.cfbdId} name={t.name} color={t.color} size={22} />
            <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
            <span className="tabular-nums text-xs text-muted">
              {t.wins}-{t.losses}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
