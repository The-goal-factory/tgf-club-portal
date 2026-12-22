-- Club approval step: Draft → Club review (club admin) → Submitted (TGF) → …
-- Clubs with a club admin: a coach's order goes to club_review; only a club admin of that club can
-- send it on to The Goal Factory or send it back to the coach. Clubs without a club admin keep the
-- old flow (coach → TGF directly). Club admins' own orders go straight to TGF.

alter table public.team_orders add column if not exists club_comment text;
alter table public.team_orders add column if not exists club_approved_at timestamptz;
alter table public.team_orders add column if not exists club_approved_by uuid references public.profiles(id);

insert into public.order_status_config (status, club_can_edit, club_can_set, sort_order)
values ('club_review', false, true, 15)
on conflict (status) do update set club_can_edit = excluded.club_can_edit, club_can_set = excluded.club_can_set, sort_order = excluded.sort_order;

create or replace function public.club_requires_approval(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m where m.club_id = c and m.role = 'club_admin')
$$;
grant execute on function public.club_requires_approval(uuid) to authenticated;

-- Club admins may work on orders waiting for their approval (coaches may not).
create or replace function public.order_is_editable(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.team_orders x
    where x.id = o
      and public.can_see_team(x.team_id)
      and (public.is_tgf_admin()
           or public.status_club_can_edit(x.status)
           or (x.status = 'club_review' and public.is_club_admin(x.club_id)))
  )
$$;

drop policy "members edit open orders" on public.team_orders;
create policy "members edit open orders" on public.team_orders
  for update to authenticated
  using (public.can_see_team(team_id)
         and (public.status_club_can_edit(status) or (status = 'club_review' and public.is_club_admin(club_id))))
  with check (public.can_see_team(team_id) and (public.status_club_can_edit(status) or public.status_club_can_set(status)));

create or replace function public.guard_team_order_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  admin boolean;
begin
  if public.is_tgf_admin() or auth.uid() is null then
    return new;  -- TGF admins and the service role (webhooks) may change anything
  end if;

  admin := public.is_club_admin(old.club_id);

  if new.status is distinct from old.status then
    -- The club admin's decision on an order waiting for club approval.
    if old.status = 'club_review' then
      if not admin then
        raise exception 'Your club admin reviews this order before it goes to The Goal Factory';
      end if;
      if new.status not in ('submitted', 'changes_requested') then
        raise exception 'An order in club review can only be sent to The Goal Factory or back to the coach';
      end if;
    elsif not public.status_club_can_set(new.status) then
      raise exception 'Only The Goal Factory can move an order to %', new.status;
    elsif new.status = 'submitted' and not admin and public.club_requires_approval(old.club_id) then
      raise exception 'Your club admin approves this order before it goes to The Goal Factory';
    end if;
  end if;

  if (new.club_comment is distinct from old.club_comment
      or new.club_approved_at is distinct from old.club_approved_at
      or new.club_approved_by is distinct from old.club_approved_by) and not admin then
    raise exception 'Only the club admin can approve or comment on club review';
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
     or new.approved_by is distinct from old.approved_by
     or new.payment_method is distinct from old.payment_method
     or new.payment_status is distinct from old.payment_status
     or new.invoice_sent_at is distinct from old.invoice_sent_at
     or new.paid_at is distinct from old.paid_at
     or new.amount_paid is distinct from old.amount_paid
     or new.payment_due_date is distinct from old.payment_due_date
     or new.shopify_updated_at is distinct from old.shopify_updated_at then
    raise exception 'These order fields can only be changed by The Goal Factory';
  end if;

  if new.status = 'submitted' and old.status <> 'submitted' then
    new.submitted_at = now();
  end if;
  if new.status = 'submitted' and old.status = 'club_review' then
    new.club_approved_at = now();
    new.club_approved_by = auth.uid();
  end if;
  return new;
end $$;

-- History: when the club admin sends an order back, keep the club's comment.
create or replace function public.log_order_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.order_status_history (team_order_id, from_status, to_status, changed_by, comment)
    values (
      new.id,
      case when tg_op = 'INSERT' then null else old.status end,
      new.status,
      auth.uid(),
      case
        when tg_op = 'UPDATE' and old.status = 'club_review' and new.status = 'changes_requested' then new.club_comment
        when new.status in ('changes_requested', 'rejected') then new.tgf_comment
      end
    );
  end if;
  return new;
end $$;
