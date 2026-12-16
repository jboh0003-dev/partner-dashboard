-- The application validates and projects the export before calling this function.
-- One atomic current version. No raw export, credentials or quote files are persisted.
create table public.partner_cxms_current (
  singleton boolean primary key default true check (singleton),
  version_id uuid not null default gen_random_uuid(),
  collected_at timestamptz not null,
  saved_at timestamptz not null default clock_timestamp(),
  saved_by uuid not null,
  report jsonb not null check (
    jsonb_typeof(report) = 'object' and report ?& array['rows','checks','time','orders','sales','inventory']
    and jsonb_typeof(report->'rows') = 'array' and jsonb_array_length(report->'rows') > 0
    and jsonb_array_length(report->'checks') = 2
  )
);
alter table public.partner_cxms_current enable row level security;
revoke all on table public.partner_cxms_current from public, anon, authenticated;
grant select, insert, update on table public.partner_cxms_current to service_role;

create function public.publish_partner_cxms(p_report jsonb, p_admin uuid, p_expected uuid)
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
  insert into public.partner_cxms_current (collected_at, saved_by, report)
  values (source_time, p_admin, p_report)
  on conflict (singleton) do update set
    collected_at = excluded.collected_at, version_id = excluded.version_id,
    saved_at = excluded.saved_at, saved_by = excluded.saved_by, report = excluded.report
  returning version_id into next_id;
  return next_id;
end;
$$;
revoke all on function public.publish_partner_cxms(jsonb,uuid,uuid) from public, anon, authenticated;
grant execute on function public.publish_partner_cxms(jsonb,uuid,uuid) to service_role;

