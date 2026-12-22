import type { Metadata } from "next";
import { Suspense } from "react";
import { WabView } from "./view";

export const metadata: Metadata = {
  title: "Bubble Playoff (Wins Above Bubble)",
  description: "A 24- or 28-team College Football Playoff picked by wins above bubble and seeded by a median of computer ratings, with a play-in on Army–Navy day.",
};

export default function WabPlayoffPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <WabView />
    </Suspense>
  );
}
