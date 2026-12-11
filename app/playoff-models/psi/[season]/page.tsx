import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPsiSeasons } from "@/lib/playoff-models/psi/data";
import { PsiView } from "../view";

export async function generateStaticParams() {
  const seasons = await getPsiSeasons();
  // Cache Components requires at least one result; before the first backfill, emit a placeholder.
  return seasons.length ? seasons.map((s) => ({ season: String(s) })) : [{ season: "0" }];
}

export async function generateMetadata({ params }: PageProps<"/playoff-models/psi/[season]">): Promise<Metadata> {
  const { season } = await params;
  return {
    title: `${season} PSI 24 Playoff`,
    description: `The ${season} College Football Playoff field if a published formula (PSI) picked and seeded 24 teams with no committee.`,
  };
}

async function Content({ params }: Pick<PageProps<"/playoff-models/psi/[season]">, "params">) {
  const { season } = await params;
  const s = Number(season);
  if (!Number.isInteger(s)) notFound();
  return <PsiView season={s} />;
}

export default function Page(props: PageProps<"/playoff-models/psi/[season]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
