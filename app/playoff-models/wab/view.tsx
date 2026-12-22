import { notFound } from "next/navigation";
import { PlayoffModelsTabs } from "@/components/PlayoffModelsTabs";
import { WabPlayoff } from "@/components/WabPlayoff";
import { PageHeader } from "@/components/ui";
import { getWabPageData, getWabSeasons } from "@/lib/playoff-models/wab/data";

/** `season` omitted = newest season; `week` omitted = the last week before Army–Navy day with enough rating models. */
export async function WabView({ season, week }: { season?: number; week?: number }) {
  const seasons = await getWabSeasons();
  if (seasons.length === 0) return <p>No data yet. Run the backfill.</p>;
  const data = await getWabPageData(season ?? seasons[0], week ?? null);
  if (!data) notFound();
  return (
    <>
      <PlayoffModelsTabs current="wab" />
      <PageHeader
        title={
          <>
            Bubble Playoff <span className="text-muted">·</span> {data.season}
          </>
        }
        dek="A what-if where what you earned gets you in and how good you are sets your seed. Wins above bubble picks the field; computer ratings seed it. Switch to 28 teams for a play-in on Army–Navy day."
      />
      <WabPlayoff key={`${data.season}-${data.week}`} data={data} />
    </>
  );
}
