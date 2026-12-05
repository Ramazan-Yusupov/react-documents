-- Cloud file storage prepared for the current JSON plan model.
-- Apply after 202611230001_account_plans.sql.

alter table public.account_plans
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;

drop trigger if exists account_plans_set_updated_at on public.account_plans;
create trigger account_plans_set_updated_at
before update on public.account_plans
for each row execute function public.set_updated_at();

create table if not exists public.material_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  material_id text not null check (char_length(material_id) between 1 and 200),
  day_number integer not null check (day_number > 0),
  original_name text not null check (char_length(original_name) between 1 and 500),
  mime_type text not null default 'application/octet-stream'
    check (char_length(mime_type) between 1 and 255),
  size_bytes bigint not null check (size_bytes between 0 and 52428800),
  checksum_sha256 text check (
    checksum_sha256 is null or checksum_sha256 ~ '^[0-9a-f]{64}$'
  ),
  storage_path text not null,
  preview_storage_path text,
  extracted_text text,
  conversion_status text not null default 'pending'
    check (conversion_status in ('pending', 'processing', 'ready', 'unsupported', 'failed')),
  conversion_error text,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  search_document tsvector generated always as (
    to_tsvector('simple', coalesce(original_name, '') || ' ' || coalesce(extracted_text, ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint material_files_storage_path_owner check (
    storage_path like user_id::text || '/%'
  ),
  constraint material_files_preview_path_owner check (
    preview_storage_path is null or preview_storage_path like user_id::text || '/%'
  ),
  unique (user_id, storage_path)
);

create index if not exists material_files_user_id_idx
  on public.material_files using btree (user_id);
create index if not exists material_files_user_material_idx
  on public.material_files using btree (user_id, material_id, day_number);
create index if not exists material_files_search_idx
  on public.material_files using gin (search_document);
create index if not exists material_files_checksum_idx
  on public.material_files using btree (user_id, checksum_sha256)
  where checksum_sha256 is not null;

drop trigger if exists material_files_set_updated_at on public.material_files;
create trigger material_files_set_updated_at
before update on public.material_files
for each row execute function public.set_updated_at();

alter table public.material_files enable row level security;
revoke all on table public.material_files from public, anon, authenticated;
grant select, insert, update, delete on table public.material_files to authenticated;

drop policy if exists "read own material files" on public.material_files;
drop policy if exists "create own material files" on public.material_files;
drop policy if exists "update own material files" on public.material_files;
drop policy if exists "delete own material files" on public.material_files;

create policy "read own material files"
on public.material_files for select to authenticated
using (user_id = (select auth.uid()));

create policy "create own material files"
on public.material_files for insert to authenticated
with check (user_id = (select auth.uid()));

create policy "update own material files"
on public.material_files for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "delete own material files"
on public.material_files for delete to authenticated
using (user_id = (select auth.uid()));

-- Private bucket. Every object path must start with the authenticated user id:
-- <user-id>/<file-id>/<original-name>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('material-files', 'material-files', false, 52428800, null)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "read own material objects" on storage.objects;
drop policy if exists "upload own material objects" on storage.objects;
drop policy if exists "update own material objects" on storage.objects;
drop policy if exists "delete own material objects" on storage.objects;

create policy "read own material objects"
on storage.objects for select to authenticated
using (
  bucket_id = 'material-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

create policy "upload own material objects"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'material-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

create policy "update own material objects"
on storage.objects for update to authenticated
using (
  bucket_id = 'material-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
)
with check (
  bucket_id = 'material-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

create policy "delete own material objects"
on storage.objects for delete to authenticated
using (
  bucket_id = 'material-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);
