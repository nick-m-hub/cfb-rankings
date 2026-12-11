import type { Metadata } from "next";
import { Suspense } from "react";
import { FcsView } from "./view";

export const metadata: Metadata = {
  title: "FCS Selection Playoff",
  description: "A 24-team College Football Playoff picked the way the FCS picks its own: every conference champion in, at-large teams by record and a four-metric panel, round 1 paired by geography.",
};

export default function FcsPlayoffPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <FcsView />
    </Suspense>
  );
}
