import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getFcsSeasons, getFcsWeeks } from "@/lib/playoff-models/fcs/data";
import { FcsView } from "../../view";

export async function generateStaticParams() {
  // Prerender the newest season's weeks (like /rankings); older weeks render on first request, then stay cached.
  const [newest] = await getFcsSeasons();
  if (newest === undefined) return [{ season: "0", week: "1" }];
  const weeks = await getFcsWeeks(newest);
  return weeks.length ? weeks.map((w) => ({ season: String(newest), week: String(w) })) : [{ season: String(newest), week: "1" }];
}

export async function generateMetadata({ params }: PageProps<"/playoff-models/fcs/[season]/[week]">): Promise<Metadata> {
  const { season, week } = await params;
  return {
    title: `${season} FCS Selection Playoff, week ${week}`,
    description: `The ${season} College Football Playoff field through week ${week}, picked the way the FCS picks its playoff.`,
  };
}

async function Content({ params }: Pick<PageProps<"/playoff-models/fcs/[season]/[week]">, "params">) {
  const { season, week } = await params;
  const s = Number(season);
  const w = Number(week);
  if (!Number.isInteger(s) || !Number.isInteger(w) || w < 1) notFound();
  return <FcsView season={s} week={w} />;
}

export default function Page(props: PageProps<"/playoff-models/fcs/[season]/[week]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
