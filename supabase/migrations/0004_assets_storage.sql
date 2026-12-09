-- Assets: link to a project, keep a readable label and the file's basic facts.
alter table assets
  add column project_id uuid references projects(id) on delete set null,
  add column label text,
  add column mime text,
  add column width int,
  add column height int,
  add column created_by uuid default auth.uid();

create index assets_project_idx on assets (project_id);

-- Files live in a private bucket. The first folder of every object path is the tenant id:
--   <tenant_id>/<asset_id>/<file name>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('assets', 'assets', false, 26214400, array['image/png', 'image/jpeg', 'image/webp', 'text/plain', 'text/vtt', 'application/x-subrip'])
on conflict (id) do nothing;

create policy assets_objects_read on storage.objects for select to authenticated
  using (bucket_id = 'assets' and public.is_member(((storage.foldername(name))[1])::uuid));

create policy assets_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'assets' and public.can_write(((storage.foldername(name))[1])::uuid));

create policy assets_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'assets' and public.can_direct(((storage.foldername(name))[1])::uuid));

-- Rights can only be marked verified by a director or owner: the export guard depends on it.
create or replace function guard_rights_change() returns trigger
language plpgsql security invoker as $$
begin
  if new.rights is distinct from old.rights and new.rights = 'verified' and not public.can_direct(new.tenant_id) then
    raise exception 'only a director can mark rights as verified' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger assets_rights_guard before update on assets
  for each row execute function guard_rights_change();

create or replace function guard_rights_insert() returns trigger
language plpgsql security invoker as $$
begin
  if new.rights = 'verified' and not public.can_direct(new.tenant_id) then
    raise exception 'only a director can mark rights as verified' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger assets_rights_guard_insert before insert on assets
  for each row execute function guard_rights_insert();
