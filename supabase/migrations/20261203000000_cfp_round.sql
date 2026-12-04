-- Postseason flag and College Football Playoff round per game, for the Coefficient Playoff page.
-- `postseason`: CFBD seasonType = 'postseason' (bowls, CFP; stored week is already last regular week + 1,
-- but the flag also holds before any postseason game exists in a season).
-- `cfp_round`: CFBD `playoff.round` ('first_round', 'quarterfinal', 'semifinal', 'championship'); null for
-- every non-CFP game, bowls included.
-- After applying: `npm run backfill -- --from 2014 --to 2025` (zero API cost); 2026 fills on the next cron run.
alter table games add column if not exists postseason boolean not null default false;
alter table games add column if not exists cfp_round text;
