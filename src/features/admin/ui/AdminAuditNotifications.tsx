import { useEffect } from 'react';

import { useUserRole } from '@/features/account';
import { supabase } from '@/shared/config/supabase';

export const ADMIN_NOTIFICATIONS_KEY = 'admin-audit-browser-notifications';
export const ADMIN_NOTIFICATIONS_CHANGED = 'admin-audit-notifications-changed';
export const ADMIN_AUDIT_EVENT = 'admin-audit-event';

interface AuditInsert {
  id: number;
  actor_id: string | null;
  target_user_id: string | null;
  event_type: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
}

function notificationFingerprint(log: AuditInsert) {
  return [
    log.event_type,
    log.severity,
    log.actor_id ?? 'system',
    log.target_user_id ?? 'none',
    log.entity_type ?? 'none',
    log.entity_id ?? 'none',
  ].join(':');
}

function notificationTitle(severity: AuditInsert['severity']) {
  if (severity === 'critical') return 'Критическое событие безопасности';
  if (severity === 'error') return 'Ошибка в журнале безопасности';
  return 'Предупреждение в журнале безопасности';
}

function eventLabel(eventType: string) {
  const labels: Record<string, string> = {
    'admin.user_files_opened': 'Администратор открыл материалы пользователя.',
    'admin.user_file_viewed': 'Администратор просмотрел файл пользователя.',
    'admin.user_file_downloaded': 'Администратор скачал файл пользователя.',
    'admin.activated': 'Администратор активировал доступ к админ-панели.',
    'admin.activation_failed': 'Неудачная попытка открыть админ-панель.',
    'admin.code_password_failed': 'Неверный пароль при изменении кода администратора.',
    'user.role_changed': 'Изменена роль пользователя.',
    'user.feature_access_changed': 'Изменены персональные доступы пользователя.',
    'user.banned': 'Пользователь заблокирован.',
    'user.deleted': 'Пользователь удалён.',
  };
  return labels[eventType] ?? `Новое событие: ${eventType}`;
}

function notificationsEnabled() {
  return localStorage.getItem(ADMIN_NOTIFICATIONS_KEY) === '1';
}

export function AdminAuditNotifications() {
  const access = useUserRole();

  useEffect(() => {
    if (
      !supabase ||
      (access.role !== 'admin' && access.role !== 'superadmin') ||
      typeof Notification === 'undefined'
    )
      return;

    const recentlyShown = new Map<string, number>();

    const channel = supabase
      .channel('admin-audit-browser-notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'audit_logs' },
        (payload) => {
          const log = payload.new as AuditInsert;
          if (['warning', 'error', 'critical'].includes(log.severity))
            window.dispatchEvent(new CustomEvent(ADMIN_AUDIT_EVENT, { detail: log }));
          if (
            !notificationsEnabled() ||
            Notification.permission !== 'granted' ||
            !['warning', 'error', 'critical'].includes(log.severity)
          )
            return;
          const fingerprint = notificationFingerprint(log);
          const now = Date.now();
          const suppressionWindow = log.severity === 'critical' ? 15_000 : 60_000;
          const previous = recentlyShown.get(fingerprint) ?? 0;
          if (now - previous < suppressionWindow) return;
          recentlyShown.set(fingerprint, now);
          for (const [key, shownAt] of recentlyShown) {
            if (now - shownAt > 10 * 60_000) recentlyShown.delete(key);
          }
          const notification = new Notification(notificationTitle(log.severity), {
            body: `${eventLabel(log.event_type)} Войдите в админ-панель по коду и проверьте журнал.`,
            tag: `audit-${fingerprint}`,
            requireInteraction: log.severity === 'critical',
          });
          notification.onclick = (event) => {
            event.preventDefault();
            notification.close();
          };
        },
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [access.role]);

  return null;
}
