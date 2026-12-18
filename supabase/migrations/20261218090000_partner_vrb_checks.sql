create table public.partner_vrb_checks(owner_id uuid references public.partner_vrb_sync(owner_id) on delete cascade, slot int, payload jsonb not null, primary key(owner_id,slot));
alter table public.partner_vrb_checks enable row level security;
revoke all on public.partner_vrb_checks from public,anon,authenticated;
grant all on public.partner_vrb_checks to service_role;
