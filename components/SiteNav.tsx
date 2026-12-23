"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { PLAYOFF_MODELS, PLAYOFF_MODELS_PATH, modelHref } from "@/lib/playoff-models/registry";
import { PROMOTION_MODELS, PROMOTION_PATH, promotionHref } from "@/lib/promotion/registry";

interface NavLink {
  href: string;
  label: string;
  /** A menu instead of a plain link; the href is the section's index page. */
  children?: { href: string; label: string; description: string }[];
  /** Text of the menu's link to the index page. */
  all?: string;
}

const LINKS: NavLink[] = [
  { href: "/rankings", label: "Rankings" },
  { href: "/stats", label: "Team stats" },
  { href: "/blind", label: "Blind ranking" },
  {
    href: PLAYOFF_MODELS_PATH,
    label: "Playoff Models",
    children: PLAYOFF_MODELS.map((m) => ({ href: modelHref(m.slug), label: m.label, description: m.title })),
    all: "All playoff models",
  },
  {
    href: PROMOTION_PATH,
    label: "Promotion & Relegation",
    children: PROMOTION_MODELS.map((m) => ({ href: promotionHref(m.slug), label: m.title, description: m.description })),
    all: "About both models",
  },
  { href: "/methodology", label: "Methodology" },
];

const isActive = (path: string, href: string) => path === href || path.startsWith(`${href}/`);
const itemClass = (active: boolean) =>
  `block rounded-md px-2.5 py-1.5 transition ${active ? "bg-ink/[0.06] font-semibold text-ink" : "text-muted hover:text-ink"}`;

/**
 * A nav item that opens a menu. The panel is positioned against the sticky site header (the nearest positioned
 * ancestor), not the nav, so the phone nav's horizontal scroll container can't clip it: a full-width sheet under
 * the header on phones, a dropdown at the right from `sm` up. Closes on navigation, outside tap and Escape.
 */
function MenuItem({ link, path }: { link: NavLink; path: string }) {
  // Open state is tied to the path it was opened on, so navigating closes it without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!button.current?.contains(t) && !panel.current?.contains(t)) setOpenOn(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenOn(null);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <li>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-current={isActive(path, link.href) ? "page" : undefined}
        onClick={() => setOpenOn(open ? null : path)}
        className={`flex items-center gap-1 ${itemClass(isActive(path, link.href))}`}
      >
        {link.label}
        <svg aria-hidden viewBox="0 0 12 12" className={`h-3 w-3 transition ${open ? "rotate-180" : ""}`}>
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div ref={panel} id={id} hidden={!open} className="absolute inset-x-0 top-full z-30 whitespace-normal">
        <div className="mx-auto w-full max-w-5xl px-4 sm:flex sm:justify-end">
          <div className="mt-1 rounded-xl border border-line bg-surface p-1.5 shadow-lg sm:w-80">
            <ul>
              {link.children!.map((c) => (
                <li key={c.href}>
                  <Link
                    href={c.href}
                    onClick={() => setOpenOn(null)}
                    aria-current={isActive(path, c.href) ? "page" : undefined}
                    className={`block rounded-lg px-3 py-2.5 transition hover:bg-ink/[0.04] ${isActive(path, c.href) ? "bg-ink/[0.06]" : ""}`}
                  >
                    <span className="block text-sm font-semibold text-ink">{c.label}</span>
                    <span className="block text-xs text-muted">{c.description}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link
              href={link.href}
              onClick={() => setOpenOn(null)}
              className="mt-1 block border-t border-line px-3 pt-2 pb-1.5 text-xs font-medium text-muted hover:text-ink"
            >
              {link.all} →
            </Link>
          </div>
        </div>
      </div>
    </li>
  );
}

export function SiteNav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      <ul className="flex gap-1 text-sm whitespace-nowrap">
        {LINKS.map((l) =>
          l.children ? (
            <MenuItem key={l.href} link={l} path={path} />
          ) : (
            <li key={l.href}>
              <Link href={l.href} aria-current={isActive(path, l.href) ? "page" : undefined} className={itemClass(isActive(path, l.href))}>
                {l.label}
              </Link>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}
