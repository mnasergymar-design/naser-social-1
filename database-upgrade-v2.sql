-- Nasser Social - additive upgrade v2
-- Safe intent: adds columns/tables/indexes only. Does NOT drop or replace existing data/tables.
-- Run once in Supabase SQL Editor. Existing accounts, chats, messages and access keys are preserved.

begin;

-- Message features: replies, request de-duplication, and global deletion marker.
alter table public.messages
  add column if not exists reply_to_message_id uuid,
  add column if not exists client_message_id uuid,
  add column if not exists deleted_for_everyone_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'messages_reply_to_message_id_fkey'
      and conrelid = 'public.messages'::regclass
  ) then
    alter table public.messages
      add constraint messages_reply_to_message_id_fkey
      foreign key (reply_to_message_id) references public.messages(id)
      on delete set null;
  end if;
end $$;

create unique index if not exists messages_sender_client_message_unique
  on public.messages(sender_id, client_message_id)
  where client_message_id is not null;

create index if not exists messages_reply_to_message_id_idx
  on public.messages(reply_to_message_id)
  where reply_to_message_id is not null;

-- Per-user conversation hiding. This does not delete conversations or messages.
alter table public.conversation_participants
  add column if not exists hidden_at timestamptz;

-- Friend requests. A request is only active while status = 'pending'.
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint friend_requests_distinct_users check (sender_id <> receiver_id)
);

create unique index if not exists friend_requests_one_pending_direction
  on public.friend_requests(sender_id, receiver_id)
  where status = 'pending';
create index if not exists friend_requests_receiver_status_idx
  on public.friend_requests(receiver_id, status, created_at desc);
create index if not exists friend_requests_sender_status_idx
  on public.friend_requests(sender_id, status, created_at desc);

-- Directed blocks. Either direction blocks communication between the two users.
create table if not exists public.user_blocks (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint user_blocks_distinct_users check (blocker_id <> blocked_id),
  constraint user_blocks_unique_pair unique (blocker_id, blocked_id)
);
create index if not exists user_blocks_blocked_id_idx
  on public.user_blocks(blocked_id);

-- Hide a message from one user's view without affecting the other participant.
create table if not exists public.message_user_deletions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  deleted_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists message_user_deletions_user_idx
  on public.message_user_deletions(user_id, deleted_at desc);

-- These tables are accessed only by trusted server endpoints using the service role.
-- No browser-facing policies are created; RLS denies anon/authenticated access.
alter table public.friend_requests enable row level security;
alter table public.user_blocks enable row level security;
alter table public.message_user_deletions enable row level security;

-- Avatar storage bucket. Existing bucket settings are not overwritten.
insert into storage.buckets (id, name, public)
values ('nasser-avatars', 'nasser-avatars', true)
on conflict (id) do nothing;

-- Public read is needed to display profile pictures. Upload/change/delete is limited
-- to a folder named with the authenticated user's own UUID.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Nasser avatars are publicly readable'
  ) then
    create policy "Nasser avatars are publicly readable"
      on storage.objects for select
      to public
      using (bucket_id = 'nasser-avatars');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Users upload their own Nasser avatar'
  ) then
    create policy "Users upload their own Nasser avatar"
      on storage.objects for insert
      to authenticated
      with check (
        bucket_id = 'nasser-avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Users update their own Nasser avatar'
  ) then
    create policy "Users update their own Nasser avatar"
      on storage.objects for update
      to authenticated
      using (
        bucket_id = 'nasser-avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      with check (
        bucket_id = 'nasser-avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Users delete their own Nasser avatar'
  ) then
    create policy "Users delete their own Nasser avatar"
      on storage.objects for delete
      to authenticated
      using (
        bucket_id = 'nasser-avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;
end $$;

commit;

-- Note: API code must still verify conversation membership, friendship and block state.
-- This SQL alone does not enable the new UI or endpoints.
