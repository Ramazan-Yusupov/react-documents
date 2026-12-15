-- Subscription catalog and account subscriptions.
-- account_plans is intentionally not used here: it stores the user's workspace snapshot.

create table if not exists public.subscription_plans (
  id text primary key check (id in ('free', 'pro', 'premium', 'enterprise')),
  name text not null unique,
  price_monthly_rub integer not null check (price_monthly_rub >= 0),
  material_storage_limit_bytes bigint not null
    check (material_storage_limit_bytes between 52428800 and 1099511627776),
  max_file_size_bytes bigint not null
    check (max_file_size_bytes between 1048576 and 524288000),
  monthly_conversion_limit integer not null
    check (monthly_conversion_limit between 0 and 10000),
  features jsonb not null default '[]'::jsonb check (jsonb_typeof(features) = 'array'),
  is_public boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.subscription_plans (
  id,
  name,
  price_monthly_rub,
  material_storage_limit_bytes,
  max_file_size_bytes,
  monthly_conversion_limit,
  features,
  sort_order
)
values
  (
    'free', 'Free', 0, 104857600, 10485760, 10,
    '["100 МБ для материалов", "Файлы до 10 МБ", "10 серверных конвертаций в месяц"]'::jsonb,
    10
  ),
  (
    'pro', 'Pro', 300, 1073741824, 52428800, 100,
    '["1 ГБ для материалов", "Файлы до 50 МБ", "100 серверных конвертаций в месяц"]'::jsonb,
    20
  ),
  (
    'premium', 'Premium', 600, 5368709120, 104857600, 300,
    '["5 ГБ для материалов", "Файлы до 100 МБ", "300 серверных конвертаций в месяц"]'::jsonb,
    30
  ),
  (
    'enterprise', 'Enterprise', 0, 10737418240, 209715200, 1000,
    '["Лимиты по договору", "Файлы до 200 МБ", "Приоритетная поддержка"]'::jsonb,
    40
  )
on conflict (id) do update set
  name = excluded.name,
  price_monthly_rub = excluded.price_monthly_rub,
  material_storage_limit_bytes = excluded.material_storage_limit_bytes,
  max_file_size_bytes = excluded.max_file_size_bytes,
  monthly_conversion_limit = excluded.monthly_conversion_limit,
  features = excluded.features,
  sort_order = excluded.sort_order,
  updated_at = now();

create table if not exists public.account_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_id text not null default 'free' references public.subscription_plans(id),
  status text not null default 'active'
    check (status in ('trialing', 'active', 'past_due', 'canceled')),
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  payment_provider text,
  provider_customer_id text,
  provider_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists account_subscriptions_provider_subscription_uidx
on public.account_subscriptions (payment_provider, provider_subscription_id)
where provider_subscription_id is not null;

alter table public.subscription_plans enable row level security;
alter table public.account_subscriptions enable row level security;

revoke all on table public.subscription_plans from public, anon, authenticated;
revoke all on table public.account_subscriptions from public, anon, authenticated;
grant select on table public.subscription_plans to anon, authenticated;
grant select on table public.account_subscriptions to authenticated;

drop policy if exists "Public plans are readable" on public.subscription_plans;
create policy "Public plans are readable"
on public.subscription_plans for select to anon, authenticated
using (is_public);

drop policy if exists "Users read own subscription" on public.account_subscriptions;
create policy "Users read own subscription"
on public.account_subscriptions for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Verified sessions read subscriptions" on public.account_subscriptions;
create policy "Verified sessions read subscriptions"
on public.account_subscriptions as restrictive for select to authenticated
using ((select public.current_session_is_verified()));

create or replace function public.apply_subscription_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_plan public.subscription_plans%rowtype;
begin
  select * into selected_plan
  from public.subscription_plans
  where id = new.plan_id;

  if not found then
    raise exception 'Subscription plan % does not exist', new.plan_id;
  end if;

  insert into public.account_quotas (
    user_id,
    material_storage_limit_bytes,
    max_file_size_bytes,
    monthly_conversion_limit,
    updated_at
  )
  values (
    new.user_id,
    selected_plan.material_storage_limit_bytes,
    selected_plan.max_file_size_bytes,
    selected_plan.monthly_conversion_limit,
    now()
  )
  on conflict (user_id) do update set
    material_storage_limit_bytes = excluded.material_storage_limit_bytes,
    max_file_size_bytes = excluded.max_file_size_bytes,
    monthly_conversion_limit = excluded.monthly_conversion_limit,
    updated_at = now();

  return new;
end;
$$;

revoke all on function public.apply_subscription_quota() from public, anon, authenticated;

drop trigger if exists apply_subscription_quota_after_change on public.account_subscriptions;
create trigger apply_subscription_quota_after_change
after insert or update of plan_id on public.account_subscriptions
for each row execute function public.apply_subscription_quota();

create or replace function public.create_default_account_subscription()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.account_subscriptions (user_id, plan_id, status)
  values (new.id, 'free', 'active')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_default_account_subscription() from public, anon, authenticated;

drop trigger if exists create_account_subscription_after_signup on auth.users;
create trigger create_account_subscription_after_signup
after insert on auth.users
for each row execute function public.create_default_account_subscription();

-- Backfill subscriptions without changing existing manually configured quotas.
-- Quotas will be synchronized when a plan is changed for the first time.
alter table public.account_subscriptions disable trigger apply_subscription_quota_after_change;
insert into public.account_subscriptions (user_id, plan_id, status)
select id, 'free', 'active' from auth.users
on conflict (user_id) do nothing;
alter table public.account_subscriptions enable trigger apply_subscription_quota_after_change;

drop trigger if exists subscription_plans_set_updated_at on public.subscription_plans;
create trigger subscription_plans_set_updated_at
before update on public.subscription_plans
for each row execute function public.set_updated_at();

drop trigger if exists account_subscriptions_set_updated_at on public.account_subscriptions;
create trigger account_subscriptions_set_updated_at
before update on public.account_subscriptions
for each row execute function public.set_updated_at();

