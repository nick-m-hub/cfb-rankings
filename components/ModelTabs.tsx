import Link from "next/link";

export interface ModelTab {
  slug: string;
  href: string;
  label: string;
}

/** Switch between a section's models without opening the menu (phones). Server component; `current` is the slug. */
export function ModelTabs({ section, href, tabs, current }: { section: string; href: string; tabs: readonly ModelTab[]; current: string }) {
  return (
    <nav aria-label={section} className="-mx-4 mb-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      <ul className="flex items-center gap-1 text-xs whitespace-nowrap">
        <li>
          <Link href={href} className="block px-1.5 py-1 text-muted hover:text-ink">
            {section}
          </Link>
        </li>
        <li aria-hidden className="text-line">/</li>
        {tabs.map((m) => {
          const active = m.slug === current;
          return (
            <li key={m.slug}>
              <Link
                href={m.href}
                aria-current={active ? "page" : undefined}
                className={`block rounded-full border px-2.5 py-1 font-medium transition ${active ? "border-ink/20 bg-ink/[0.06] text-ink" : "border-line text-muted hover:text-ink"}`}
              >
                {m.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
