create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin', 'superadmin')),
  status text not null default 'active' check (status in ('active', 'banned')),
  banned_until timestamptz,
  ban_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_roles
  add column if not exists role text not null default 'user',
  add column if not exists status text not null default 'active',
  add column if not exists banned_until timestamptz,
  add column if not exists ban_reason text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.user_roles enable row level security;
revoke all on table public.user_roles from public, anon, authenticated;
grant select on table public.user_roles to authenticated;

drop policy if exists "Users read own role" on public.user_roles;
create policy "Users read own role"
on public.user_roles for select to authenticated
using ((select auth.uid()) = user_id);

create or replace function public.create_default_user_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_roles (user_id, role)
  values (new.id, 'user')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_default_user_role() from public, anon, authenticated;

drop trigger if exists create_user_role_after_signup on auth.users;
create trigger create_user_role_after_signup
after insert on auth.users
for each row execute function public.create_default_user_role();

insert into public.user_roles (user_id, role)
select id, 'user' from auth.users
on conflict (user_id) do nothing;

-- Владелец проекта. Повторный запуск миграции восстанавливает защищённую роль.
insert into public.user_roles (user_id, role, status, banned_until, ban_reason)
select id, 'superadmin', 'active', null, null
from auth.users
where lower(email) = 'frontenddev747@gmail.com'
on conflict (user_id) do update set
  role = 'superadmin',
  status = 'active',
  banned_until = null,
  ban_reason = null,
  updated_at = now();

create or replace function public.current_user_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid())
      and role in ('admin', 'superadmin')
      and status = 'active'
  );
$$;

revoke all on function public.current_user_is_admin() from public, anon;
grant execute on function public.current_user_is_admin() to authenticated;

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  severity text not null default 'info' check (severity in ('info', 'warning', 'error', 'critical')),
  entity_type text,
  entity_id text,
  request_id uuid not null default gen_random_uuid(),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_target_idx on public.audit_logs (target_user_id, created_at desc);
create index if not exists audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);
create index if not exists audit_logs_event_idx on public.audit_logs (event_type, created_at desc);

alter table public.audit_logs enable row level security;
revoke all on table public.audit_logs from public, anon, authenticated;
grant select on table public.audit_logs to authenticated;

drop policy if exists "Admins read audit logs" on public.audit_logs;
create policy "Admins read audit logs"
on public.audit_logs for select to authenticated
using ((select public.current_user_is_admin()));

-- Записи аудита создаются только серверными функциями с service role.
-- UPDATE и DELETE намеренно не выдаются даже администраторам.
