-- Phase 6: team order form
-- 1. Personalization: name on back per line, jersey version (player/fan) per catalog item,
--    and an optional per-club personalization fee (0 = free, the default).
-- 2. Prices are set by the database, never by the client: a trigger copies the club price and
--    the personalization fee into each line and checks the item, size and team are allowed.
-- 3. The order total is recalculated by the database whenever its lines change; coaches cannot
--    write it directly.

-- 1. Personalization --------------------------------------------------------
alter table public.clubs
  add column personalization_fee numeric(10,2) not null default 0 check (personalization_fee >= 0);

comment on column public.clubs.personalization_fee is
  'Extra charged per personalized item (name on back). 0 = included in the price.';

alter table public.club_catalog_items
  add column version text check (version in ('player', 'fan'));

comment on column public.club_catalog_items.version is
  'Jersey version shown to the factory. Fan version is never personalized.';

-- A fan version can't take a name or number.
update public.club_catalog_items set personalizable = false where version = 'fan';
alter table public.club_catalog_items
  add constraint club_catalog_items_fan_not_personalized check (version is distinct from 'fan' or not personalizable);

alter table public.team_order_lines
  add column name_on_back        text check (char_length(name_on_back) <= 20),
  add column personalization_fee numeric(10,2) not null default 0 check (personalization_fee >= 0);

-- 2. Server-side prices and checks for order lines ---------------------------
create or replace function public.price_team_order_line() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o record;
  i record;
  fee numeric(10,2);
begin
  select club_id, team_id into o from public.team_orders where id = new.team_order_id;
  if not found then
    raise exception 'Order not found';
  end if;

  select ci.club_id, ci.team_id, ci.club_price, ci.personalizable, ci.active
    into i
    from public.club_catalog_items ci
   where ci.id = new.catalog_item_id;
  if not found or i.club_id <> o.club_id or (i.team_id is not null and i.team_id <> o.team_id) then
    raise exception 'This product is not in the club catalog for this team';
  end if;
  if not i.active and not public.is_tgf_admin() then
    raise exception 'This product is no longer available';
  end if;

  if new.variant_id is not null and not exists (
    select 1 from public.club_catalog_variants v
     where v.catalog_item_id = new.catalog_item_id and v.variant_id = new.variant_id
  ) then
    raise exception 'That size is not available for this product';
  end if;

  -- Items that are not personalized never carry a name or number.
  if not i.personalizable then
    new.name_on_back := null;
    new.jersey_number := null;
  end if;
  new.name_on_back := nullif(upper(btrim(new.name_on_back)), '');

  select personalization_fee into fee from public.clubs where id = o.club_id;
  new.unit_price := i.club_price;
  new.personalization_fee := case when i.personalizable and new.name_on_back is not null then coalesce(fee, 0) else 0 end;
  return new;
end $$;

create trigger team_order_lines_price before insert or update on public.team_order_lines
  for each row execute function public.price_team_order_line();

-- 3. Order total kept by the database ----------------------------------------
create or replace function public.recalc_team_order_total() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  oid uuid := coalesce(new.team_order_id, old.team_order_id);
begin
  update public.team_orders t
     set total = coalesce((
           select sum(l.quantity * (l.unit_price + l.personalization_fee))
             from public.team_order_lines l
            where l.team_order_id = oid), 0)
   where t.id = oid;
  if tg_op = 'UPDATE' and new.team_order_id is distinct from old.team_order_id then
    update public.team_orders t
       set total = coalesce((select sum(l.quantity * (l.unit_price + l.personalization_fee))
                               from public.team_order_lines l where l.team_order_id = old.team_order_id), 0)
     where t.id = old.team_order_id;
  end if;
  return null;
end $$;

create trigger team_order_lines_total after insert or update or delete on public.team_order_lines
  for each row execute function public.recalc_team_order_total();

-- Coaches cannot set the total by hand: only the trigger above (nested call) may change it.
create or replace function public.guard_team_order_total() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not public.is_tgf_admin() and auth.uid() is not null then
      new.total := 0;  -- a new order has no lines yet
    end if;
    return new;
  end if;
  if new.total is distinct from old.total
     and pg_trigger_depth() < 2
     and not public.is_tgf_admin()
     and auth.uid() is not null then
    raise exception 'The order total is calculated by The Goal Factory';
  end if;
  return new;
end $$;

create trigger team_orders_total_guard before insert or update on public.team_orders
  for each row execute function public.guard_team_order_total();
