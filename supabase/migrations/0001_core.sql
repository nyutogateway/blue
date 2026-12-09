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
