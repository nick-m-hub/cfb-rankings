// Usage: npm run sync-locations [-- --force]
// Writes lib/playoff-models/fcs/locations.json: CFBD team id -> home stadium [latitude, longitude], for every team
// that was FBS since 2014 (newest season wins). Read by the FCS Selection Playoff for round-1 travel distances.
// Team lists come from the disk-cached /teams/fbs responses, so a re-run costs at most one CFBD call (the current
// season, cached after the first run; --force refetches it). Run it when a team joins FBS.

import { writeFile } from "node:fs/promises";
import path from "node:path";
import { createCfbdClient } from "../lib/cfbd/client";
import { createDiskCache } from "../lib/cfbd/disk-cache";

const FIRST_SEASON = 2014;

function currentSeason(now = new Date()) {
  return now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

async function main() {
  const force = process.argv.includes("--force");
  const cached = createCfbdClient({ apiKey: process.env.CFBD_API_KEY ?? "", cache: createDiskCache() });
  const live = createCfbdClient({ apiKey: process.env.CFBD_API_KEY ?? "" });
  const now = currentSeason();
  const out = new Map<number, [number, number]>();
  const missing = new Map<number, string>();
  for (let y = FIRST_SEASON; y <= now; y++) {
    for (const t of await (y === now && force ? live : cached).teamsFbs(y)) {
      const lat = t.location?.latitude;
      const lon = t.location?.longitude;
      if (typeof lat === "number" && typeof lon === "number") {
        out.set(t.id, [Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4]);
        missing.delete(t.id);
      } else if (!out.has(t.id)) missing.set(t.id, t.school);
    }
  }
  const sorted = Object.fromEntries([...out].sort((a, b) => a[0] - b[0]));
  const file = path.join(process.cwd(), "lib/playoff-models/fcs/locations.json");
  await writeFile(file, JSON.stringify(sorted, null, 0).replace(/\],"/g, '],\n"') + "\n");
  console.log(`${out.size} stadiums written to ${path.relative(process.cwd(), file)} (API calls: ${cached.stats.networkCalls + live.stats.networkCalls})`);
  if (missing.size) {
    console.error(`no location: ${[...missing].map(([id, n]) => `${n} (${id})`).join(", ")}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
