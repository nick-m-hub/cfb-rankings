import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPromotionSeasons } from "@/lib/promotion/data";
import { LeaguesView } from "../view";

export async function generateStaticParams() {
  const seasons = await getPromotionSeasons();
  // Cache Components requires at least one result; before the first backfill, emit a placeholder.
  return seasons.length ? seasons.map((s) => ({ season: String(s) })) : [{ season: "0" }];
}

export async function generateMetadata({ params }: PageProps<"/promotion/leagues/[season]">): Promise<Metadata> {
  const { season } = await params;
  return {
    title: `${season} Promotion & Relegation`,
    description: `Who would go up and down in ${season} if every FBS team played in four national leagues.`,
  };
}

async function Content({ params }: Pick<PageProps<"/promotion/leagues/[season]">, "params">) {
  const { season } = await params;
  const s = Number(season);
  if (!Number.isInteger(s)) notFound();
  return <LeaguesView season={s} />;
}

export default function Page(props: PageProps<"/promotion/leagues/[season]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
