import { notFound } from "next/navigation";
import { FcsPlayoff } from "@/components/FcsPlayoff";
import { PlayoffModelsTabs } from "@/components/PlayoffModelsTabs";
import { PageHeader } from "@/components/ui";
import { getFcsPageData, getFcsSeasons } from "@/lib/playoff-models/fcs/data";

/** `season` omitted = newest season; `week` omitted = that season's latest week with résumé scores. */
export async function FcsView({ season, week }: { season?: number; week?: number }) {
  const seasons = await getFcsSeasons();
  if (seasons.length === 0) return <p>No data yet. Run the backfill.</p>;
  const data = await getFcsPageData(season ?? seasons[0], week ?? null);
  if (!data) notFound();
  return (
    <>
      <PlayoffModelsTabs current="fcs" />
      <PageHeader
        title={
          <>
            FCS Selection Playoff <span className="text-muted">·</span> {data.season}
          </>
        }
        dek="What if FBS picked its playoff the way the FCS does? Every conference champion gets in, at-large teams need 7 FBS wins and are judged on record and four computer metrics, the top 16 are seeded, and first-round games are paired to keep teams on buses."
      />
      <FcsPlayoff data={data} />
    </>
  );
}
