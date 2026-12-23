import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { PROMOTION_MODELS, promotionHref } from "@/lib/promotion/registry";

export const metadata: Metadata = {
  title: "Promotion & Relegation",
  description: "What if college football had promotion and relegation? Two systems, replayed on every real result since 2014.",
};

export default function PromotionPage() {
  return (
    <>
      <PageHeader
        title={<>Promotion &amp; Relegation</>}
        dek="What if a bad season cost a team its place, and a great one earned a better one? Two systems, replayed on every real result since 2014."
      />
      <ul className="grid gap-3 sm:grid-cols-2">
        {PROMOTION_MODELS.map((m) => (
          <li key={m.slug}>
            <Link href={promotionHref(m.slug)} className="group block h-full">
              <Card className="h-full p-4 transition group-hover:border-muted">
                <h2 className="font-display text-xl font-semibold">{m.title}</h2>
                <p className="mt-1 text-sm text-muted">{m.description}</p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
