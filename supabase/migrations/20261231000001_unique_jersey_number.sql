-- One jersey number per active player in a team (the app already checks it; this also covers two
-- people editing the roster at the same time). Removed players keep their old number freely.
create unique index if not exists players_team_number_active_uq
  on public.players (team_id, jersey_number)
  where active and jersey_number is not null;
