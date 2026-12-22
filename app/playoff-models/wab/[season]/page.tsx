import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getWabSeasons } from "@/lib/playoff-models/wab/data";
import { WabView } from "../view";

export async function generateStaticParams() {
  const seasons = await getWabSeasons();
  // Cache Components requires at least one result; before the first backfill, emit a placeholder.
  return seasons.length ? seasons.map((s) => ({ season: String(s) })) : [{ season: "0" }];
}

export async function generateMetadata({ params }: PageProps<"/playoff-models/wab/[season]">): Promise<Metadata> {
  const { season } = await params;
  return {
    title: `${season} Bubble Playoff`,
    description: `The ${season} College Football Playoff field if wins above bubble picked the teams and computer ratings seeded them.`,
  };
}

async function Content({ params }: Pick<PageProps<"/playoff-models/wab/[season]">, "params">) {
  const { season } = await params;
  const s = Number(season);
  if (!Number.isInteger(s)) notFound();
  return <WabView season={s} />;
}

export default function Page(props: PageProps<"/playoff-models/wab/[season]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
