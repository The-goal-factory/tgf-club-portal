-- Pilot features (Dec 2026)
-- 1. Quick orders: partners that order by size and quantity, without a roster.
-- 2. Production tracking: stages with estimated dates, which TGF can correct.
-- 3. Product images in a public Storage bucket written only by TGF admins.

-- 1. Order type ---------------------------------------------------------------
alter table public.team_orders
  add column order_type text not null default 'roster' check (order_type in ('roster', 'quick'));

comment on column public.team_orders.order_type is
  'roster = one line per player (names, numbers, sizes); quick = quantities per size, no player names.';

-- 2. Production tracking ------------------------------------------------------
alter table public.team_orders
  add column production_stage        text check (production_stage in ('processing', 'sublimation', 'sewing', 'factory_shipped', 'in_transit')),
  add column production_stage_at     timestamptz,
  add column estimated_delivery_date date;

comment on column public.team_orders.production_stage is
  'Stage confirmed by TGF. Empty = the portal estimates the stage from the time since approval.';

-- Only TGF sets the stage and the estimated delivery date (and the date the stage was set).
create or replace function public.guard_team_order_tracking() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_tgf_admin() or auth.uid() is null then
    if new.production_stage is distinct from old.production_stage then
      new.production_stage_at := case when new.production_stage is null then null else now() end;
    end if;
    return new;
  end if;
  if new.production_stage is distinct from old.production_stage
     or new.production_stage_at is distinct from old.production_stage_at
     or new.estimated_delivery_date is distinct from old.estimated_delivery_date
     or new.order_type is distinct from old.order_type then
    raise exception 'Only The Goal Factory can change the production tracking';
  end if;
  return new;
end $$;

create trigger team_orders_tracking_guard before update on public.team_orders
  for each row execute function public.guard_team_order_tracking();

-- 3. Product images ------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "TGF admins upload product images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_tgf_admin());

create policy "TGF admins replace product images" on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and public.is_tgf_admin())
  with check (bucket_id = 'product-images' and public.is_tgf_admin());

create policy "TGF admins delete product images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and public.is_tgf_admin());

create policy "TGF admins read product images" on storage.objects
  for select to authenticated
  using (bucket_id = 'product-images' and public.is_tgf_admin());
