"use client";

// The homepage's playoff model picker and preview. The chosen model lives in `?model=<slug>` (PSI is the default
// and has no query), read on the client so the page stays prerendered; the server-built summaries are tiny.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/ui";
import { TeamLogo } from "@/components/TeamLogo";
import { DEFAULT_HOME_MODEL, COMPARE_TOP, LEFT_OUT_TOP, type HomeTeam, type ModelSummary } from "@/lib/home/summary";
import { modelHref, type PlayoffModel } from "@/lib/playoff-models/registry";

interface Props {
  models: readonly PlayoffModel[];
  summaries: Record<string, ModelSummary>;
}

export function HomePlayoffsFromUrl(props: Props) {
  return <HomePlayoffs {...props} selected={useSearchParams().get("model")} />;
}

/** `selected` is the `?model=` value (null = the default). Choosing a model rewrites the URL, which re-renders. */
export function HomePlayoffs({ models, summaries, selected }: Props & { selected?: string | null }) {
  const offered = models.filter((m) => summaries[m.slug]);
  const pick = (slug: string | null | undefined) => offered.find((m) => m.slug === slug)?.slug;
  const slug = pick(selected) ?? pick(DEFAULT_HOME_MODEL) ?? offered[0]?.slug;
  const model = offered.find((m) => m.slug === slug);
  const summary = slug ? summaries[slug] : undefined;
  if (!model || !summary) return <p className="text-muted">No playoff data yet.</p>;

  const choose = (next: string) => {
    const url = next === DEFAULT_HOME_MODEL ? window.location.pathname : `?model=${next}`;
    window.history.replaceState(null, "", url);
  };

  return (
    <section aria-labelledby="playoff-picker">
      <h2 id="playoff-picker" className="sr-only">Playoff models</h2>
      {/* Phones get a dropdown (no sideways scrolling, Nick 2026-12-11); buttons from `sm` up. */}
      <label className="mb-4 flex flex-col gap-1 sm:hidden">
        <span className="text-xs text-muted">Playoff model</span>
        <select
          value={slug}
          onChange={(e) => choose(e.target.value)}
          className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-base font-medium hover:border-muted"
        >
          {offered.map((m) => (
            <option key={m.slug} value={m.slug}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <div role="radiogroup" aria-label="Playoff model" className="mb-4 hidden sm:block">
        <div className="flex flex-wrap gap-2">
          {offered.map((m) => {
            const on = m.slug === slug;
            return (
              <button
                key={m.slug}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => choose(m.slug)}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${on ? "border-ink bg-ink text-bg" : "border-line bg-surface text-muted hover:border-muted hover:text-ink"}`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">
            {summary.season} · through week {summary.week}
          </p>
          <h3 className="mt-1 font-display text-2xl font-semibold">{model.title}</h3>
          <p className="mt-1 text-sm text-muted">{model.description}</p>

          <p className="mt-4 mb-1 text-xs text-muted">Top seeds</p>
          <ol>
            {summary.seeds.map((s) => (
              <li key={s.seed} className="flex items-center gap-2.5 border-b border-line py-1.5 text-sm last:border-b-0">
                <span className="w-5 text-right tabular-nums text-muted">{s.seed}</span>
                <TeamLogo cfbdId={s.team.cfbdId} name={s.team.name} color={s.team.color} size={22} />
                <span className="flex-1 font-medium">{s.team.name}</span>
                {s.champion && <Chip>champion</Chip>}
                {s.bye && <Chip>bye</Chip>}
              </li>
            ))}
          </ol>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link href={modelHref(model.slug)} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-ink hover:opacity-90">
              Open the full bracket <span aria-hidden>→</span>
            </Link>
            <span className="text-xs text-muted">{summary.fieldSize}-team field</span>
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          {summary.bids ? (
            <Panel title="Bids by conference">
              <ul className="space-y-0.5">
                {summary.bids.map((b) => (
                  <li key={b.conference} className="flex justify-between">
                    <span>{b.conference}</span>
                    <span className="tabular-nums text-muted">{b.bids}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : (
            <Panel title="On the bubble">
              <p>
                <span className="font-medium text-up">Last in</span> <Names teams={summary.lastIn} />
              </p>
              <p className="mt-1">
                <span className="font-medium text-down">First out</span> <Names teams={summary.firstOut} />
              </p>
            </Panel>
          )}
          <Panel title={summary.compare?.against === "résumé" ? "Compared with our résumé ranking" : "Compared with the committee"}>
            {summary.compare ? (
              <>
                <p>
                  {summary.compare.topIn} of the {summary.compare.against === "committee" ? "committee's" : "résumé"} top {COMPARE_TOP} in the field
                </p>
                <p className="mt-1">
                  {summary.compare.leftOutCount === 0 ? (
                    <>Everyone in its top {LEFT_OUT_TOP} makes it</>
                  ) : (
                    <>
                      Its top {LEFT_OUT_TOP} left out: <Names teams={summary.compare.leftOut} />
                      {summary.compare.leftOutCount > summary.compare.leftOut.length && ` +${summary.compare.leftOutCount - summary.compare.leftOut.length} more`}
                    </>
                  )}
                </p>
                {summary.compare.against === "résumé" && <p className="mt-1 text-xs text-muted">No committee ranking this week.</p>}
              </>
            ) : (
              <p className="text-muted">No ranking to compare this week.</p>
            )}
            <p className="mt-1">{summary.g6} G6 teams in the field</p>
          </Panel>
        </div>
      </div>
    </section>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-md border border-line px-1.5 py-px text-[11px] text-muted">{children}</span>;
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4 text-sm">
      <p className="mb-2 text-xs text-muted">{title}</p>
      {children}
    </div>
  );
}

function Names({ teams }: { teams: HomeTeam[] }) {
  if (teams.length === 0) return <span className="text-muted">none</span>;
  return <>{teams.map((t) => t.name).join(", ")}</>;
}
