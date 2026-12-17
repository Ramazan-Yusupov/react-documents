import { supabase } from '@/shared/config/supabase';
import type { FeatureKey, UserRole } from '@/features/account';

export interface AdminUser {
  id: string;
  email: string;
  createdAt: string;
  lastSignInAt: string | null;
  role: UserRole;
  status: 'active' | 'banned';
  bannedUntil: string | null;
  banReason: string | null;
  materialStorageLimitBytes: number;
  maxFileSizeBytes: number;
  monthlyConversionLimit: number;
  featureAccess: FeatureKey[];
}

export interface AuditLog {
  id: number;
  actor_id: string | null;
  target_user_id: string | null;
  event_type: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  request_id: string;
  details: Record<string, unknown>;
  created_at: string;
  notification_repeat_count?: number;
  notification_first_occurrence_at?: string;
}

export interface AdminStats {
  users: {
    total: number;
    active: number;
    banned: number;
    user: number;
    admin: number;
    superadmin: number;
  };
  files: { total: number; sizeBytes: number };
  conversions: {
    total: number;
    queued: number;
    processing: number;
    finished: number;
    error: number;
    sizeBytes: number;
  };
  activity: { events24h: number; errors24h: number; activePlans7d: number };
  generatedAt: string;
}

export interface AdminAnalyticsDay {
  date: string;
  events: number;
  info: number;
  warning: number;
  errors: number;
  registrations: number;
  files: number;
  fileBytes: number;
  conversions: number;
  conversionFinished: number;
  conversionErrors: number;
}

export type AdminAnalyticsTotals = Omit<AdminAnalyticsDay, 'date'>;

export interface AdminAnalytics {
  periodDays: 7 | 30 | 90;
  timezone: string;
  generatedAt: string;
  daily: AdminAnalyticsDay[];
  totals: AdminAnalyticsTotals;
  fileFormats: Array<{ format: string; files: number; sizeBytes: number }>;
}

export interface AdminMaterialFile {
  id: string;
  materialId: string;
  materialTitle: string | null;
  groupTitle: string | null;
  day: number;
  dayDate: string | null;
  name: string;
  type: string;
  size: number;
  createdAt: string;
}

async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Supabase не подключён.');
  const { data, error } = await supabase.functions.invoke('admin-users', { body });
  if (error || data?.error) {
    let message = data?.error || error?.message || 'Ошибка админ-панели.';
    const response = (error as { context?: unknown } | null)?.context;
    if (response instanceof Response) {
      try {
        const details = (await response.clone().json()) as { error?: string };
        if (details.error) message = details.error;
      } catch {
        // Ответ без JSON оставляет стандартное сообщение клиента Supabase.
      }
    }
    throw new Error(message);
  }
  return data as T;
}

const activationStorageKey = 'superadmin-activation';

interface StoredActivation {
  token: string;
  expiresAt: number;
}

function readActivation(): StoredActivation | null {
  try {
    const value = sessionStorage.getItem(activationStorageKey);
    if (!value) return null;
    const activation = JSON.parse(value) as StoredActivation;
    if (!activation.token || activation.expiresAt <= Date.now()) {
      sessionStorage.removeItem(activationStorageKey);
      return null;
    }
    return activation;
  } catch {
    return null;
  }
}

function activationToken() {
  return readActivation()?.token;
}

export function isSuperadminActivated() {
  return Boolean(readActivation());
}

export function clearSuperadminActivation() {
  sessionStorage.removeItem(activationStorageKey);
}

export async function activateSuperadmin(code: string) {
  const result = await invoke<{
    revealed: true;
    activationToken: string;
    expiresAt: number;
  }>({ action: 'activate-superadmin', code });
  sessionStorage.setItem(
    activationStorageKey,
    JSON.stringify({ token: result.activationToken, expiresAt: result.expiresAt }),
  );
  return result;
}

export async function verifyAdminPassword(password: string) {
  return invoke<{ setupToken: string; expiresAt: number }>({
    action: 'verify-admin-password',
    password,
  });
}

export async function setPersonalAdminCode(setupToken: string, code: string) {
  return invoke<{ success: true }>({ action: 'set-admin-code', setupToken, code });
}

export function getAdminUsers(page = 1) {
  return invoke<{
    users: AdminUser[];
    page: number;
    total: number;
    actorRole: UserRole;
    actorId: string;
    selfRevealed: boolean;
  }>({
    action: 'list',
    page,
    perPage: 50,
    activationToken: activationToken(),
  });
}

export function revealSuperadminNavigation(revealCode: string) {
  return activateSuperadmin(revealCode);
}

export function getAdminStats() {
  return invoke<{ stats: AdminStats }>({ action: 'stats', activationToken: activationToken() });
}

export function getAdminAnalytics(periodDays: 7 | 30 | 90 = 30) {
  return invoke<{ analytics: AdminAnalytics }>({
    action: 'dashboard-analytics',
    periodDays,
    activationToken: activationToken(),
  });
}

export function getAuditLogs(targetUserId?: string) {
  return invoke<{ logs: AuditLog[]; selfRevealed: boolean }>({
    action: 'logs',
    targetUserId,
    activationToken: activationToken(),
  });
}

export function getAdminNotifications() {
  return invoke<{
    notifications: AuditLog[];
    lastReadAt: string;
    unreadCount: number;
  }>({ action: 'notifications', activationToken: activationToken() });
}

export function markAdminNotificationsRead() {
  return invoke<{ success: true; lastReadAt: string; unreadCount: 0 }>({
    action: 'mark-notifications-read',
    activationToken: activationToken(),
  });
}

export function getAdminMaterialFiles(targetUserId: string, reason: string, page = 1) {
  return invoke<{ files: AdminMaterialFile[]; page: number; total: number }>({
    action: 'list-material-files',
    targetUserId,
    reason,
    page,
    perPage: 200,
    activationToken: activationToken(),
  });
}

export function getAdminMaterialFileUrl(
  targetUserId: string,
  fileId: string,
  reason: string,
  download = false,
) {
  return invoke<{ url: string; expiresIn: number }>({
    action: 'material-file-url',
    targetUserId,
    fileId,
    reason,
    download,
    activationToken: activationToken(),
  });
}

export function setAdminUserRole(targetUserId: string, role: 'user' | 'admin') {
  return invoke<{ success: true }>({
    action: 'set-role',
    targetUserId,
    role,
    activationToken: activationToken(),
  });
}

export function setAdminUserQuotas(
  targetUserId: string,
  quotas: {
    materialStorageLimitBytes: number;
    maxFileSizeBytes: number;
    monthlyConversionLimit: number;
  },
) {
  return invoke<{ success: true }>({
    action: 'set-quotas',
    targetUserId,
    ...quotas,
    activationToken: activationToken(),
  });
}

export function setAdminUserFeatureAccess(
  targetUserId: string,
  features: FeatureKey[],
  sensitiveGrantToken?: string,
) {
  return invoke<{ success: true; features: FeatureKey[] }>({
    action: 'set-feature-access',
    targetUserId,
    features,
    sensitiveGrantToken,
    activationToken: activationToken(),
  });
}

export function banAdminUser(targetUserId: string, reason: string, days: number) {
  return invoke<{ success: true }>({
    action: 'ban',
    targetUserId,
    reason,
    days,
    activationToken: activationToken(),
  });
}

export function unbanAdminUser(targetUserId: string) {
  return invoke<{ success: true }>({
    action: 'unban',
    targetUserId,
    activationToken: activationToken(),
  });
}

export function deleteAdminUser(targetUserId: string, adminCode: string) {
  return invoke<{ success: true }>({
    action: 'delete',
    targetUserId,
    adminCode,
    activationToken: activationToken(),
  });
}
