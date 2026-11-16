-- TGF Club Portal: row level security
-- Rule of thumb: TGF admins see everything; club admins see their club; coaches see their team.
-- Webhooks, invitations and Shopify sync run on the server with the service role (bypasses RLS).

-- Helper functions ----------------------------------------------------
create or replace function public.is_tgf_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_tgf_admin from public.profiles p where p.id = auth.uid()), false)
$$;

create or replace function public.is_club_admin(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid() and m.club_id = c and m.role = 'club_admin'
  )
$$;

create or replace function public.can_see_club(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_tgf_admin() or exists (
    select 1 from public.memberships m where m.user_id = auth.uid() and m.club_id = c
  )
$$;

create or replace function public.can_see_team(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_tgf_admin() or exists (
    select 1
    from public.memberships m
    join public.teams tm on tm.id = t
    where m.user_id = auth.uid()
      and m.club_id = tm.club_id
      and (m.role = 'club_admin' or m.team_id = t)
  )
$$;

create or replace function public.can_see_order(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_orders x where x.id = o and public.can_see_team(x.team_id))
$$;

create or replace function public.order_is_editable(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.team_orders x
    where x.id = o
      and public.can_see_team(x.team_id)
      and (public.is_tgf_admin() or x.status in ('draft', 'changes_requested'))
  )
$$;

-- Enable RLS on every table -------------------------------------------
alter table public.clubs                 enable row level security;
alter table public.seasons               enable row level security;
alter table public.teams                 enable row level security;
alter table public.players               enable row level security;
alter table public.profiles              enable row level security;
alter table public.memberships           enable row level security;
alter table public.invitations           enable row level security;
alter table public.products              enable row level security;
alter table public.product_variants      enable row level security;
alter table public.club_catalog_items    enable row level security;
alter table public.club_catalog_variants enable row level security;
alter table public.team_orders           enable row level security;
alter table public.team_order_lines      enable row level security;
alter table public.order_status_history  enable row level security;
alter table public.individual_orders     enable row level security;
alter table public.webhook_events        enable row level security;  -- no policies: service role only

-- TGF admins: full access everywhere -------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'clubs','seasons','teams','players','profiles','memberships','invitations',
    'products','product_variants','club_catalog_items','club_catalog_variants',
    'team_orders','team_order_lines','order_status_history','individual_orders'
  ] loop
    execute format(
      'create policy "tgf admins manage %1$s" on public.%1$I for all to authenticated
         using (public.is_tgf_admin()) with check (public.is_tgf_admin())', t);
  end loop;
end $$;

-- Organization -----------------------------------------------------------
create policy "members read their club" on public.clubs
  for select to authenticated using (public.can_see_club(id));

create policy "members read club seasons" on public.seasons
  for select to authenticated using (public.can_see_club(club_id));

create policy "members read their teams" on public.teams
  for select to authenticated using (public.can_see_team(id));

create policy "coaches manage their roster" on public.players
  for all to authenticated
  using (public.can_see_team(team_id))
  with check (public.can_see_team(team_id));

-- Access -----------------------------------------------------------------
create policy "users read own profile" on public.profiles
  for select to authenticated using (id = auth.uid());

create policy "club admins read club profiles" on public.profiles
  for select to authenticated using (
    exists (
      select 1 from public.memberships m
      where m.user_id = profiles.id and public.is_club_admin(m.club_id)
    )
  );

create policy "users update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Nobody but the service role can flip is_tgf_admin.
revoke update on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

create policy "users read own memberships" on public.memberships
  for select to authenticated using (user_id = auth.uid());

create policy "club admins read club memberships" on public.memberships
  for select to authenticated using (public.is_club_admin(club_id));

create policy "club admins read club invitations" on public.invitations
  for select to authenticated using (public.is_club_admin(club_id));

-- Catalog ----------------------------------------------------------------
create policy "signed-in users read products" on public.products
  for select to authenticated using (true);

create policy "signed-in users read variants" on public.product_variants
  for select to authenticated using (true);

create policy "members read club catalog" on public.club_catalog_items
  for select to authenticated using (
    active and public.can_see_club(club_id) and (team_id is null or public.can_see_team(team_id))
  );

create policy "members read approved variants" on public.club_catalog_variants
  for select to authenticated using (
    exists (
      select 1 from public.club_catalog_items i
      where i.id = catalog_item_id and public.can_see_club(i.club_id)
    )
  );

-- Orders -----------------------------------------------------------------
create policy "members read team orders" on public.team_orders
  for select to authenticated using (public.can_see_team(team_id));

create policy "members create draft orders" on public.team_orders
  for insert to authenticated with check (
    public.can_see_team(team_id) and status = 'draft' and created_by = auth.uid()
  );

create policy "members edit open orders" on public.team_orders
  for update to authenticated
  using (public.can_see_team(team_id) and status in ('draft', 'changes_requested'))
  with check (public.can_see_team(team_id) and status in ('draft', 'changes_requested', 'submitted'));

create policy "members delete drafts" on public.team_orders
  for delete to authenticated using (public.can_see_team(team_id) and status = 'draft');

create policy "members read order lines" on public.team_order_lines
  for select to authenticated using (public.can_see_order(team_order_id));

create policy "members edit lines of open orders" on public.team_order_lines
  for all to authenticated
  using (public.order_is_editable(team_order_id))
  with check (public.order_is_editable(team_order_id));

create policy "members read order history" on public.order_status_history
  for select to authenticated using (public.can_see_order(team_order_id));

create policy "club admins read parent orders" on public.individual_orders
  for select to authenticated using (public.is_club_admin(club_id));

-- Guard: non-TGF users cannot touch TGF-owned order fields ----------------
create or replace function public.guard_team_order_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_tgf_admin() or auth.uid() is null then
    return new;  -- TGF admins and the service role may change anything
  end if;

  if new.status not in ('draft', 'submitted', 'changes_requested') then
    raise exception 'Only The Goal Factory can move an order to %', new.status;
  end if;

  if new.club_id is distinct from old.club_id
     or new.team_id is distinct from old.team_id
     or new.created_by is distinct from old.created_by
     or new.tgf_comment is distinct from old.tgf_comment
     or new.shopify_draft_order_id is distinct from old.shopify_draft_order_id
     or new.shopify_order_id is distinct from old.shopify_order_id
     or new.invoice_url is distinct from old.invoice_url
     or new.tracking_number is distinct from old.tracking_number
     or new.approved_at is distinct from old.approved_at
     or new.approved_by is distinct from old.approved_by then
    raise exception 'These order fields can only be changed by The Goal Factory';
  end if;

  if new.status = 'submitted' and old.status <> 'submitted' then
    new.submitted_at = now();
  end if;
  return new;
end $$;

create trigger team_orders_guard before update on public.team_orders
  for each row execute function public.guard_team_order_update();

-- Every status change is written to the history automatically ------------
create or replace function public.log_order_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.order_status_history (team_order_id, from_status, to_status, changed_by, comment)
    values (
      new.id,
      case when tg_op = 'INSERT' then null else old.status end,
      new.status,
      auth.uid(),
      case when new.status in ('changes_requested', 'rejected') then new.tgf_comment end
    );
  end if;
  return new;
end $$;

create trigger team_orders_status_log after insert or update on public.team_orders
  for each row execute function public.log_order_status();
