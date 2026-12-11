import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPairwiseSeasons } from "@/lib/playoff-models/pairwise/data";
import { PairwiseView } from "../view";

export async function generateStaticParams() {
  const seasons = await getPairwiseSeasons();
  // Cache Components requires at least one result; before the first backfill, emit a placeholder.
  return seasons.length ? seasons.map((s) => ({ season: String(s) })) : [{ season: "0" }];
}

export async function generateMetadata({ params }: PageProps<"/playoff-models/pairwise/[season]">): Promise<Metadata> {
  const { season } = await params;
  return {
    title: `${season} Pairwise Playoff`,
    description: `The ${season} College Football Playoff field if every pair of teams were compared on résumé, head-to-head, common opponents and quality wins, with no committee.`,
  };
}

async function Content({ params }: Pick<PageProps<"/playoff-models/pairwise/[season]">, "params">) {
  const { season } = await params;
  const s = Number(season);
  if (!Number.isInteger(s)) notFound();
  return <PairwiseView season={s} />;
}

export default function Page(props: PageProps<"/playoff-models/pairwise/[season]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
