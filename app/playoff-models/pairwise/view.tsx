import { notFound } from "next/navigation";
import { PairwisePlayoff } from "@/components/PairwisePlayoff";
import { PlayoffModelsTabs } from "@/components/PlayoffModelsTabs";
import { PageHeader } from "@/components/ui";
import { getPairwisePageData, getPairwiseSeasons } from "@/lib/playoff-models/pairwise/data";

/** `season` omitted = newest season; `week` omitted = that season's latest week with résumé scores. */
export async function PairwiseView({ season, week }: { season?: number; week?: number }) {
  const seasons = await getPairwiseSeasons();
  if (seasons.length === 0) return <p>No data yet. Run the backfill.</p>;
  const data = await getPairwisePageData(season ?? seasons[0], week ?? null);
  if (!data) notFound();
  return (
    <>
      <PlayoffModelsTabs current="pairwise" />
      <PageHeader
        title={
          <>
            Pairwise Playoff <span className="text-muted">·</span> {data.season}
          </>
        }
        dek="A what-if with no committee: every pair of teams is compared on résumé, head-to-head, common opponents and record against quality teams. The teams that win the most comparisons make a 24-team field."
      />
      <PairwisePlayoff data={data} />
    </>
  );
}
