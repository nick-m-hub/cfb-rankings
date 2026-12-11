import { layoutBracket, type LayoutLine, type LayoutSlot } from "@/lib/playoff-models/shared/bracket-layout";
import { TeamLogo } from "./TeamLogo";

/** A drawn single-elimination bracket, shared by every playoff model page. */

export interface BracketTeam {
  id: number;
  name: string;
  cfbdId: number | null;
  color: string | null;
  /** Hover text for the line (record, conference, rating …). */
  title?: string;
  badge?: { label: string; title: string; tone: "up" | "accent" | "muted" };
}

export type BracketSlot = { seed: number } | { host: number; visitor: number; swapped?: boolean; sameConference?: boolean };

const LINE = 26;
const GAP = 12;
const COL = 172;
const GUTTER = 28;

const BADGE_TONE = {
  up: "border-up/40 bg-up/10 text-up",
  accent: "border-accent/40 bg-accent/10 text-ink",
  muted: "border-line text-muted",
};

function columnName(kind: "first" | "round", games: number, index: number, hasFirst: boolean) {
  if (kind === "first") return games === 1 ? "Final" : "First round";
  if (games === 1) return "Final";
  if (games === 2) return "Semifinals";
  if (games === 4) return "Quarterfinals";
  return index === 1 && hasFirst ? "Second round" : `Round of ${games * 2}`;
}

function TeamLine({ seed, team, onOpen, divider }: { seed: number; team: BracketTeam | undefined; onOpen?: (id: number) => void; divider: boolean }) {
  const inner = (
    <>
      <span className="w-5 shrink-0 text-right text-xs font-semibold text-muted tabular-nums">{seed}</span>
      {team ? (
        <>
          <TeamLogo cfbdId={team.cfbdId} name={team.name} color={team.color} size={16} />
          <span className="min-w-0 flex-1 truncate text-left text-[13px] font-medium">{team.name}</span>
          {team.badge && (
            <span title={team.badge.title} className={`shrink-0 rounded-full border px-1 text-[9px] leading-[14px] font-semibold ${BADGE_TONE[team.badge.tone]}`}>
              {team.badge.label}
            </span>
          )}
        </>
      ) : (
        <span className="text-xs text-muted">—</span>
      )}
    </>
  );
  const cls = `flex w-full items-center gap-1.5 px-1.5 ${divider ? "border-t border-line" : ""}`;
  const style = { height: LINE - (divider ? 1 : 0) };
  if (team && onOpen)
    return (
      <button type="button" onClick={() => onOpen(team.id)} title={team.title} aria-haspopup="dialog" className={`${cls} hover:bg-ink/[0.04]`} style={style}>
        {inner}
      </button>
    );
  return (
    <div className={cls} style={style} title={team?.title}>
      {inner}
    </div>
  );
}

function Line({ line, team, onOpen, divider }: { line: LayoutLine; team: (seed: number) => BracketTeam | undefined; onOpen?: (id: number) => void; divider: boolean }) {
  if (line.kind === "team") return <TeamLine seed={line.seed} team={team(line.seed)} onOpen={onOpen} divider={divider} />;
  return (
    <div className={`flex items-center px-2 text-xs text-muted italic ${divider ? "border-t border-line" : ""}`} style={{ height: LINE - (divider ? 1 : 0) }}>
      <span className="truncate">{line.label}</span>
    </div>
  );
}

export function PlayoffBracket({
  slots,
  team,
  onOpen,
  campusRounds = 0,
  neutralFrom,
  columnLabels,
}: {
  /** Round-2 slots in bracket order (consecutive pairs meet). */
  slots: readonly BracketSlot[];
  team: (seed: number) => BracketTeam | undefined;
  onOpen?: (id: number) => void;
  /** Columns played at the higher seed's campus, from the left. */
  campusRounds?: number;
  /** Rounds with this many games or fewer are at neutral sites. */
  neutralFrom?: number;
  /** Column headings, left to right, in place of the defaults (for a bracket that's one region of a larger one). */
  columnLabels?: readonly string[];
}) {
  const layoutSlots: LayoutSlot[] = slots.map((s) => ("seed" in s ? { seed: s.seed } : { host: s.host, visitor: s.visitor }));
  const layout = layoutBracket(layoutSlots, { line: LINE, gap: GAP });
  const hasFirst = layout.columns[0]?.kind === "first";
  const width = layout.columns.length * COL + (layout.columns.length - 1) * GUTTER;
  const x = (col: number) => col * (COL + GUTTER);
  const games = slots.filter((s) => "host" in s);
  const anySwap = games.some((g) => g.swapped);
  const anyClash = games.some((g) => g.sameConference);

  return (
    <div>
      <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        <div style={{ width }} className="mx-auto">
          <div className="relative mb-2 h-9">
            {layout.columns.map((c, i) => {
              const site = i < campusRounds ? "Higher seed hosts" : neutralFrom !== undefined && c.games <= neutralFrom ? "Neutral site" : null;
              return (
                <div key={i} className="absolute top-0" style={{ left: x(i), width: COL }}>
                  <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{columnLabels?.[i] ?? columnName(c.kind, c.games, i, hasFirst)}</p>
                  {site && <p className="text-[11px] text-muted">{site}</p>}
                </div>
              );
            })}
          </div>
          <div className="relative" style={{ height: layout.height }}>
            <svg className="pointer-events-none absolute inset-0 overflow-visible" width={width} height={layout.height} aria-hidden>
              {layout.connectors.map((c, i) => {
                const x1 = x(c.col) + COL;
                const xm = x1 + GUTTER / 2;
                return <path key={i} d={`M${x1} ${c.y1}H${xm}V${c.y2}H${x1 + GUTTER}`} className="fill-none stroke-line" strokeWidth={1.5} />;
              })}
            </svg>
            {layout.boxes.map((b, i) => {
              const g = b.slot !== undefined ? slots[b.slot] : undefined;
              const swapped = g && "host" in g && g.swapped;
              const clash = g && "host" in g && g.sameConference;
              const title = clash ? "Same-conference game: no valid swap" : swapped ? "Moved by the round-1 conference-avoidance rule" : undefined;
              return (
                <div
                  key={i}
                  title={title}
                  className={`absolute overflow-hidden rounded-md border bg-surface ${clash ? "border-down/70" : swapped ? "border-dashed border-accent" : "border-line"}`}
                  style={{ left: x(b.col), top: b.y, width: COL, height: layout.box }}
                >
                  <Line line={b.lines[0]} team={team} onOpen={onOpen} divider={false} />
                  <Line line={b.lines[1]} team={team} onOpen={onOpen} divider />
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {(anySwap || anyClash) && (
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {anySwap && (
            <span>
              <span className="mr-1 inline-block h-2.5 w-4 rounded-sm border border-dashed border-accent align-middle" />
              Teams moved to avoid a first-round conference game (each keeps its seed)
            </span>
          )}
          {anyClash && (
            <span>
              <span className="mr-1 inline-block h-2.5 w-4 rounded-sm border border-down/70 align-middle" />
              Same-conference game, no valid swap
            </span>
          )}
        </p>
      )}
    </div>
  );
}
