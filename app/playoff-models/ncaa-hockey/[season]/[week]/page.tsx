import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getNpiSeasons, getNpiWeeks } from "@/lib/playoff-models/npi/data";
import { NpiView } from "../../view";

export async function generateStaticParams() {
  // Prerender the newest season's weeks (like /rankings); older weeks render on first request, then stay cached.
  const [newest] = await getNpiSeasons();
  if (newest === undefined) return [{ season: "0", week: "1" }];
  const weeks = await getNpiWeeks(newest);
  return weeks.length ? weeks.map((w) => ({ season: String(newest), week: String(w) })) : [{ season: String(newest), week: "1" }];
}

export async function generateMetadata({ params }: PageProps<"/playoff-models/ncaa-hockey/[season]/[week]">): Promise<Metadata> {
  const { season, week } = await params;
  return {
    title: `${season} NPI Playoff, week ${week}`,
    description: `The ${season} College Football Playoff field through week ${week}, picked and seeded by a football version of college hockey's NPI.`,
  };
}

async function Content({ params }: Pick<PageProps<"/playoff-models/ncaa-hockey/[season]/[week]">, "params">) {
  const { season, week } = await params;
  const s = Number(season);
  const w = Number(week);
  if (!Number.isInteger(s) || !Number.isInteger(w) || w < 1) notFound();
  return <NpiView season={s} week={w} />;
}

export default function Page(props: PageProps<"/playoff-models/ncaa-hockey/[season]/[week]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
