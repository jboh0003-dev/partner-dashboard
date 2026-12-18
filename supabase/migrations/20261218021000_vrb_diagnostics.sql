alter table public.partner_vrb_sync add column attempt_id uuid, add column attempt_at timestamptz, add column diagnostic text;
