import { PLAYOFF_MODELS, PLAYOFF_MODELS_PATH, modelHref } from "@/lib/playoff-models/registry";
import { ModelTabs } from "./ModelTabs";

const TABS = PLAYOFF_MODELS.map((m) => ({ slug: m.slug, href: modelHref(m.slug), label: m.label }));

export function PlayoffModelsTabs({ current }: { current: string }) {
  return <ModelTabs section="Playoff Models" href={PLAYOFF_MODELS_PATH} tabs={TABS} current={current} />;
}
