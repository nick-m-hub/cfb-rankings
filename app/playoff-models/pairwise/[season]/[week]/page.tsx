import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPairwiseSeasons, getPairwiseWeeks } from "@/lib/playoff-models/pairwise/data";
import { PairwiseView } from "../../view";

export async function generateStaticParams() {
  // Prerender the newest season's weeks (like /rankings); older weeks render on first request, then stay cached.
  const [newest] = await getPairwiseSeasons();
  if (newest === undefined) return [{ season: "0", week: "1" }];
  const weeks = await getPairwiseWeeks(newest);
  return weeks.length ? weeks.map((w) => ({ season: String(newest), week: String(w) })) : [{ season: String(newest), week: "1" }];
}

export async function generateMetadata({ params }: PageProps<"/playoff-models/pairwise/[season]/[week]">): Promise<Metadata> {
  const { season, week } = await params;
  return {
    title: `${season} Pairwise Playoff, week ${week}`,
    description: `The ${season} College Football Playoff field through week ${week}, picked and seeded by pairwise comparisons with no committee.`,
  };
}

async function Content({ params }: Pick<PageProps<"/playoff-models/pairwise/[season]/[week]">, "params">) {
  const { season, week } = await params;
  const s = Number(season);
  const w = Number(week);
  if (!Number.isInteger(s) || !Number.isInteger(w) || w < 1) notFound();
  return <PairwiseView season={s} week={w} />;
}

export default function Page(props: PageProps<"/playoff-models/pairwise/[season]/[week]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
