"use client";

import { useEffect, useRef, useState } from "react";
import type { HistoryRow } from "@/lib/promotion/engine";

const BAND = 54;
const PAD = { left: 34, right: 14, top: 4, bottom: 22 };
const DOT = 4;

interface Props {
  name: string;
  rows: HistoryRow[];
  /** First and last season on the axis, the same for every team so charts compare. */
  from: number;
  to: number;
  /** Tiers the team can play in, top first: one band each. */
  tiers: readonly { name: string; short: string }[];
  /** Teams per tier, per season played. */
  sizes: Map<number, number[]>;
}

/**
 * One team's path through the leagues or conferences: a line over one band each, best finish at the top of each. It breaks where a
 * season is missing (2020, or years outside FBS). The season list under it in the dialog is the text version.
 */
export function TeamHistoryChart({ name, rows, from, to, tiers, sizes }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const bands = tiers.length;
  const plotH = bands * BAND;
  const height = PAD.top + plotH + PAD.bottom;
  const step = (width - PAD.left - PAD.right) / Math.max(1, to - from);
  const x = (season: number) => PAD.left + (season - from) * step;
  // Finishes are spread inside their band with room for the dot at both edges.
  const y = (r: HistoryRow) => {
    const n = sizes.get(r.season)?.[r.division] ?? r.finish;
    return PAD.top + r.division * BAND + 8 + ((r.finish - 1) / Math.max(1, n - 1)) * (BAND - 16);
  };
  const path = rows.map((r, i) => `${i > 0 && rows[i - 1].season === r.season - 1 ? "L" : "M"}${x(r.season).toFixed(1)},${y(r).toFixed(1)}`).join("");
  const every = step < 30 ? 2 : 1;
  const years = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const shown = rows.find((r) => r.season === active) ?? rows[rows.length - 1];

  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const season = from + (e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left) / step;
    setActive(rows.reduce((best, r) => (Math.abs(r.season - season) < Math.abs(best.season - season) ? r : best)).season);
  };

  return (
    <div ref={box}>
      <p className="mb-1 text-xs text-muted tabular-nums">
        <strong className="font-semibold text-ink">{shown.season}</strong>: {tiers[shown.division].name}, finished {shown.finish} of {sizes.get(shown.season)?.[shown.division]} ({shown.wins}-{shown.losses}
        {shown.ties ? `-${shown.ties}` : ""})
      </p>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`${name}'s tier and finish each season, listed below`}
        className="block touch-pan-y"
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
      >
        {Array.from({ length: bands }, (_, d) => (
          <g key={d}>
            <rect x={PAD.left - 6} y={PAD.top + d * BAND} width={width - PAD.left - PAD.right + 12} height={BAND - 2} rx={4} className={d % 2 ? "fill-ink/[0.03]" : "fill-ink/[0.07]"} />
            <text x={0} y={PAD.top + d * BAND + BAND / 2 + 3} className="fill-muted text-[11px] font-medium">
              {tiers[d].short}
            </text>
          </g>
        ))}
        {years.map((s, i) =>
          (years.length - 1 - i) % every === 0 ? (
            <text key={s} x={x(s)} y={height - 6} textAnchor="middle" className="fill-muted text-[11px] tabular-nums">
              ’{String(s).slice(2)}
            </text>
          ) : null,
        )}
        <line x1={x(shown.season)} x2={x(shown.season)} y1={PAD.top} y2={PAD.top + plotH - 2} className="stroke-muted/50" />
        <path d={path} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-accent" />
        {rows.map((r) => (
          <circle key={r.season} cx={x(r.season)} cy={y(r)} r={r.season === shown.season ? DOT + 1.5 : DOT} strokeWidth={2} className="fill-accent stroke-surface" />
        ))}
      </svg>
    </div>
  );
}
