alter table public.user_feature_access
drop constraint if exists user_feature_access_feature_key_check;

alter table public.user_feature_access
add constraint user_feature_access_feature_key_check
check (feature_key in (
  'conversion',
  'subscriptions',
  'test_today',
  'admin_ban_users',
  'admin_manage_quotas',
  'admin_delete_users',
  'admin_manage_roles'
));
