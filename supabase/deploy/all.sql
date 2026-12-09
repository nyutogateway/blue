-- Bue Creative Studio: 全テーブルの作成（migrations 0001〜0007 をまとめたもの）
-- Supabase の SQL Editor に全部貼り付けて Run。途中で失敗したら何も作られない（全体を1つのトランザクションで実行）。
begin;

-- ===== supabase/migrations/0001_core.sql =====
-- Bue Creative Studio: core schema (MVP)
-- Every tenant-owned table carries tenant_id and is protected by RLS.
-- Depends on Supabase's auth schema (auth.uid()).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------
-- Tenancy and roles
-- ---------------------------------------------------------------
create type member_role as enum ('owner', 'director', 'creator', 'client_viewer');

create table tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plan text not null default 'internal',
  created_at timestamptz not null default now()
);

create table members (
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid not null,
  role member_role not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

-- Helpers used by RLS policies. security definer so policies on members do not recurse.
create function is_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where tenant_id = t and user_id = auth.uid());
$$;

create function can_write(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members
    where tenant_id = t and user_id = auth.uid() and role <> 'client_viewer'
  );
$$;

create function can_direct(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members
    where tenant_id = t and user_id = auth.uid() and role in ('owner', 'director')
  );
$$;

create function is_owner(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members
    where tenant_id = t and user_id = auth.uid() and role = 'owner'
  );
$$;

-- ---------------------------------------------------------------
-- Clients and brands
-- ---------------------------------------------------------------
create table clients (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  industry text,
  created_at timestamptz not null default now()
);

create table brands (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  client_id uuid not null references clients(id) on delete cascade,
  name text not null,
  tone text,
  photo_direction text,
  created_at timestamptz not null default now()
);

create type asset_origin as enum ('upload', 'generated', 'stock');
create type rights_status as enum ('unverified', 'verified', 'rejected');

-- Files of any kind. Rights metadata is mandatory before export (see export_blockers view).
create table assets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  kind text not null check (kind in ('photo', 'cutout', 'background', 'logo', 'font', 'video', 'audio', 'other')),
  storage_path text not null,
  origin asset_origin not null,
  generator text,             -- e.g. provider/model when origin = generated
  license text,
  rights_holder text,
  consent_ref text,           -- consent record for people in the asset
  rights rights_status not null default 'unverified',
  created_at timestamptz not null default now()
);

create table brand_assets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  brand_id uuid not null references brands(id) on delete cascade,
  kind text not null check (kind in ('logo', 'color', 'font')),
  value text,                 -- HEX for colors, family name for fonts
  asset_id uuid references assets(id)
);

create type rule_kind as enum ('must', 'must_not', 'prefer');
create type rule_status as enum ('candidate', 'active', 'retired');

create table brand_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  brand_id uuid references brands(id) on delete cascade,   -- null = house style for the tenant
  genre text,                                               -- null = all genres
  kind rule_kind not null,
  rule text not null,
  status rule_status not null default 'candidate',
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table channels (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  brand_id uuid not null references brands(id) on delete cascade,
  platform text not null default 'youtube',
  external_id text,
  name text
);

-- ---------------------------------------------------------------
-- Projects, deliverables, versions
-- ---------------------------------------------------------------
create table projects (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  client_id uuid not null references clients(id),
  brand_id uuid not null references brands(id),
  genre text not null check (genre in ('youtube_thumbnail', 'banner', 'lp', 'video', 'graphic')),
  title text not null,
  objective text,
  target text,
  budget_usd numeric(10, 2),
  due_date date,
  status text not null default 'draft',
  created_by uuid,
  created_at timestamptz not null default now()
);

create table briefs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  version int not null,
  content jsonb not null,
  created_at timestamptz not null default now(),
  unique (project_id, version)
);

create table deliverables (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  kind text not null,
  spec jsonb not null default '{}',
  status text not null default 'in_progress'
    check (status in ('in_progress', 'in_review', 'approved', 'rejected', 'delivered'))
);

-- Immutable: an edit creates a new row. document holds the editable scene / page / timeline JSON.
create table deliverable_versions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  deliverable_id uuid not null references deliverables(id) on delete cascade,
  version int not null,
  parent_version_id uuid references deliverable_versions(id),
  document jsonb not null,
  render_path text,
  created_by_user uuid,
  created_by_ai_run uuid,
  created_at timestamptz not null default now(),
  unique (deliverable_id, version)
);

-- ---------------------------------------------------------------
-- Workflow, AI runs, prompts
-- ---------------------------------------------------------------
create table prompt_versions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id) on delete cascade,   -- null = system default
  step_key text not null,
  version int not null,
  system_prompt text not null,
  output_schema jsonb,
  model_config jsonb not null,          -- provider, model, effort, max_tokens
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  unique (tenant_id, step_key, version)
);

create table workflow_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  workflow_key text not null,
  state text not null,
  retry_count int not null default 0,
  cost_usd numeric(10, 4) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table step_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  workflow_run_id uuid not null references workflow_runs(id) on delete cascade,
  step_key text not null,
  attempt int not null default 1,
  idempotency_key text not null unique,   -- prevents double execution
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'failed', 'waiting_human', 'stopped_budget')),
  input jsonb,
  output jsonb,
  error text,
  started_at timestamptz,
  finished_at timestamptz
);

create table ai_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  step_run_id uuid references step_runs(id) on delete set null,
  provider text not null,
  model text not null,
  prompt_version_id uuid references prompt_versions(id),
  input_tokens int,
  output_tokens int,
  cache_read_tokens int,
  images int,
  cost_usd numeric(10, 6) not null default 0,
  latency_ms int,
  stop_reason text,
  created_at timestamptz not null default now()
);

alter table deliverable_versions
  add constraint deliverable_versions_ai_run_fk foreign key (created_by_ai_run) references ai_runs(id);

create table budgets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  scope text not null check (scope in ('tenant_daily', 'tenant_monthly', 'project')),
  project_id uuid references projects(id) on delete cascade,
  limit_usd numeric(10, 2) not null
);

-- ---------------------------------------------------------------
-- Quality and knowledge
-- ---------------------------------------------------------------
create table rubrics (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id) on delete cascade,   -- null = system default
  genre text not null,
  version int not null,
  criteria jsonb not null,
  pass_score int not null default 80,
  unique (tenant_id, genre, version)
);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  deliverable_version_id uuid not null references deliverable_versions(id) on delete cascade,
  reviewer_type text not null check (reviewer_type in ('machine', 'ai', 'human')),
  reviewer_user uuid,
  ai_run_id uuid references ai_runs(id),
  rubric_id uuid references rubrics(id),
  scores jsonb,
  total int,
  verdict text not null check (verdict in ('pass', 'revise', 'reject', 'approve')),
  issues jsonb not null default '[]',   -- [{layerId, criterion, problem, suggestion, blocking}]
  created_at timestamptz not null default now()
);

create table feedback (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  deliverable_version_id uuid not null references deliverable_versions(id) on delete cascade,
  author_id uuid,
  raw_text text not null,
  target_layer_ids text[] not null default '{}',
  category text[],             -- typography, color, layout, copy, photo, ai_look, ...
  problem text,
  direction text,
  scope_candidate text check (scope_candidate in ('project', 'brand', 'genre')),
  after_version_id uuid references deliverable_versions(id),
  promoted_rule_id uuid references brand_rules(id),
  created_at timestamptz not null default now()
);

alter table brand_rules add column source_feedback_id uuid references feedback(id);

create table design_references (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  kind text not null,
  source_url text,
  asset_id uuid references assets(id),
  analysis jsonb,
  tags text[] not null default '{}',
  rights_note text,
  created_at timestamptz not null default now()
);

create table research_findings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  project_id uuid references projects(id) on delete set null,
  source text not null check (source in ('grok_manual', 'grok_api', 'claude', 'human')),
  claim text not null,
  urls text[] not null default '{}',
  fetched_at timestamptz not null default now(),
  confidence text check (confidence in ('low', 'medium', 'high'))
);

create table outcomes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  deliverable_version_id uuid not null references deliverable_versions(id) on delete cascade,
  source text not null,
  metric text not null,
  value numeric not null,
  period_start date,
  period_end date,
  context jsonb not null default '{}'   -- targeting, budget, placement: needed to avoid crediting design alone
);

create table audit_logs (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references tenants(id) on delete cascade,
  actor uuid,
  action text not null,
  target_table text,
  target_id uuid,
  detail jsonb,
  at timestamptz not null default now()
);

-- Export guard: any version whose document references an asset that is not rights-verified.
create view export_blockers with (security_invoker = true) as
select v.id as deliverable_version_id, a.id as asset_id, a.rights
from deliverable_versions v
cross join lateral jsonb_path_query(v.document, 'strict $.**.assetId') as ref(asset_id)
join assets a on a.id::text = ref.asset_id #>> '{}'
where a.rights <> 'verified';

-- ---------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------
alter table tenants enable row level security;
alter table members enable row level security;

create policy tenants_read on tenants for select using (is_member(id));
create policy members_read on members for select using (is_member(tenant_id));
create policy members_manage on members for all
  using (is_owner(tenant_id)) with check (is_owner(tenant_id));

-- Standard policy set: members read, non-viewers write.
do $$
declare t text;
begin
  foreach t in array array[
    'clients', 'brands', 'assets', 'brand_assets', 'channels', 'projects', 'briefs',
    'deliverables', 'deliverable_versions', 'workflow_runs', 'step_runs', 'ai_runs',
    'budgets', 'reviews', 'feedback', 'design_references', 'research_findings', 'outcomes'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select using (is_member(tenant_id))', t || '_read', t);
    execute format('create policy %I on %I for insert with check (can_write(tenant_id))', t || '_insert', t);
    execute format('create policy %I on %I for update using (can_write(tenant_id)) with check (can_write(tenant_id))', t || '_update', t);
    execute format('create policy %I on %I for delete using (can_write(tenant_id))', t || '_delete', t);
  end loop;
end $$;

-- Rules: only owners/directors may create or approve them.
alter table brand_rules enable row level security;
create policy brand_rules_read on brand_rules for select using (is_member(tenant_id));
create policy brand_rules_write on brand_rules for all
  using (can_direct(tenant_id)) with check (can_direct(tenant_id));

-- Prompts and rubrics: system defaults (tenant_id null) readable by all signed-in users.
alter table prompt_versions enable row level security;
create policy prompt_versions_read on prompt_versions for select
  using (tenant_id is null or is_member(tenant_id));
create policy prompt_versions_write on prompt_versions for all
  using (tenant_id is not null and can_direct(tenant_id))
  with check (tenant_id is not null and can_direct(tenant_id));

alter table rubrics enable row level security;
create policy rubrics_read on rubrics for select using (tenant_id is null or is_member(tenant_id));
create policy rubrics_write on rubrics for all
  using (tenant_id is not null and can_direct(tenant_id))
  with check (tenant_id is not null and can_direct(tenant_id));

-- Audit log: append-only for writers, readable by members.
alter table audit_logs enable row level security;
create policy audit_read on audit_logs for select using (is_member(tenant_id));
create policy audit_insert on audit_logs for insert with check (can_write(tenant_id));

-- Versions are immutable once written.
create function forbid_update() returns trigger language plpgsql as $$
begin
  raise exception '% rows are immutable; insert a new version instead', tg_table_name;
end $$;

create trigger deliverable_versions_immutable before update on deliverable_versions
  for each row execute function forbid_update();

create index on projects (tenant_id, status);
create index on deliverable_versions (deliverable_id, version desc);
create index on step_runs (workflow_run_id);
create index on ai_runs (tenant_id, created_at);
create index on feedback (tenant_id, deliverable_version_id);
create index on brand_rules (tenant_id, brand_id, status);

-- ===== supabase/migrations/0002_vectors.sql =====
-- Similarity search for the design knowledge base (requires pgvector; enabled on Supabase).
-- Dimension is a placeholder until the embedding provider is chosen.
create extension if not exists vector;

alter table design_references add column embedding vector(1024);
alter table feedback add column embedding vector(1024);

-- Versions are immutable, so their embeddings live in a side table.
create table version_embeddings (
  deliverable_version_id uuid primary key references deliverable_versions(id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  embedding vector(1024) not null
);
alter table version_embeddings enable row level security;
create policy version_embeddings_read on version_embeddings for select using (is_member(tenant_id));
create policy version_embeddings_write on version_embeddings for all
  using (can_write(tenant_id)) with check (can_write(tenant_id));

create index on design_references using hnsw (embedding vector_cosine_ops);
create index on feedback using hnsw (embedding vector_cosine_ops);
create index on version_embeddings using hnsw (embedding vector_cosine_ops);

-- ===== supabase/migrations/0003_onboarding.sql =====
-- First-run setup: a signed-in user who belongs to no workspace creates one and becomes its owner.
-- Internal use only. Before SaaS (Phase 7) replace this with invitations and sign-up controls.
create function create_workspace(workspace_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  new_id uuid;
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  if exists (select 1 from members where user_id = uid) then
    raise exception 'you already belong to a workspace' using errcode = '42501';
  end if;
  if coalesce(btrim(workspace_name), '') = '' then
    raise exception 'workspace name is required' using errcode = '22023';
  end if;

  insert into tenants (name) values (btrim(workspace_name)) returning id into new_id;
  insert into members (tenant_id, user_id, role) values (new_id, uid, 'owner');
  insert into audit_logs (tenant_id, actor, action, target_table, target_id)
    values (new_id, uid, 'workspace.create', 'tenants', new_id);
  return new_id;
end $$;

revoke all on function create_workspace(text) from public;
grant execute on function create_workspace(text) to authenticated;

-- Create a client and its first brand in one step (used by the brand form).
create function create_brand(
  p_tenant uuid, p_client_id uuid, p_client_name text, p_brand_name text,
  p_tone text, p_photo_direction text, p_colors text[]
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  cid uuid := p_client_id;
  bid uuid;
  c text;
begin
  if cid is null then
    insert into clients (tenant_id, name) values (p_tenant, btrim(p_client_name)) returning id into cid;
  end if;
  insert into brands (tenant_id, client_id, name, tone, photo_direction)
    values (p_tenant, cid, btrim(p_brand_name), p_tone, p_photo_direction) returning id into bid;
  foreach c in array coalesce(p_colors, '{}') loop
    insert into brand_assets (tenant_id, brand_id, kind, value) values (p_tenant, bid, 'color', upper(c));
  end loop;
  return bid;
end $$;

grant execute on function create_brand(uuid, uuid, text, text, text, text, text[]) to authenticated;

-- ===== supabase/migrations/0004_assets_storage.sql =====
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

-- ===== supabase/migrations/0005_research_exports.sql =====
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

-- ===== supabase/migrations/0006_banners_sites_people.sql =====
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

-- ===== supabase/migrations/0007_ai_budget.sql =====
-- Paid AI calls (image generation) reserve their cost before they start, under a lock, so two calls
-- cannot both slip under the budget. A call with no budget set does not start.

alter table ai_runs add column project_id uuid references projects(id) on delete set null;
create index ai_runs_project_idx on ai_runs (project_id);

create or replace function reserve_ai_run(p_project uuid, p_provider text, p_model text, p_estimate numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  p projects;
  spent numeric;
  month_limit numeric;
  month_spent numeric;
  run_id uuid;
begin
  select * into p from projects where id = p_project for update;
  if not found or not public.can_write(p.tenant_id) then
    raise exception 'project not found' using errcode = '42501';
  end if;
  if p_estimate is null or p_estimate < 0 then
    raise exception 'estimate must be given' using errcode = '22023';
  end if;
  if p.budget_usd is null then
    raise exception 'no AI budget is set for this project; a director sets one first' using errcode = 'P0001';
  end if;
  select coalesce(sum(cost_usd), 0) into spent from ai_runs where project_id = p.id;
  if spent + p_estimate > p.budget_usd then
    raise exception 'project AI budget exceeded: % of % USD used', round(spent, 4), p.budget_usd using errcode = 'P0001';
  end if;
  select limit_usd into month_limit from budgets where tenant_id = p.tenant_id and scope = 'tenant_monthly' order by limit_usd limit 1;
  if month_limit is not null then
    select coalesce(sum(cost_usd), 0) into month_spent from ai_runs
      where tenant_id = p.tenant_id and created_at >= date_trunc('month', now());
    if month_spent + p_estimate > month_limit then
      raise exception 'monthly AI budget exceeded: % of % USD used', round(month_spent, 4), month_limit using errcode = 'P0001';
    end if;
  end if;
  insert into ai_runs (tenant_id, project_id, provider, model, cost_usd, stop_reason)
  values (p.tenant_id, p.id, p_provider, p_model, p_estimate, 'reserved')
  returning id into run_id;
  return run_id;
end $$;

-- Settle a reserved run with what the provider reported (cost 0 if the call failed).
create or replace function finish_ai_run(p_run uuid, p_cost numeric, p_images int, p_latency_ms int, p_stop_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  r ai_runs;
begin
  select * into r from ai_runs where id = p_run for update;
  if not found or not public.can_write(r.tenant_id) or r.stop_reason is distinct from 'reserved' then
    raise exception 'no reserved run to settle' using errcode = '42501';
  end if;
  update ai_runs set cost_usd = greatest(p_cost, 0), images = p_images, latency_ms = p_latency_ms, stop_reason = p_stop_reason where id = p_run;
end $$;

grant execute on function reserve_ai_run(uuid, text, text, numeric) to authenticated;
grant execute on function finish_ai_run(uuid, numeric, int, int, text) to authenticated;

commit;
