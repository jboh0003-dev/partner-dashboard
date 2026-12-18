create table public.partner_vrb_sync (owner_id uuid primary key, sealed text not null, records jsonb not null, synced_at timestamptz not null default now());
alter table public.partner_vrb_sync enable row level security;
revoke all on public.partner_vrb_sync from public,anon,authenticated;
grant select,insert,update,delete on public.partner_vrb_sync to service_role;
