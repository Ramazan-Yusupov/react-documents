create table if not exists public.user_feature_access (
  user_id uuid not null references auth.users(id) on delete cascade,
  feature_key text not null check (feature_key in (
    'conversion',
    'subscriptions',
    'test_today',
    'admin_ban_users',
    'admin_manage_quotas',
    'admin_delete_users',
    'admin_manage_roles'
  )),
  enabled boolean not null default true,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, feature_key)
);

alter table public.user_feature_access enable row level security;
revoke all on public.user_feature_access from anon, authenticated;
grant select on public.user_feature_access to authenticated;

drop policy if exists "Users read own feature access" on public.user_feature_access;
create policy "Users read own feature access"
on public.user_feature_access
for select
to authenticated
using (
  user_id = auth.uid()
  and public.current_session_is_verified()
);

create or replace function public.touch_user_feature_access_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists user_feature_access_updated_at on public.user_feature_access;
create trigger user_feature_access_updated_at
before update on public.user_feature_access
for each row execute function public.touch_user_feature_access_updated_at();

-- Сохраняем уже действующие возможности ADMIN после перехода на персональные доступы.
insert into public.user_feature_access (user_id, feature_key, enabled, granted_by)
select user_id, feature_key, true, user_id
from public.user_roles
cross join (values ('conversion'), ('subscriptions')) as features(feature_key)
where role = 'admin'
on conflict (user_id, feature_key) do update
set enabled = true, updated_at = now();
