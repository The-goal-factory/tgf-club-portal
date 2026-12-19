-- Members keep seeing products that TGF deactivated when those products are on one of their
-- team orders, so an existing order's summary always shows everything it holds. New orders only
-- offer active products (the app filters on active).
drop policy if exists "members read club catalog" on public.club_catalog_items;
create policy "members read club catalog" on public.club_catalog_items
  for select to authenticated
  using (
    public.can_see_club(club_id)
    and (team_id is null or public.can_see_team(team_id))
    and (
      active
      or exists (
        select 1
        from public.team_order_lines l
        join public.team_orders o on o.id = l.team_order_id
        where l.catalog_item_id = club_catalog_items.id and public.can_see_team(o.team_id)
      )
    )
  );
