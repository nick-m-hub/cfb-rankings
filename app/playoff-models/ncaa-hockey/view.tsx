import { notFound } from "next/navigation";
import { NpiPlayoff } from "@/components/NpiPlayoff";
import { PlayoffModelsTabs } from "@/components/PlayoffModelsTabs";
import { PageHeader } from "@/components/ui";
import { getNpiPageData, getNpiSeasons } from "@/lib/playoff-models/npi/data";

/** `season` omitted = newest season; `week` omitted = that season's latest completed regular-season week. */
export async function NpiView({ season, week }: { season?: number; week?: number }) {
  const seasons = await getNpiSeasons();
  if (seasons.length === 0) return <p>No data yet. Run the backfill.</p>;
  const data = await getNpiPageData(season ?? seasons[0], week ?? null);
  if (!data) notFound();
  return (
    <>
      <PlayoffModelsTabs current="ncaa-hockey" />
      <PageHeader
        title={
          <>
            NPI Playoff <span className="text-muted">·</span> {data.season}
          </>
        }
        dek="A what-if: no committee. A 24-team playoff picked and seeded by a football version of the NPI formula college hockey uses for its NCAA tournament."
      />
      <NpiPlayoff data={data} />
    </>
  );
}
