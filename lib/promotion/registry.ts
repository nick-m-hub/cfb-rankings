// Every promotion and relegation model, in menu order: the nav menu, the /promotion index and the tabs on each page
// read this list. To add one: an entry here and a page at app/promotion/<slug>/page.tsx. Pure data, client-safe.

export interface PromotionModel {
  slug: string;
  /** Page title and menu label. */
  title: string;
  description: string;
}

export const PROMOTION_PATH = "/promotion";

export const PROMOTION_MODELS: readonly PromotionModel[] = [
  {
    slug: "leagues",
    title: "National Leagues",
    description: "Every FBS team in four national leagues. The best of each league swap places with the worst of the one above.",
  },
  {
    slug: "conferences",
    title: "Linked Conferences",
    description: "Each power conference is tied to a neighbor below it, like the Big Ten and the MAC, and they trade teams every season.",
  },
];

export const promotionHref = (slug: string) => `${PROMOTION_PATH}/${slug}`;
