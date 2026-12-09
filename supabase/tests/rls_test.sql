-- Local check of 0001_core.sql on plain PostgreSQL.
-- Stubs Supabase's auth.uid() with a session setting, then verifies tenant isolation,
-- viewer read-only access, version immutability and the export guard.
\set ON_ERROR_STOP on

create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('test.uid', true), '')::uuid
$$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'app_user') then
    create role app_user in role authenticated;
  end if;
end $$;

grant authenticated to app_user;
\i supabase/migrations/0001_core.sql
\i supabase/migrations/0003_onboarding.sql

grant usage on schema public, auth to app_user;
grant all on all tables in schema public to app_user;
grant usage on all sequences in schema public to app_user;
grant execute on all functions in schema auth to app_user;

-- Fixtures (as superuser, bypassing RLS)
insert into tenants (id, name) values
  ('00000000-0000-0000-0000-00000000000a', 'Tenant A'),
  ('00000000-0000-0000-0000-00000000000b', 'Tenant B');
insert into members values
  ('00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'director'),
  ('00000000-0000-0000-0000-00000000000a', '22222222-2222-2222-2222-222222222222', 'client_viewer'),
  ('00000000-0000-0000-0000-00000000000b', '33333333-3333-3333-3333-333333333333', 'owner');
insert into clients (id, tenant_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Client of A'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Client of B');

set role app_user;

-- 1. A director in tenant A sees only tenant A's client.
set test.uid = '11111111-1111-1111-1111-111111111111';
do $$ begin
  assert (select count(*) from clients) = 1, 'director should see exactly 1 client';
  assert (select name from clients) = 'Client of A', 'director sees wrong tenant';
end $$;

-- 2. The director cannot write into tenant B.
do $$ begin
  begin
    insert into clients (tenant_id, name) values ('00000000-0000-0000-0000-00000000000b', 'x');
    raise exception 'cross-tenant insert was allowed';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 3. A client viewer can read but not write.
set test.uid = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from clients) = 1, 'viewer should read tenant A';
  begin
    insert into clients (tenant_id, name) values ('00000000-0000-0000-0000-00000000000a', 'x');
    raise exception 'viewer insert was allowed';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4. Viewers cannot create brand rules; directors can.
do $$ begin
  begin
    insert into brand_rules (tenant_id, kind, rule) values ('00000000-0000-0000-0000-00000000000a', 'must', 'x');
    raise exception 'viewer created a rule';
  exception when insufficient_privilege then null;
  end;
end $$;
set test.uid = '11111111-1111-1111-1111-111111111111';
insert into brand_rules (tenant_id, kind, rule)
  values ('00000000-0000-0000-0000-00000000000a', 'must_not', 'Do not change brand colors');

-- 5. Versions are immutable, and unverified assets block export.
insert into brands (id, tenant_id, client_id, name) values
  ('b0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'Brand A');
insert into projects (id, tenant_id, client_id, brand_id, genre, title) values
  ('d0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a',
   'b0000000-0000-0000-0000-00000000000a', 'youtube_thumbnail', 'Test video');
insert into deliverables (id, tenant_id, project_id, kind) values
  ('e0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000a', 'thumbnail');
insert into assets (id, tenant_id, kind, storage_path, origin) values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'cutout', 'a/cut.png', 'upload');
insert into deliverable_versions (id, tenant_id, deliverable_id, version, document) values
  ('f0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'e0000000-0000-0000-0000-00000000000a', 1,
   '{"layers":[{"id":"person","type":"image","assetId":"a0000000-0000-0000-0000-00000000000a"}]}');

do $$ begin
  assert (select count(*) from export_blockers) = 1, 'unverified asset should block export';
  begin
    update deliverable_versions set render_path = 'x';
    raise exception 'version update was allowed';
  exception when raise_exception then
    if sqlerrm not like '%immutable%' then raise; end if;
  end;
end $$;

-- 6. Tenant B's owner sees none of tenant A's data.
set test.uid = '33333333-3333-3333-3333-333333333333';
do $$ begin
  assert (select count(*) from projects) = 0, 'tenant B sees tenant A projects';
  assert (select count(*) from brand_rules) = 0, 'tenant B sees tenant A rules';
  assert (select count(*) from export_blockers) = 0, 'tenant B sees tenant A blockers';
end $$;

-- 7. Onboarding: a user with no workspace creates one and becomes owner; only once.
set test.uid = '44444444-4444-4444-4444-444444444444';
do $$
declare t uuid; b uuid;
begin
  t := create_workspace('New studio');
  assert (select role from members where tenant_id = t) = 'owner', 'creator should be owner';
  begin
    perform create_workspace('Second');
    raise exception 'second workspace was allowed';
  exception when insufficient_privilege then null;
  end;
  -- create_brand runs with the caller's rights, so RLS still applies.
  b := create_brand(t, null, 'Client C', 'Channel C', 'calm', null, array['#1a1a1a', '#d7262f']);
  assert (select count(*) from brand_assets where brand_id = b) = 2, 'colors should be stored';
  assert (select value from brand_assets where brand_id = b order by value limit 1) = '#1A1A1A', 'colors uppercased';
  begin
    perform create_brand('00000000-0000-0000-0000-00000000000a', null, 'x', 'y', null, null, null);
    raise exception 'create_brand wrote into another tenant';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select 'ALL RLS TESTS PASSED' as result;
