import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PromotionLeagues, PromotionLeaguesFromUrl } from "@/components/PromotionLeagues";
import { PromotionTabs } from "@/components/PromotionTabs";
import { PageHeader } from "@/components/ui";
import { DEFAULT_SWAPS } from "@/lib/promotion/config";
import { getLeagueSimulation, getPromotionData, getPromotionSeasons } from "@/lib/promotion/data";

export async function LeaguesView({ season }: { season?: number }) {
  const [data, seasons] = await Promise.all([getPromotionData(), getPromotionSeasons()]);
  if (!data || seasons.length === 0) return <p>No data yet. Run the backfill.</p>;
  const s = season ?? seasons[0];
  if (!seasons.includes(s)) notFound();
  const simulation = await getLeagueSimulation(s);
  return (
    <>
      <PromotionTabs current="leagues" />
      <PageHeader
        title={<>National Leagues <span className="text-muted">·</span> {s}</>}
        dek="A what-if: every FBS team in four national leagues since 2014. Each season's results decide who goes up and who goes down."
      />
      {/* Settings live in the query string (`?swaps=`, `?schedule=simulated&run=`), read on the client so season pages stay prerendered. */}
      <Suspense fallback={<PromotionLeagues data={data} seasons={seasons} season={s} simulation={simulation} initialSwaps={DEFAULT_SWAPS} />}>
        <PromotionLeaguesFromUrl data={data} seasons={seasons} season={s} simulation={simulation} />
      </Suspense>
    </>
  );
}
