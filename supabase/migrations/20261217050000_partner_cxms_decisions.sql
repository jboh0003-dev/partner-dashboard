create table public.partner_cxms_decisions (
 sale_key text not null, revision int not null, decision jsonb not null, editor uuid not null, edited_at timestamptz not null default now(), primary key(sale_key,revision)
);
alter table public.partner_cxms_decisions enable row level security;
revoke all on public.partner_cxms_decisions from public,anon,authenticated;
grant select,insert on public.partner_cxms_decisions to service_role;
