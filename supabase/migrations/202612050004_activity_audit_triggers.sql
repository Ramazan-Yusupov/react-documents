create or replace function public.write_activity_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid;
  event_name text;
  safe_details jsonb;
begin
  if tg_op = 'DELETE' then
    owner_id := old.user_id;
  else
    owner_id := new.user_id;
  end if;

  if tg_table_name = 'account_plans' then
    event_name := case when tg_op = 'INSERT' then 'plan.created' else 'plan.updated' end;
    safe_details := jsonb_build_object('revision', new.revision);
  elsif tg_table_name = 'material_files' then
    event_name := case when tg_op = 'INSERT' then 'file.uploaded' else 'file.deleted' end;
    if tg_op = 'DELETE' then
      safe_details := jsonb_build_object(
        'file_name', old.original_name, 'mime_type', old.mime_type,
        'size_bytes', old.size_bytes, 'material_id', old.material_id, 'day_number', old.day_number
      );
    else
      safe_details := jsonb_build_object(
        'file_name', new.original_name, 'mime_type', new.mime_type,
        'size_bytes', new.size_bytes, 'material_id', new.material_id, 'day_number', new.day_number
      );
    end if;
  elsif tg_table_name = 'conversion_jobs' then
    event_name := case
      when tg_op = 'INSERT' then 'conversion.created'
      when new.status = 'finished' then 'conversion.finished'
      when new.status = 'error' then 'conversion.failed'
      else 'conversion.status_changed'
    end;
    safe_details := jsonb_build_object(
      'input_name', new.input_name, 'input_format', new.input_format,
      'output_format', new.output_format, 'status', new.status, 'error', new.error_message
    );
  else
    return coalesce(new, old);
  end if;

  insert into public.audit_logs (
    actor_id, target_user_id, event_type, severity, entity_type, entity_id, details
  ) values (
    owner_id,
    owner_id,
    event_name,
    case when event_name = 'conversion.failed' then 'error' else 'info' end,
    tg_table_name,
    case
      when tg_table_name = 'material_files' and tg_op = 'DELETE' then old.id::text
      when tg_table_name = 'material_files' then new.id::text
      when tg_table_name = 'conversion_jobs' then new.id::text
      else owner_id::text
    end,
    safe_details
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.write_activity_audit() from public, anon, authenticated;

drop trigger if exists audit_account_plan_activity on public.account_plans;
create trigger audit_account_plan_activity
after insert or update on public.account_plans
for each row execute function public.write_activity_audit();

drop trigger if exists audit_material_file_activity on public.material_files;
create trigger audit_material_file_activity
after insert or delete on public.material_files
for each row execute function public.write_activity_audit();

drop trigger if exists audit_conversion_activity on public.conversion_jobs;
create trigger audit_conversion_activity
after insert or update of status on public.conversion_jobs
for each row execute function public.write_activity_audit();
