import { notFound } from "next/navigation";
import { BasketballPlayoff } from "@/components/BasketballPlayoff";
import { PlayoffModelsTabs } from "@/components/PlayoffModelsTabs";
import { PageHeader } from "@/components/ui";
import { getBasketballPageData, getBasketballSeasons } from "@/lib/playoff-models/basketball/data";

/** `season` omitted = newest season; `week` omitted = that season's latest week with résumé scores. */
export async function BasketballView({ season, week }: { season?: number; week?: number }) {
  const seasons = await getBasketballSeasons();
  if (seasons.length === 0) return <p>No data yet. Run the backfill.</p>;
  const data = await getBasketballPageData(season ?? seasons[0], week ?? null);
  if (!data) notFound();
  return (
    <>
      <PlayoffModelsTabs current="ncaa-basketball" />
      <PageHeader
        title={
          <>
            Selection Sunday Playoff <span className="text-muted">·</span> {data.season}
          </>
        }
        dek="What if FBS picked its playoff the way college basketball does on Selection Sunday? Every conference champion gets in, at-large teams are judged on a football NET, quadrant records and a team sheet, and the field is bracketed on the S-curve into four regions, with a First Four."
      />
      <BasketballPlayoff data={data} />
    </>
  );
}
