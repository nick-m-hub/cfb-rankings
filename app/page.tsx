import { Suspense } from "react";
import { HomePlayoffs, HomePlayoffsFromUrl } from "@/components/HomePlayoffs";
import { HomeRankings } from "@/components/HomeRankings";
import { getHomeData } from "@/lib/home/data";
import { PLAYOFF_MODELS } from "@/lib/playoff-models/registry";

// Homepage (2026-12-11, Nick): pick a playoff model and preview its field, with the rankings slider below.
export default async function Home() {
  const { models, rankings } = await getHomeData();
  return (
    <>
      <header className="mb-6">
        <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">What would the playoff look like without a committee?</h1>
        <p className="mt-2 max-w-2xl text-[15px] text-muted">
          Pick a selection rule borrowed from another sport and see the field it builds from this season&apos;s results.
        </p>
      </header>
      {/* `?model=` is read on the client so the page stays prerendered; the default model is the fallback. */}
      <Suspense fallback={<HomePlayoffs models={PLAYOFF_MODELS} summaries={models} />}>
        <HomePlayoffsFromUrl models={PLAYOFF_MODELS} summaries={models} />
      </Suspense>
      {rankings && <HomeRankings {...rankings} />}
    </>
  );
}
