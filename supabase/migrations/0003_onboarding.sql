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
