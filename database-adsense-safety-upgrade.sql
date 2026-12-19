-- Nasser Social: user reporting queue. Additive only; preserves existing data.
begin;
create table if not exists public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('harassment','spam','impersonation','inappropriate_media','threats','other')),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'pending' check (status in ('pending','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now(),
  constraint user_reports_not_self check (reporter_id <> reported_user_id)
);
create index if not exists user_reports_status_created_idx on public.user_reports(status, created_at desc);
create index if not exists user_reports_reporter_created_idx on public.user_reports(reporter_id, created_at desc);
alter table public.user_reports enable row level security;
-- Reports are written/read only by trusted server functions using the service role.
commit;
