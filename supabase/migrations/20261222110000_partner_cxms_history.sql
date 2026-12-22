-- CXMS sync history + rollback. Apply manually in Supabase SQL editor;
-- the app keeps syncing without it (history archiving is best-effort,
-- rollback reports that this migration is required).
create table if not exists public.partner_cxms_history (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null unique,
  collected_at timestamptz not null,
  saved_at timestamptz not null,
  saved_by uuid not null,
  archived_at timestamptz not null default clock_timestamp(),
  orders integer,
  sales integer,
  approved_count integer,
  approved_total numeric,
  report jsonb not null check (
    jsonb_typeof(report) = 'object' and report ?& array['rows','checks','time','orders','sales','inventory']
    and jsonb_typeof(report->'rows') = 'array' and jsonb_array_length(report->'rows') > 0
    and jsonb_array_length(report->'checks') = 2
  )
);
create index if not exists partner_cxms_history_archived_idx
  on public.partner_cxms_history (archived_at desc);
alter table public.partner_cxms_history enable row level security;
revoke all on table public.partner_cxms_history from public, anon, authenticated;
grant select, insert, update, delete on table public.partner_cxms_history to service_role;

-- Archive the outgoing snapshot inside publish, keep the latest 10.
create or replace function public.publish_partner_cxms(p_report jsonb, p_admin uuid, p_expected uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_id uuid;
  source_time timestamptz := (p_report->>'time')::timestamptz;
  previous_time timestamptz;
  next_id uuid;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin') then
    raise exception 'CXMS_ADMIN_ONLY';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(4830173961024);
  select version_id, collected_at into current_id, previous_time
    from public.partner_cxms_current where singleton;
  if previous_time is not null and source_time < previous_time then
    raise exception 'CXMS_OLDER';
  end if;
  if previous_time = source_time and exists (
    select 1 from public.partner_cxms_current where singleton and report = p_report
  ) then
    return current_id;
  end if;
  if p_expected is distinct from current_id or source_time = previous_time then
    raise exception 'CXMS_CHANGED';
  end if;
  insert into public.partner_cxms_history
    (version_id, collected_at, saved_at, saved_by, orders, sales, approved_count, approved_total, report)
  select version_id, collected_at, saved_at, saved_by,
    nullif(report->>'orders','')::integer, nullif(report->>'sales','')::integer,
    nullif(report->'checks'->1->>'count','')::integer,
    nullif(report->'checks'->1->>'original','')::numeric, report
  from public.partner_cxms_current where singleton
  on conflict (version_id) do nothing;
  insert into public.partner_cxms_current (collected_at, saved_by, report)
  values (source_time, p_admin, p_report)
  on conflict (singleton) do update set
    collected_at = excluded.collected_at, version_id = excluded.version_id,
    saved_at = excluded.saved_at, saved_by = excluded.saved_by, report = excluded.report
  returning version_id into next_id;
  delete from public.partner_cxms_history
  where id not in (select id from public.partner_cxms_history order by archived_at desc limit 10);
  return next_id;
end;
$$;
revoke all on function public.publish_partner_cxms(jsonb,uuid,uuid) from public, anon, authenticated;
grant execute on function public.publish_partner_cxms(jsonb,uuid,uuid) to service_role;

-- Roll back to an archived snapshot. The outgoing current snapshot is
-- archived first, so a rollback can itself be undone. The restored
-- snapshot gets a fresh version_id; collected_at returns to the
-- archived value so the next newer sync publishes normally.
create or replace function public.rollback_partner_cxms(p_history_id uuid, p_admin uuid, p_expected uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_id uuid;
  target public.partner_cxms_history%rowtype;
  next_id uuid;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin') then
    raise exception 'CXMS_ADMIN_ONLY';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(4830173961024);
  select version_id into current_id from public.partner_cxms_current where singleton;
  if p_expected is distinct from current_id then
    raise exception 'CXMS_CHANGED';
  end if;
  select * into target from public.partner_cxms_history where id = p_history_id;
  if not found then
    raise exception 'CXMS_HISTORY_NOT_FOUND';
  end if;
  if target.version_id = current_id then
    return current_id;
  end if;
  insert into public.partner_cxms_history
    (version_id, collected_at, saved_at, saved_by, orders, sales, approved_count, approved_total, report)
  select version_id, collected_at, saved_at, saved_by,
    nullif(report->>'orders','')::integer, nullif(report->>'sales','')::integer,
    nullif(report->'checks'->1->>'count','')::integer,
    nullif(report->'checks'->1->>'original','')::numeric, report
  from public.partner_cxms_current where singleton
  on conflict (version_id) do nothing;
  insert into public.partner_cxms_current (collected_at, saved_by, report)
  values (target.collected_at, p_admin, target.report)
  on conflict (singleton) do update set
    collected_at = excluded.collected_at, version_id = excluded.version_id,
    saved_at = excluded.saved_at, saved_by = excluded.saved_by, report = excluded.report
  returning version_id into next_id;
  delete from public.partner_cxms_history
  where id not in (select id from public.partner_cxms_history order by archived_at desc limit 10);
  return next_id;
end;
$$;
revoke all on function public.rollback_partner_cxms(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.rollback_partner_cxms(uuid,uuid,uuid) to service_role;
