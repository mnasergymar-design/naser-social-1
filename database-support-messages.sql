-- Nasser Social: private contact inbox (run once in Supabase SQL Editor)
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null check (char_length(subject) between 3 and 100),
  body text not null check (char_length(body) between 10 and 3000),
  admin_reply text,
  status text not null default 'new' check (status in ('new','replied')),
  created_at timestamptz not null default now(),
  replied_at timestamptz
);
create index if not exists support_messages_user_created_idx
  on public.support_messages(user_id, created_at desc);
create index if not exists support_messages_created_idx
  on public.support_messages(created_at desc);
alter table public.support_messages enable row level security;
-- No client-side policies: all access is through server endpoints using the service role
-- after verifying the authenticated user and, for inbox/replies, ADMIN_USER_ID.
revoke all on public.support_messages from anon, authenticated;
grant all on public.support_messages to service_role;
