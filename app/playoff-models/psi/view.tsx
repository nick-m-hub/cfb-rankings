import { notFound } from "next/navigation";
import { PlayoffModelsTabs } from "@/components/PlayoffModelsTabs";
import { PsiPlayoff } from "@/components/PsiPlayoff";
import { PageHeader } from "@/components/ui";
import { getPsiPageData, getPsiSeasons } from "@/lib/playoff-models/psi/data";

/** `season` omitted = newest season; `week` omitted = that season's latest week with enough rating models. */
export async function PsiView({ season, week }: { season?: number; week?: number }) {
  const seasons = await getPsiSeasons();
  if (seasons.length === 0) return <p>No data yet. Run the backfill.</p>;
  const data = await getPsiPageData(season ?? seasons[0], week ?? null);
  if (!data) notFound();
  return (
    <>
      <PlayoffModelsTabs current="psi" />
      <PageHeader
        title={
          <>
            PSI 24 <span className="text-muted">·</span> {data.season}
          </>
        }
        dek="A what-if with no selection committee: a 24-team playoff picked and seeded by a published formula. 60% résumé (our own strength of record), 40% power (the median of several computer ratings)."
      />
      <PsiPlayoff data={data} />
    </>
  );
}
