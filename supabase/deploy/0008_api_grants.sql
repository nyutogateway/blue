begin;
-- Safety: stop if any public table lacks row level security.
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity) then
    raise exception 'a public table has no row level security; nothing was granted';
  end if;
end $$;
-- Table access for signed-in users through the Data API.
-- Newer Supabase projects no longer grant public tables to API roles by default,
-- so grant them explicitly. Row level security still decides which rows each user sees.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
commit;

-- Check: your workspace should be listed here.
select t.name, m.role, m.created_at from members m join tenants t on t.id = m.tenant_id;
