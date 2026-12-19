-- Nasser Social: open registration with username + password + six-digit PIN.
-- Additive only. Existing profiles, Auth users, conversations, messages, friends and media remain untouched.
-- Invitation access_keys are no longer consulted by the application; this script does not delete that table.
begin;
alter table public.profiles add column if not exists pin_hash text;
alter table public.profiles add column if not exists pin_failed_attempts integer not null default 0;
alter table public.profiles add column if not exists pin_locked_until timestamptz;
commit;
