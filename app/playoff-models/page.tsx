import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { PLAYOFF_MODELS, modelHref } from "@/lib/playoff-models/registry";

export const metadata: Metadata = {
  title: "Playoff Models",
  description: "What-if College Football Playoffs picked by formulas borrowed from other sports instead of a committee.",
};

export default function PlayoffModelsPage() {
  return (
    <>
      <PageHeader
        title="Playoff Models"
        dek="What-if College Football Playoffs, each picked by a rule borrowed from another sport instead of a committee. Separate from our rankings."
      />
      <ul className="grid gap-3 sm:grid-cols-2">
        {PLAYOFF_MODELS.map((m) => (
          <li key={m.slug}>
            <Link href={modelHref(m.slug)} className="group block h-full">
              <Card className="h-full p-4 transition group-hover:border-muted">
                <p className="text-xs font-semibold tracking-wide text-muted uppercase">{m.label}</p>
                <h2 className="mt-1 font-display text-xl font-semibold">{m.title}</h2>
                <p className="mt-1 text-sm text-muted">{m.description}</p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
