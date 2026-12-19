-- Nasser Social media upgrade: private chat media bucket, 50 MB per file.
-- Safe/additive: does not drop or recreate application tables.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'nasser-chat-media',
  'nasser-chat-media',
  false,
  52428800,
  array['image/jpeg','image/png','image/webp','image/gif','audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav']::text[]
)
on conflict (id) do update set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Nasser chat media members can read') then
    create policy "Nasser chat media members can read"
      on storage.objects for select to authenticated
      using (
        bucket_id = 'nasser-chat-media'
        and exists (
          select 1 from public.conversation_participants cp
          where cp.conversation_id::text = (storage.foldername(name))[1]
            and cp.user_id = auth.uid()
        )
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Nasser chat media members can upload') then
    create policy "Nasser chat media members can upload"
      on storage.objects for insert to authenticated
      with check (
        bucket_id = 'nasser-chat-media'
        and (storage.foldername(name))[2] = auth.uid()::text
        and exists (
          select 1 from public.conversation_participants cp
          where cp.conversation_id::text = (storage.foldername(name))[1]
            and cp.user_id = auth.uid()
        )
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Nasser chat media owners can update') then
    create policy "Nasser chat media owners can update"
      on storage.objects for update to authenticated
      using (
        bucket_id = 'nasser-chat-media'
        and (storage.foldername(name))[2] = auth.uid()::text
        and exists (select 1 from public.conversation_participants cp where cp.conversation_id::text=(storage.foldername(name))[1] and cp.user_id=auth.uid())
      )
      with check (
        bucket_id = 'nasser-chat-media'
        and (storage.foldername(name))[2] = auth.uid()::text
        and exists (select 1 from public.conversation_participants cp where cp.conversation_id::text=(storage.foldername(name))[1] and cp.user_id=auth.uid())
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Nasser chat media owners can delete') then
    create policy "Nasser chat media owners can delete"
      on storage.objects for delete to authenticated
      using (
        bucket_id = 'nasser-chat-media'
        and (storage.foldername(name))[2] = auth.uid()::text
        and exists (select 1 from public.conversation_participants cp where cp.conversation_id::text=(storage.foldername(name))[1] and cp.user_id=auth.uid())
      );
  end if;
end $$;

commit;
