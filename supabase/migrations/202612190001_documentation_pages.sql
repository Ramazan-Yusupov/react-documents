create table if not exists public.documentation_pages (
  slug text primary key,
  content jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.documentation_pages enable row level security;

drop policy if exists "Authenticated users can read documentation" on public.documentation_pages;
create policy "Authenticated users can read documentation"
on public.documentation_pages
for select
to authenticated
using (true);

drop policy if exists "Superadmin can create documentation" on public.documentation_pages;
create policy "Superadmin can create documentation"
on public.documentation_pages
for insert
to authenticated
with check (
  exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role = 'superadmin'
      and status = 'active'
  )
);

drop policy if exists "Superadmin can update documentation" on public.documentation_pages;
create policy "Superadmin can update documentation"
on public.documentation_pages
for update
to authenticated
using (
  exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role = 'superadmin'
      and status = 'active'
  )
)
with check (
  exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role = 'superadmin'
      and status = 'active'
  )
);

grant select, insert, update on public.documentation_pages to authenticated;
