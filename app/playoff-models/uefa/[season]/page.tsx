import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getCoefficientSeasons } from "@/lib/coefficient/data";
import { CoefficientView } from "../view";

export async function generateStaticParams() {
  const seasons = await getCoefficientSeasons();
  // Cache Components requires at least one result; before the first backfill, emit a placeholder.
  return seasons.length ? seasons.map((s) => ({ season: String(s) })) : [{ season: "0" }];
}

export async function generateMetadata({ params }: PageProps<"/playoff-models/uefa/[season]">): Promise<Metadata> {
  const { season } = await params;
  return {
    title: `${season} Coefficient Playoff`,
    description: `The ${season} College Football Playoff field if conferences earned bids from a five-season coefficient.`,
  };
}

async function Content({ params }: Pick<PageProps<"/playoff-models/uefa/[season]">, "params">) {
  const { season } = await params;
  const s = Number(season);
  if (!Number.isInteger(s)) notFound();
  return <CoefficientView season={s} />;
}

export default function Page(props: PageProps<"/playoff-models/uefa/[season]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
