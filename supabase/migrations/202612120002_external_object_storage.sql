alter table public.material_files
  add column if not exists storage_provider text not null default 'supabase';

alter table public.material_files
  drop constraint if exists material_files_storage_provider_check;

update public.material_files
set storage_provider = 's3_primary'
where storage_provider = 'r2';

alter table public.material_files
  add constraint material_files_storage_provider_check
  check (storage_provider in ('supabase', 's3_primary'));

create index if not exists material_files_storage_provider_idx
  on public.material_files (storage_provider, user_id);

comment on column public.material_files.storage_provider is
  'Object storage containing the file. Existing rows remain in Supabase Storage; new rows may use the primary S3 provider.';
