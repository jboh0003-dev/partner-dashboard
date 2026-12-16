-- Short-lived one-use grants. Only a server-verified administrator can approve.
create table public.partner_cxms_grants (
  proof text primary key check (proof ~ '^[a-f0-9]{64}$'),
  admin_id uuid not null references public.profiles(id) on delete cascade,
  expected_version uuid,
  expires_at timestamptz not null default (now()+interval '5 minutes')
);
alter table public.partner_cxms_grants enable row level security;
revoke all on public.partner_cxms_grants from public,anon,authenticated;
grant select,insert,delete on public.partner_cxms_grants to service_role;
create index partner_cxms_grants_expiry on public.partner_cxms_grants(expires_at);

