import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CoefficientPlayoff, CoefficientPlayoffFromUrl } from "@/components/CoefficientPlayoff";
import { PlayoffModelsTabs } from "@/components/PlayoffModelsTabs";
import { PageHeader } from "@/components/ui";
import { DEFAULT_FORMAT } from "@/lib/coefficient/config";
import { getCoefficientData, getCoefficientSeasons } from "@/lib/coefficient/data";

export async function CoefficientView({ season }: { season?: number }) {
  const seasons = await getCoefficientSeasons();
  if (seasons.length === 0) return <p>No data yet. Run the backfill.</p>;
  const s = season ?? seasons[0];
  if (!seasons.includes(s)) notFound();
  const data = await getCoefficientData(s);
  if (!data) notFound();
  return (
    <>
      <PlayoffModelsTabs current="uefa" />
      <PageHeader
        title={<>Coefficient Playoff <span className="text-muted">·</span> {s}</>}
        dek="A what-if: no committee. Conferences earn playoff bids from a five-season coefficient, the way European soccer leagues earn Champions League spots."
      />
      {/* The format lives in `?format=12` (24 is the default), read on the client so season pages stay
          prerendered; the default format is the fallback. */}
      <Suspense fallback={<CoefficientPlayoff data={data} seasons={seasons} format={DEFAULT_FORMAT} />}>
        <CoefficientPlayoffFromUrl data={data} seasons={seasons} />
      </Suspense>
    </>
  );
}
