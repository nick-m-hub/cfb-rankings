import type { Metadata } from "next";
import { Suspense } from "react";
import { LeaguesView } from "./view";

export const metadata: Metadata = {
  title: "National Leagues: Promotion & Relegation",
  description: "What if every FBS team played in four national leagues, with promotion and relegation decided by real results since 2014?",
};

export default function LeaguesPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <LeaguesView />
    </Suspense>
  );
}
