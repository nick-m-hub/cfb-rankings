import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getNpiSeasons } from "@/lib/playoff-models/npi/data";
import { NpiView } from "../view";

export async function generateStaticParams() {
  const seasons = await getNpiSeasons();
  // Cache Components requires at least one result; before the first backfill, emit a placeholder.
  return seasons.length ? seasons.map((s) => ({ season: String(s) })) : [{ season: "0" }];
}

export async function generateMetadata({ params }: PageProps<"/playoff-models/ncaa-hockey/[season]">): Promise<Metadata> {
  const { season } = await params;
  return {
    title: `${season} NPI Playoff`,
    description: `The ${season} College Football Playoff field if it were picked and seeded by a football version of college hockey's NPI.`,
  };
}

async function Content({ params }: Pick<PageProps<"/playoff-models/ncaa-hockey/[season]">, "params">) {
  const { season } = await params;
  const s = Number(season);
  if (!Number.isInteger(s)) notFound();
  return <NpiView season={s} />;
}

export default function Page(props: PageProps<"/playoff-models/ncaa-hockey/[season]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
