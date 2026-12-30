-- Store purchases by player (Dec 2026, asked by Real Pelayo FC).
--
-- Parents keep buying in the Shopify store. Each club item they buy carries the player's details
-- typed in the product page (Zepto Product Personalizer): jersey number, name (optional) and,
-- when the club has more than one team, a "Team" property. The portal reads them from the order
-- and links the item to the roster player: one row per order line.
--
-- state: matched (linked to a player, automatically or by TGF), review (could not be linked with
-- certainty: TGF picks the player) or dismissed (not a player item). Manual decisions survive
-- later syncs of the same order (refunds, edits).

create table if not exists public.store_sale_players (
  id uuid primary key default gen_random_uuid(),
  shopify_order_id text not null references public.individual_orders (shopify_order_id) on delete cascade,
  order_name text,
  line_id text not null,
  club_id uuid not null references public.clubs (id) on delete cascade,
  team_id uuid references public.teams (id) on delete set null,
  player_id uuid references public.players (id) on delete set null,
  product_title text not null,
  quantity integer not null default 1,
  number_text text,
  name_text text,
  team_text text,
  sizes text,
  state text not null check (state in ('matched', 'review', 'dismissed')),
  reason text,
  matched_by text check (matched_by in ('auto', 'manual')),
  assigned_by uuid references public.profiles (id) on delete set null,
  assigned_at timestamptz,
  financial_status text,
  ordered_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (shopify_order_id, line_id)
);
create index if not exists store_sale_players_club_state_idx on public.store_sale_players (club_id, state);
create index if not exists store_sale_players_team_idx on public.store_sale_players (team_id);
create index if not exists store_sale_players_player_idx on public.store_sale_players (player_id);

alter table public.store_sale_players enable row level security;
create policy "tgf admins manage store_sale_players" on public.store_sale_players
  for all to authenticated using (public.is_tgf_admin()) with check (public.is_tgf_admin());
create policy "club admins read their store sale players" on public.store_sale_players
  for select to authenticated using (public.is_club_admin(club_id));
create policy "coaches read their team store sale players" on public.store_sale_players
  for select to authenticated using (team_id is not null and public.can_see_team(team_id));

-- Who changed a link by hand, and from what.
create table if not exists public.store_sale_player_changes (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.store_sale_players (id) on delete cascade,
  action text not null check (action in ('assign', 'dismiss')),
  from_player_id uuid,
  to_player_id uuid,
  changed_by uuid references public.profiles (id) on delete set null,
  changed_at timestamptz not null default now()
);
alter table public.store_sale_player_changes enable row level security;
create policy "tgf admins manage store_sale_player_changes" on public.store_sale_player_changes
  for all to authenticated using (public.is_tgf_admin()) with check (public.is_tgf_admin());
