-- Table access for signed-in users through the Data API.
-- Newer Supabase projects no longer grant public tables to API roles by default,
-- so grant them explicitly. Row level security still decides which rows each user sees.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
