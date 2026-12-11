-- PSI 24 playoff model (Dec 2026): two more reference systems, written by the shared ingest.
-- CORE = CFBD's /ratings/core (season-level, like SP+/FPI/SRS; no rows for early seasons).
-- ESPN SOR = ESPN's strength-of-record rank from the /ratings/fpi response (resumeRanks.strengthOfRecord), 1 = best.
-- Neither feeds composite_scores. Additive only.

insert into systems (name, kind, source, higher_is_better, history, in_composite) values
  ('CORE',     'predictive', 'cfbd:/ratings/core', true,  'season', false),
  ('ESPN SOR', 'resume',     'cfbd:/ratings/fpi',  false, 'season', false)
on conflict (name) do nothing;
