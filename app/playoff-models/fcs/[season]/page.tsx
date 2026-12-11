import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getFcsSeasons } from "@/lib/playoff-models/fcs/data";
import { FcsView } from "../view";

export async function generateStaticParams() {
  const seasons = await getFcsSeasons();
  // Cache Components requires at least one result; before the first backfill, emit a placeholder.
  return seasons.length ? seasons.map((s) => ({ season: String(s) })) : [{ season: "0" }];
}

export async function generateMetadata({ params }: PageProps<"/playoff-models/fcs/[season]">): Promise<Metadata> {
  const { season } = await params;
  return {
    title: `${season} FCS Selection Playoff`,
    description: `The ${season} College Football Playoff field if it were picked the way the FCS picks its playoff.`,
  };
}

async function Content({ params }: Pick<PageProps<"/playoff-models/fcs/[season]">, "params">) {
  const { season } = await params;
  const s = Number(season);
  if (!Number.isInteger(s)) notFound();
  return <FcsView season={s} />;
}

export default function Page(props: PageProps<"/playoff-models/fcs/[season]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
