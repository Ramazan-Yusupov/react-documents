create or replace function public.admin_dashboard_analytics(period_days integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with settings as (
    select
      case when period_days in (7, 30, 90) then period_days else 30 end as days,
      (timezone('Europe/Moscow', now()))::date as today
  ),
  dates as (
    select generated::date as day
    from settings,
      generate_series(
        settings.today - (settings.days - 1),
        settings.today,
        interval '1 day'
      ) as generated
  ),
  audit_by_day as (
    select
      (created_at at time zone 'Europe/Moscow')::date as day,
      count(*) as events,
      count(*) filter (where severity = 'info') as info,
      count(*) filter (where severity = 'warning') as warning,
      count(*) filter (where severity in ('error', 'critical')) as errors
    from public.audit_logs, settings
    where created_at >= (settings.today - (settings.days - 1))::timestamp at time zone 'Europe/Moscow'
    group by 1
  ),
  users_by_day as (
    select
      (created_at at time zone 'Europe/Moscow')::date as day,
      count(*) as registrations
    from public.user_roles, settings
    where created_at >= (settings.today - (settings.days - 1))::timestamp at time zone 'Europe/Moscow'
    group by 1
  ),
  files_by_day as (
    select
      (created_at at time zone 'Europe/Moscow')::date as day,
      count(*) as files,
      coalesce(sum(size_bytes), 0) as file_bytes
    from public.material_files, settings
    where created_at >= (settings.today - (settings.days - 1))::timestamp at time zone 'Europe/Moscow'
    group by 1
  ),
  conversions_by_day as (
    select
      (created_at at time zone 'Europe/Moscow')::date as day,
      count(*) as conversions,
      count(*) filter (where status = 'finished') as conversion_finished,
      count(*) filter (where status = 'error') as conversion_errors
    from public.conversion_jobs, settings
    where created_at >= (settings.today - (settings.days - 1))::timestamp at time zone 'Europe/Moscow'
    group by 1
  ),
  file_formats as (
    select
      case
        when position('.' in original_name) > 0
          then upper(regexp_replace(original_name, '^.*\.', ''))
        else 'БЕЗ РАСШИРЕНИЯ'
      end as format,
      count(*) as files,
      coalesce(sum(size_bytes), 0) as size_bytes
    from public.material_files
    group by 1
    order by files desc, format
    limit 8
  ),
  daily as (
    select
      dates.day,
      coalesce(audit_by_day.events, 0) as events,
      coalesce(audit_by_day.info, 0) as info,
      coalesce(audit_by_day.warning, 0) as warning,
      coalesce(audit_by_day.errors, 0) as errors,
      coalesce(users_by_day.registrations, 0) as registrations,
      coalesce(files_by_day.files, 0) as files,
      coalesce(files_by_day.file_bytes, 0) as file_bytes,
      coalesce(conversions_by_day.conversions, 0) as conversions,
      coalesce(conversions_by_day.conversion_finished, 0) as conversion_finished,
      coalesce(conversions_by_day.conversion_errors, 0) as conversion_errors
    from dates
    left join audit_by_day using (day)
    left join users_by_day using (day)
    left join files_by_day using (day)
    left join conversions_by_day using (day)
    order by dates.day
  )
  select jsonb_build_object(
    'periodDays', (select days from settings),
    'timezone', 'Europe/Moscow',
    'generatedAt', now(),
    'fileFormats', coalesce((
      select jsonb_agg(jsonb_build_object(
        'format', format,
        'files', files,
        'sizeBytes', size_bytes
      ) order by files desc, format)
      from file_formats
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'date', day,
        'events', events,
        'info', info,
        'warning', warning,
        'errors', errors,
        'registrations', registrations,
        'files', files,
        'fileBytes', file_bytes,
        'conversions', conversions,
        'conversionFinished', conversion_finished,
        'conversionErrors', conversion_errors
      ) order by day)
      from daily
    ), '[]'::jsonb),
    'totals', (
      select jsonb_build_object(
        'events', coalesce(sum(events), 0),
        'info', coalesce(sum(info), 0),
        'warning', coalesce(sum(warning), 0),
        'errors', coalesce(sum(errors), 0),
        'registrations', coalesce(sum(registrations), 0),
        'files', coalesce(sum(files), 0),
        'fileBytes', coalesce(sum(file_bytes), 0),
        'conversions', coalesce(sum(conversions), 0),
        'conversionFinished', coalesce(sum(conversion_finished), 0),
        'conversionErrors', coalesce(sum(conversion_errors), 0)
      )
      from daily
    )
  );
$$;

revoke all on function public.admin_dashboard_analytics(integer)
  from public, anon, authenticated;
grant execute on function public.admin_dashboard_analytics(integer) to service_role;

create index if not exists user_roles_created_at_idx
  on public.user_roles (created_at desc);
create index if not exists material_files_created_at_idx
  on public.material_files (created_at desc);
create index if not exists conversion_jobs_created_at_idx
  on public.conversion_jobs (created_at desc);
