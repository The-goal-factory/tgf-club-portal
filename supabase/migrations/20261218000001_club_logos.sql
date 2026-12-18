-- Club logos: a public Storage bucket that only TGF admins can write to.
-- clubs.logo_url (already in the schema) holds the public URL shown in every panel.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('club-logos', 'club-logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "TGF admins upload club logos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'club-logos' and public.is_tgf_admin());

create policy "TGF admins replace club logos" on storage.objects
  for update to authenticated
  using (bucket_id = 'club-logos' and public.is_tgf_admin())
  with check (bucket_id = 'club-logos' and public.is_tgf_admin());

create policy "TGF admins delete club logos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'club-logos' and public.is_tgf_admin());

-- Reading through the API (needed to replace or remove a file). The public URL works for everyone.
create policy "TGF admins read club logos" on storage.objects
  for select to authenticated
  using (bucket_id = 'club-logos' and public.is_tgf_admin());
