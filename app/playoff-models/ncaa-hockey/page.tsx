import type { Metadata } from "next";
import { Suspense } from "react";
import { NpiView } from "./view";

export const metadata: Metadata = {
  title: "NPI Playoff",
  description: "What if a 24-team College Football Playoff were picked and seeded by a formula, like college hockey's NPI, instead of a committee?",
};

export default function NpiPlayoffPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <NpiView />
    </Suspense>
  );
}
