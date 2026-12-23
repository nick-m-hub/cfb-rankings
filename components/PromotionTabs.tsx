import { PROMOTION_MODELS, PROMOTION_PATH, promotionHref } from "@/lib/promotion/registry";
import { ModelTabs } from "./ModelTabs";

const TABS = PROMOTION_MODELS.map((m) => ({ slug: m.slug, href: promotionHref(m.slug), label: m.title }));

export function PromotionTabs({ current }: { current: string }) {
  return <ModelTabs section="Promotion & Relegation" href={PROMOTION_PATH} tabs={TABS} current={current} />;
}
