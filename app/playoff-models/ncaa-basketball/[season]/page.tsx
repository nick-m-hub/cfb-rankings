import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getBasketballSeasons } from "@/lib/playoff-models/basketball/data";
import { BasketballView } from "../view";

export async function generateStaticParams() {
  const seasons = await getBasketballSeasons();
  // Cache Components requires at least one result; before the first backfill, emit a placeholder.
  return seasons.length ? seasons.map((s) => ({ season: String(s) })) : [{ season: "0" }];
}

export async function generateMetadata({ params }: PageProps<"/playoff-models/ncaa-basketball/[season]">): Promise<Metadata> {
  const { season } = await params;
  return {
    title: `${season} Selection Sunday Playoff`,
    description: `The ${season} College Football Playoff field if it were picked the way college basketball picks its field on Selection Sunday.`,
  };
}

async function Content({ params }: Pick<PageProps<"/playoff-models/ncaa-basketball/[season]">, "params">) {
  const { season } = await params;
  const s = Number(season);
  if (!Number.isInteger(s)) notFound();
  return <BasketballView season={s} />;
}

export default function Page(props: PageProps<"/playoff-models/ncaa-basketball/[season]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
