import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PromotionConferences, PromotionConferencesFromUrl } from "@/components/PromotionConferences";
import { PromotionTabs } from "@/components/PromotionTabs";
import { PageHeader } from "@/components/ui";
import { getPromotionData, getPromotionSeasons, getLinkedSimulation } from "@/lib/promotion/data";
import { LINKED_SWAPS } from "@/lib/promotion/linked";

export async function ConferencesView({ season }: { season?: number }) {
  const [data, seasons] = await Promise.all([getPromotionData(), getPromotionSeasons()]);
  if (!data || seasons.length === 0) return <p>No data yet. Run the backfill.</p>;
  const s = season ?? seasons[0];
  if (!seasons.includes(s)) notFound();
  const simulation = await getLinkedSimulation(s);
  return (
    <>
      <PromotionTabs current="conferences" />
      <PageHeader
        title={<>Linked Conferences <span className="text-muted">·</span> {s}</>}
        dek="A what-if: since 2014, each power conference has traded teams with a neighbor below it. Each season's results decide who goes up and who goes down."
      />
      {/* Settings live in the query string (`?swaps=`, `?schedule=simulated&run=`), read on the client so season pages stay prerendered. */}
      <Suspense fallback={<PromotionConferences data={data} seasons={seasons} season={s} simulation={simulation} initialSwaps={LINKED_SWAPS.default} />}>
        <PromotionConferencesFromUrl data={data} seasons={seasons} season={s} simulation={simulation} />
      </Suspense>
    </>
  );
}
