import type { Metadata } from "next";
import { Suspense } from "react";
import { PsiView } from "./view";

export const metadata: Metadata = {
  title: "PSI 24 (No Committee)",
  description: "A 24-team College Football Playoff picked and seeded by a published formula: our strength of record plus a median of computer ratings. No committee.",
};

export default function PsiPlayoffPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <PsiView />
    </Suspense>
  );
}
