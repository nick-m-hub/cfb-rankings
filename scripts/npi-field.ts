// Usage: npm run npi-field -- --season 2025 [--week 15]
// Prints the NPI Playoff ("NCAA Hockey" model) field for a season with default settings. Read-only, no API calls.

import { windowSeasons, type CGame } from "../lib/coefficient/engine";
import { createAdminDb } from "../lib/ingest/db";
import { conferenceOffsets } from "../lib/playoff-models/npi/conference";
import { CONFERENCE_PRIOR } from "../lib/playoff-models/npi/config";
import { regularWeeks, runNpiPlayoff } from "../lib/playoff-models/npi/run";

function arg(name: string): number | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const n = Number(process.argv[i + 1]);
  if (!Number.isInteger(n)) throw new Error(`Usage: npm run npi-field -- --season 2025 [--week 15]`);
  return n;
}

async function paged<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data as T[]));
    if ((data as T[]).length < 1000) return out;
  }
}

const db = createAdminDb();

/** One season's FBS membership and completed games with an FBS team. */
async function loadSeason(season: number): Promise<{ fbs: [number, string | null][]; games: CGame[] }> {
  const members = await paged<{ team_id: number; conference: string | null }>((f, t) =>
    db.from("team_seasons").select("team_id, conference").eq("season", season).eq("division", "fbs").order("team_id").range(f, t),
  );
  const fbs: [number, string | null][] = members.map((r) => [r.team_id, r.conference]);
  const fbsIds = new Set(fbs.map(([id]) => id));
  const rows = await paged<{ week: number; home_team_id: number; away_team_id: number; home_points: number | null; away_points: number | null; postseason: boolean; neutral_site: boolean }>((f, t) =>
    db
      .from("games")
      .select("week, home_team_id, away_team_id, home_points, away_points, postseason, neutral_site")
      .eq("season", season)
      .eq("completed", true)
      .order("id")
      .range(f, t),
  );
  const games: CGame[] = [];
  for (const r of rows) {
    if (r.home_points === null || r.away_points === null) continue;
    if (!fbsIds.has(r.home_team_id) && !fbsIds.has(r.away_team_id)) continue;
    const g: CGame = { s: season, w: r.week, h: r.home_team_id, a: r.away_team_id, hp: r.home_points, ap: r.away_points };
    if (r.postseason) g.post = 1;
    if (r.neutral_site) g.n = 1;
    games.push(g);
  }
  return { fbs, games };
}

async function main() {
  const season = arg("season");
  if (season === undefined) throw new Error("Usage: npm run npi-field -- --season 2025 [--week 15]");
  const { fbs, games } = await loadSeason(season);
  const fbsIds = new Set(fbs.map(([id]) => id));
  // Conference adjustment from the previous seasons (2014 is the first season with games).
  const available = new Set(Array.from({ length: season - 2014 }, (_, i) => 2014 + i));
  const window = windowSeasons(season, available, CONFERENCE_PRIOR.window, CONFERENCE_PRIOR.excludedSeasons);
  const past = await Promise.all(window.map(async (s) => ({ season: s, ...(await loadSeason(s)) })));
  const weeks = regularWeeks(games);
  const last = weeks[weeks.length - 1];
  const week = arg("week") ?? last;
  // Plus this season's regular-season games through the selected week.
  const offsets = conferenceOffsets([...past, { season, fbs, games: games.filter((g) => !g.post && g.w <= week) }], fbs);
  const { data: teamRows, error } = await db.from("teams").select("id, name").in("id", [...fbsIds]);
  if (error) throw new Error(error.message);
  const name = new Map((teamRows as { id: number; name: string }[]).map((t) => [t.id, t.name]));

  const started = performance.now();
  const { selection: s } = runNpiPlayoff({ games, fbs, week, lastRegularWeek: last, conferenceOffsets: offsets.team, log: console.log });
  console.log(`${season} through week ${week} (last regular week ${last}); computed in ${(performance.now() - started).toFixed(0)} ms\n`);

  console.log(`Conference adjustment (points, from ${offsets.seasons.join(", ")} through week ${week}):`);
  for (const [c, v] of [...offsets.conference].filter(([k]) => !/^T\d+$/.test(k)).sort((a, b) => b[1] - a[1])) console.log(`  ${c.padEnd(20)} ${v >= 0 ? "+" : ""}${v.toFixed(1)}`);
  console.log("");

  console.log("Champions:");
  for (const c of s.champions) {
    const row = s.rows.find((r) => r.teamId === c.teamId);
    console.log(`  ${c.conference.padEnd(20)} ${(name.get(c.teamId) ?? c.teamId).toString().padEnd(22)} by ${c.by.padEnd(10)} NPI rank ${row?.rank ?? "—"}${row?.autoBid ? "  AUTO BID" : ""}`);
  }
  console.log("\nField:");
  for (const r of s.field) {
    const tag = r.autoBid ? "AQ" : "  ";
    console.log(`  ${String(r.seed).padStart(2)}. ${(name.get(r.teamId) ?? String(r.teamId)).padEnd(22)} ${tag}  ${r.npi.toFixed(4)}  ${r.wins}-${r.losses}  ${r.conference ?? "Independent"}  (NPI #${r.rank})${r.seed! <= 8 ? "  bye" : ""}`);
  }
  console.log(`\nCut line ${s.cutLine?.toFixed(4)}`);
  console.log("Last in:   " + s.lastIn.map((b) => `${name.get(b.row.teamId)} (${b.gap >= 0 ? "+" : ""}${b.gap.toFixed(4)})`).join(", "));
  console.log("First out: " + s.firstOut.map((b) => `${name.get(b.row.teamId)} (${b.gap.toFixed(4)})`).join(", "));
  console.log("\nFirst round: " + s.bracket.firstRound.map(([h, l]) => `${h} ${name.get(s.field[h - 1]?.teamId)} v ${l} ${name.get(s.field[l - 1]?.teamId)}`).join("; "));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
