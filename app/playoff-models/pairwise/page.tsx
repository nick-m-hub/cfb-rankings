import type { Metadata } from "next";
import { Suspense } from "react";
import { PairwiseView } from "./view";

export const metadata: Metadata = {
  title: "Pairwise Playoff",
  description: "A 24-team College Football Playoff picked and seeded by comparing every pair of teams on résumé, head-to-head, common opponents and quality wins. No committee.",
};

export default function PairwisePlayoffPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <PairwiseView />
    </Suspense>
  );
}
