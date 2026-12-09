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
