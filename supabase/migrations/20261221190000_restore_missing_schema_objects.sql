-- 개편 1단계: 마이그레이션에 정의 없이 코드가 참조하던 객체 복원
-- 대상: training_registrations, partner_document_verified_import_entries,
--       RPC partner_storage_usage_bytes, partner-policy-documents 버킷
--
-- 운영 DB에는 이미 존재한다고 전제한다. 재실행 안전(idempotent)하게 작성했으며,
-- 운영 DB에 적용하기 전에 실제 스키마와 대조할 것. 컬럼 구성은 코드 사용처
-- (교육 신청 업로드 route, 교육 현황 페이지, verified-batch route,
--  upload-budget, policy storage)에서 역추론했다.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. training_registrations (MS Forms 교육 신청)
--    upsert onConflict: "source_key" 이므로 source_key 유일성이 필요하다.
-- ---------------------------------------------------------------------------
create table if not exists public.training_registrations (
  id uuid primary key default gen_random_uuid(),
  training_id uuid not null references public.trainings(id) on delete cascade,
  partner_id uuid references public.partners(id) on delete set null,
  contact_id uuid references public.partner_contacts(id) on delete set null,
  company_name_raw text not null,
  attendee_name text not null,
  attendee_department text,
  attendee_position text,
  attendee_phone text,
  attendee_email text,
  registration_status text not null default 'registered',
  source_response_id text,
  source_sheet text,
  source_file text,
  source_header text,
  source_key text not null,
  match_status text,
  review_reason text,
  raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- 기존 테이블이 부분적으로만 있는 경우를 대비한 컬럼 보강 (FK는 재구축 시에만 생성)
alter table public.training_registrations
  add column if not exists training_id uuid,
  add column if not exists partner_id uuid,
  add column if not exists contact_id uuid,
  add column if not exists company_name_raw text,
  add column if not exists attendee_name text,
  add column if not exists attendee_department text,
  add column if not exists attendee_position text,
  add column if not exists attendee_phone text,
  add column if not exists attendee_email text,
  add column if not exists registration_status text default 'registered',
  add column if not exists source_response_id text,
  add column if not exists source_sheet text,
  add column if not exists source_file text,
  add column if not exists source_header text,
  add column if not exists source_key text,
  add column if not exists match_status text,
  add column if not exists review_reason text,
  add column if not exists raw_data jsonb default '{}'::jsonb,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now(),
  add column if not exists deleted_at timestamptz;

create unique index if not exists training_registrations_source_key_uidx
  on public.training_registrations (source_key);
create index if not exists training_registrations_training_idx
  on public.training_registrations (training_id);
create index if not exists training_registrations_partner_idx
  on public.training_registrations (partner_id);
create index if not exists training_registrations_created_idx
  on public.training_registrations (created_at desc);

alter table public.training_registrations enable row level security;
grant select, insert, update, delete on public.training_registrations to authenticated;
grant all on public.training_registrations to service_role;

drop policy if exists "internal users read training registrations"
  on public.training_registrations;
create policy "internal users read training registrations"
  on public.training_registrations
  for select to authenticated using (exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('admin', 'viewer', 'user')
  ));

drop policy if exists "admins manage training registrations"
  on public.training_registrations;
create policy "admins manage training registrations"
  on public.training_registrations
  for all to authenticated
  using (public.is_profile_admin())
  with check (public.is_profile_admin());

-- ---------------------------------------------------------------------------
-- 2. partner_document_verified_import_entries (verified-2026 일회성 검증 업로드)
--    조회/갱신 키는 (batch_id, sha256). 관리자 API(service role) 전용.
-- ---------------------------------------------------------------------------
create table if not exists public.partner_document_verified_import_entries (
  batch_id text not null,
  sha256 text not null,
  partner_id uuid references public.partners(id) on delete set null,
  partner_name text,
  document_type text,
  canonical_name text,
  source_filename text,
  received_date date,
  file_size bigint,
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'failed')),
  document_id uuid references public.partner_documents(id) on delete set null,
  last_error text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (batch_id, sha256)
);

alter table public.partner_document_verified_import_entries
  add column if not exists partner_id uuid,
  add column if not exists partner_name text,
  add column if not exists document_type text,
  add column if not exists canonical_name text,
  add column if not exists source_filename text,
  add column if not exists received_date date,
  add column if not exists file_size bigint,
  add column if not exists status text default 'pending',
  add column if not exists document_id uuid,
  add column if not exists last_error text,
  add column if not exists completed_at timestamptz,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

create index if not exists partner_document_verified_import_entries_batch_idx
  on public.partner_document_verified_import_entries (batch_id, partner_name, document_type);

alter table public.partner_document_verified_import_entries enable row level security;
revoke all on public.partner_document_verified_import_entries from anon, authenticated;
grant all on public.partner_document_verified_import_entries to service_role;

-- ---------------------------------------------------------------------------
-- 3. partner_storage_usage_bytes RPC (업로드 예산 확인)
--    R2 미설정 시 Supabase partner-documents 버킷 사용량을 바이트로 반환한다.
-- ---------------------------------------------------------------------------
create or replace function public.partner_storage_usage_bytes()
returns bigint
language sql
stable
security definer
set search_path = public, storage
as $$
  select coalesce(sum((metadata->>'size')::bigint), 0)::bigint
  from storage.objects
  where bucket_id = 'partner-documents';
$$;

revoke all on function public.partner_storage_usage_bytes() from public, anon;
grant execute on function public.partner_storage_usage_bytes()
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. partner-policy-documents 버킷 (정책 문서, 비공개)
--    코드의 ensurePartnerPolicyBucket과 동일한 설정(public=false).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('partner-policy-documents', 'partner-policy-documents', false)
on conflict (id) do nothing;
