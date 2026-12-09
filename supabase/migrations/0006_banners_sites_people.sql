-- Banners, multi-page sites, people's photos (cut-outs) and generated images.

-- Sites (multi-page HP) are their own kind of project and deliverable.
alter table projects drop constraint if exists projects_genre_check;
alter table projects add constraint projects_genre_check
  check (genre in ('youtube_thumbnail', 'banner', 'lp', 'site', 'video', 'graphic'));

-- A site is delivered as one zip of HTML files.
alter table exports drop constraint if exists exports_format_check;
alter table exports add constraint exports_format_check check (format in ('png', 'jpg', 'html', 'zip'));
update storage.buckets
  set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'text/plain', 'text/vtt', 'application/x-subrip', 'text/html', 'application/zip']
  where id = 'assets';

-- People: a photo that shows a person must be face-locked in every design (checked by the studio).
-- Derived files (a cut-out of a photo) carry the rights of the photo they come from.
alter table assets
  add column has_person boolean not null default false,
  add column derived_from uuid references assets(id) on delete restrict,
  add column prompt text; -- for generated images: what was asked, so a director can judge it

create index assets_derived_idx on assets (derived_from);

create or replace function inherit_rights() returns trigger
language plpgsql security invoker as $$
declare
  p assets;
begin
  if new.derived_from is null then
    return new;
  end if;
  select * into p from assets where id = new.derived_from;
  if not found or p.tenant_id <> new.tenant_id then
    raise exception 'derived asset must come from an asset of the same workspace' using errcode = '42501';
  end if;
  new.rights := p.rights;
  new.rights_holder := p.rights_holder;
  new.consent_ref := p.consent_ref;
  new.license := p.license;
  new.has_person := p.has_person;
  return new;
end $$;

-- Named to fire before assets_rights_guard_insert (triggers run in name order).
create trigger assets_inherit_rights before insert on assets
  for each row execute function inherit_rights();

create or replace function guard_rights_insert() returns trigger
language plpgsql security invoker as $$
begin
  if new.rights = 'verified' and not public.can_direct(new.tenant_id)
     and not (new.derived_from is not null and exists (select 1 from assets p where p.id = new.derived_from and p.rights = 'verified')) then
    raise exception 'only a director can mark rights as verified' using errcode = '42501';
  end if;
  return new;
end $$;

-- When a source photo's rights change, its derived files change with it.
create or replace function cascade_rights() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.rights is distinct from old.rights then
    update assets set rights = new.rights where derived_from = new.id and tenant_id = new.tenant_id;
  end if;
  return new;
end $$;

-- A derived file's rights cannot be changed on their own, only by following its source (the cascade).
create or replace function guard_rights_change() returns trigger
language plpgsql security invoker as $$
declare
  src rights_status;
begin
  if new.rights is distinct from old.rights and new.derived_from is not null then
    select rights into src from assets where id = new.derived_from;
    if new.rights is distinct from src then
      raise exception 'rights of a derived file follow its source photo' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.rights is distinct from old.rights and new.rights = 'verified' and not public.can_direct(new.tenant_id) then
    raise exception 'only a director can mark rights as verified' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger assets_rights_cascade after update of rights on assets
  for each row execute function cascade_rights();

-- Every asset a document refers to: scenes use assetId, pages and sites use imageAssetId.
create or replace function document_asset_ids(doc jsonb) returns setof text
language sql immutable as $$
  select ref #>> '{}' from jsonb_path_query(doc, 'strict $.**.assetId') ref
  union
  select ref #>> '{}' from jsonb_path_query(doc, 'strict $.**.imageAssetId') ref
$$;

create or replace view export_blockers with (security_invoker = true) as
select v.id as deliverable_version_id, a.id as asset_id, a.rights
from deliverable_versions v
cross join lateral document_asset_ids(v.document) as ref(asset_id)
join assets a on a.id::text = ref.asset_id
where a.rights <> 'verified';

create or replace function export_problems(p_version uuid) returns text[]
language plpgsql stable security invoker as $$
declare
  v deliverable_versions;
  problems text[] := '{}';
  latest uuid;
  approved boolean;
  missing int;
begin
  select * into v from deliverable_versions where id = p_version;
  if not found then
    return array['version not found'];
  end if;
  select id into latest from deliverable_versions where deliverable_id = v.deliverable_id order by version desc limit 1;
  if latest <> v.id then
    problems := array_append(problems, 'a newer version exists');
  end if;
  select exists (
    select 1 from reviews r
    where r.deliverable_version_id = v.id and r.reviewer_type = 'human' and r.verdict = 'approve'
  ) into approved;
  if not approved then
    problems := array_append(problems, 'not approved by a director');
  end if;
  if exists (select 1 from export_blockers b where b.deliverable_version_id = v.id) then
    problems := array_append(problems, 'uses assets whose rights are not verified');
  end if;
  select count(*) into missing
  from document_asset_ids(v.document) ref(asset_id)
  where not exists (select 1 from assets a where a.id::text = ref.asset_id);
  if missing > 0 then
    problems := array_append(problems, 'uses assets that are not registered');
  end if;
  return problems;
end $$;
