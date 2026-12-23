import type { Metadata } from "next";
import { Suspense } from "react";
import { ConferencesView } from "./view";

export const metadata: Metadata = {
  title: "Linked Conferences: Promotion & Relegation",
  description: "What if the Big Ten and MAC, SEC and Sun Belt and three more pairs of conferences had traded teams every season since 2014?",
};

export default function ConferencesPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <ConferencesView />
    </Suspense>
  );
}
