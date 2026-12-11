import type { Metadata } from "next";
import { Suspense } from "react";
import { BasketballView } from "./view";

export const metadata: Metadata = {
  title: "Selection Sunday Playoff",
  description: "A College Football Playoff picked the way college basketball picks its field on Selection Sunday: every conference champion in, at-large teams by a football NET, quadrants and team sheets, four regions on the S-curve and a First Four.",
};

export default function BasketballPlayoffPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <BasketballView />
    </Suspense>
  );
}
