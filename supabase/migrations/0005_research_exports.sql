-- Research: findings with their sources, reusable across projects of a brand.
alter table research_findings
  add column brand_id uuid references brands(id) on delete cascade,
  add column kind text not null default 'fact'
    check (kind in ('market', 'competitor', 'audience', 'regulation', 'trend', 'fact', 'creative')),
  add column topic text,
  add column detail text,
  add column status text not null default 'active' check (status in ('active', 'outdated')),
  add column created_by uuid default auth.uid(),
  -- A claim from the web must say where it came from. Notes typed by a person or pasted from Grok may not have a link.
  add constraint research_needs_source check (source in ('human', 'grok_manual') or cardinality(urls) > 0),
  add constraint research_urls_http check (array_to_string(urls, ' ') !~ '(^|\s)(?!https?://)\S');

create index research_findings_scope_idx on research_findings (tenant_id, brand_id, project_id, fetched_at desc);

-- Exports: the file actually delivered. Written only through record_export, which re-checks the guard.
create table exports (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  deliverable_version_id uuid not null references deliverable_versions(id) on delete cascade,
  format text not null check (format in ('png', 'jpg', 'html')),
  storage_path text not null,
  width int,
  height int,
  bytes int,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table exports enable row level security;
create policy exports_read on exports for select using (is_member(tenant_id));
-- No insert/update/delete policy: only record_export writes, and exports are never edited.

/** Why a version cannot be exported yet. Empty means it can. */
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
  from jsonb_path_query(v.document, 'strict $.**.assetId') ref(asset_id)
  where not exists (select 1 from assets a where a.id::text = ref.asset_id #>> '{}');
  if missing > 0 then
    problems := array_append(problems, 'uses assets that are not registered');
  end if;
  return problems;
end $$;

create or replace function record_export(p_version uuid, p_format text, p_path text, p_width int, p_height int, p_bytes int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v deliverable_versions;
  problems text[];
  new_id uuid;
begin
  select * into v from deliverable_versions where id = p_version;
  if not found or not can_write(v.tenant_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- The file must sit in the tenant's own folder.
  if split_part(p_path, '/', 1) <> v.tenant_id::text then
    raise exception 'export path must start with the tenant id' using errcode = '22023';
  end if;
  problems := export_problems(p_version);
  if cardinality(problems) > 0 then
    raise exception 'cannot export: %', array_to_string(problems, '; ') using errcode = '42501';
  end if;
  insert into exports (tenant_id, deliverable_version_id, format, storage_path, width, height, bytes)
  values (v.tenant_id, p_version, p_format, p_path, p_width, p_height, p_bytes)
  returning id into new_id;
  update deliverables set status = 'delivered' where id = v.deliverable_id;
  insert into audit_logs (tenant_id, actor, action, target_table, target_id)
  values (v.tenant_id, auth.uid(), 'deliverable.export', 'exports', new_id);
  return new_id;
end $$;

grant execute on function export_problems(uuid) to authenticated;
grant execute on function record_export(uuid, text, text, int, int, int) to authenticated;

-- Outcomes are entered by people from YouTube Studio / ad dashboards for now.
create index outcomes_version_idx on outcomes (deliverable_version_id);

-- Delivered landing pages are stored as HTML (downloaded as attachments, never served inline).
update storage.buckets
set allowed_mime_types = array(select distinct unnest(allowed_mime_types || array['text/html']))
where id = 'assets';
