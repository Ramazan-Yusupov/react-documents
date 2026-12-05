create table if not exists public.conversion_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_job_id text unique,
  input_name text not null,
  input_format text not null,
  output_format text not null,
  input_size bigint not null check (input_size >= 0),
  output_size bigint,
  input_storage_path text not null,
  output_storage_path text,
  output_url text,
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'finished', 'error')),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversion_jobs_storage_owner check (
    input_storage_path like user_id::text || '/%'
  )
);

alter table public.conversion_jobs
  add column if not exists output_storage_path text;

create index if not exists conversion_jobs_user_created_idx
  on public.conversion_jobs (user_id, created_at desc);

alter table public.conversion_jobs enable row level security;

drop policy if exists "Users read own conversion jobs" on public.conversion_jobs;
drop policy if exists "Users insert own conversion jobs" on public.conversion_jobs;
drop policy if exists "Users update own conversion jobs" on public.conversion_jobs;
drop policy if exists "Users delete own conversion jobs" on public.conversion_jobs;

create policy "Users read own conversion jobs"
on public.conversion_jobs for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users insert own conversion jobs"
on public.conversion_jobs for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users update own conversion jobs"
on public.conversion_jobs for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users delete own conversion jobs"
on public.conversion_jobs for delete to authenticated
using ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public, file_size_limit)
values ('conversion-files', 'conversion-files', false, 52428800)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit;

drop policy if exists "Users read own conversion inputs" on storage.objects;
drop policy if exists "Users upload own conversion inputs" on storage.objects;
drop policy if exists "Users delete own conversion inputs" on storage.objects;
drop policy if exists "Users update own conversion files" on storage.objects;

create policy "Users read own conversion inputs"
on storage.objects for select to authenticated
using (
  bucket_id = 'conversion-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

create policy "Users upload own conversion inputs"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'conversion-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

create policy "Users update own conversion files"
on storage.objects for update to authenticated
using (
  bucket_id = 'conversion-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
)
with check (
  bucket_id = 'conversion-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

create policy "Users delete own conversion inputs"
on storage.objects for delete to authenticated
using (
  bucket_id = 'conversion-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);
