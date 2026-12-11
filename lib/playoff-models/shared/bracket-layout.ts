// Pixel layout for a drawn single-elimination bracket (every playoff model page). Pure.
//
// Input: the round-2 slots in bracket order (consecutive pairs meet, then winners of consecutive games, …), each a
// bye seed or a first-round game. Output: columns left to right (first round if there is one, then each later
// round), boxes with absolute positions, and elbow connectors from each box to the line its winner fills.
//
// First-round games sit beside the round-2 game they feed, lined up with the line their winner takes, so a
// bracket with byes (24 teams, 8 byes) is only as tall as its round-2 column.

export type LayoutSlot = { seed: number } | { host: number; visitor: number };

export type LayoutLine = { kind: "team"; seed: number } | { kind: "placeholder"; label: string };

export interface LayoutBox {
  col: number;
  /** Top edge, px. */
  y: number;
  lines: [LayoutLine, LayoutLine];
  /** Index into the input slots for a first-round game. */
  slot?: number;
}

export interface LayoutConnector {
  /** Column of the box the line leaves (it ends at column + 1). */
  col: number;
  y1: number;
  y2: number;
}

export interface LayoutColumn {
  /** "first": the first-round column; otherwise a round with `games` games. */
  kind: "first" | "round";
  games: number;
}

export interface BracketDims {
  line: number;
  gap: number;
}

export interface BracketLayout {
  columns: LayoutColumn[];
  boxes: LayoutBox[];
  connectors: LayoutConnector[];
  height: number;
  /** Box height (two lines plus a 1px border top and bottom). */
  box: number;
}

export const DEFAULT_DIMS: BracketDims = { line: 26, gap: 12 };

const isGame = (s: LayoutSlot): s is { host: number; visitor: number } => "host" in s;
const short = (s: LayoutSlot) => (isGame(s) ? `${s.host}/${s.visitor}` : `${s.seed}`);
const enters = (s: LayoutSlot): LayoutLine => (isGame(s) ? { kind: "placeholder", label: `Winner ${s.host}/${s.visitor}` } : { kind: "team", seed: s.seed });

export function layoutBracket(slots: readonly LayoutSlot[], dims: BracketDims = DEFAULT_DIMS): BracketLayout {
  const n = slots.length;
  if (n < 1 || (n & (n - 1)) !== 0) throw new Error(`bracket needs a power-of-two number of slots, got ${n}`);
  const { line, gap } = dims;
  const box = 2 * line + 2;
  const lineCenter = (top: number, i: 0 | 1) => top + 1 + line * i + line / 2;
  const hasFirst = slots.some(isGame);
  const boxes: LayoutBox[] = [];
  const connectors: LayoutConnector[] = [];
  const columns: LayoutColumn[] = [];

  // A single slot: the first-round game is the final.
  if (n === 1) {
    const s = slots[0];
    if (!isGame(s)) return { columns: [], boxes: [], connectors: [], height: 0, box };
    columns.push({ kind: "first", games: 1 });
    boxes.push({ col: 0, y: 0, lines: [{ kind: "team", seed: s.host }, { kind: "team", seed: s.visitor }], slot: 0 });
    return { columns, boxes, connectors, height: box, box };
  }

  const m = n / 2;
  const pairs = Array.from({ length: m }, (_, j) => [slots[2 * j], slots[2 * j + 1]] as const);
  const gamesIn = pairs.map((p) => p.filter(isGame).length);
  const most = Math.max(...gamesIn);
  // One game per round-2 game, always on the same side: shifting every first-round box the same way never collides.
  const sides = new Set(pairs.flatMap((p, j) => (gamesIn[j] === 1 ? [isGame(p[0]) ? 0 : 1] : [])));
  const unit = most === 2 ? 2 * box + 2 * gap : most === 1 && sides.size > 1 ? box + line + gap : box + gap;

  const r2col = hasFirst ? 1 : 0;
  if (hasFirst) columns.push({ kind: "first", games: slots.filter(isGame).length });
  columns.push({ kind: "round", games: m });

  let centers: number[] = [];
  pairs.forEach(([a, b], j) => {
    const center = j * unit + unit / 2;
    const top = center - box / 2;
    centers.push(center);
    boxes.push({ col: r2col, y: top, lines: [enters(a), enters(b)] });
    [a, b].forEach((s, side) => {
      if (!isGame(s)) return;
      const target = lineCenter(top, side as 0 | 1);
      const c = gamesIn[j] === 2 ? (side === 0 ? j * unit + gap / 2 + box / 2 : j * unit + gap + box + gap / 2 + box / 2) : target;
      boxes.push({ col: 0, y: c - box / 2, lines: [{ kind: "team", seed: s.host }, { kind: "team", seed: s.visitor }], slot: 2 * j + side });
      connectors.push({ col: 0, y1: c, y2: target });
    });
  });

  // Later rounds: each game centred between its two feeders.
  let prev = pairs.map(([a, b]) => `${short(a)} v ${short(b)}`);
  let col = r2col;
  while (centers.length > 1) {
    col++;
    const next: number[] = [];
    for (let k = 0; k < centers.length / 2; k++) {
      const center = (centers[2 * k] + centers[2 * k + 1]) / 2;
      const top = center - box / 2;
      const label = (i: number): LayoutLine => ({ kind: "placeholder", label: col === r2col + 1 ? `Winner ${prev[i]}` : "Winner" });
      boxes.push({ col, y: top, lines: [label(2 * k), label(2 * k + 1)] });
      connectors.push({ col: col - 1, y1: centers[2 * k], y2: lineCenter(top, 0) });
      connectors.push({ col: col - 1, y1: centers[2 * k + 1], y2: lineCenter(top, 1) });
      next.push(center);
    }
    columns.push({ kind: "round", games: next.length });
    centers = next;
    prev = [];
  }

  // Shift so the highest box starts at 0.
  const minY = Math.min(...boxes.map((b) => b.y));
  for (const b of boxes) b.y -= minY;
  for (const c of connectors) {
    c.y1 -= minY;
    c.y2 -= minY;
  }
  const height = Math.max(...boxes.map((b) => b.y + box));
  return { columns, boxes, connectors, height, box };
}
