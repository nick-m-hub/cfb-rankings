import type { Metadata } from "next";
import { Suspense } from "react";
import { CoefficientView } from "./view";

export const metadata: Metadata = {
  title: "Coefficient Playoff",
  description: "What if conferences earned College Football Playoff bids from a rolling five-season coefficient instead of a committee?",
};

export default function CoefficientPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <CoefficientView />
    </Suspense>
  );
}
