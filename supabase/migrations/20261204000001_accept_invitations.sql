-- Invitations: mark them accepted when the invited user creates their password.
-- The invited user cannot read the invitations table (only club admins and TGF can), so this
-- runs as security definer and only touches the caller's own pending invitations.

create or replace function public.accept_my_invitations() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_email text;
  v_count integer;
begin
  select email into v_email from profiles where id = auth.uid();
  if v_email is null then return 0; end if;

  update invitations
     set accepted_at = now()
   where lower(email) = lower(v_email)
     and accepted_at is null
     and expires_at > now();
  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke execute on function public.accept_my_invitations() from public, anon;
grant execute on function public.accept_my_invitations() to authenticated;
