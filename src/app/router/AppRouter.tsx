import { PAGES } from '@/shared/config';
import { canUseFeature, useFeatureAccess, useUserRole, type FeatureKey } from '@/features/account';
import { lazy, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '../layouts/AppLayout';

const TodayPage = lazy(() => import('@/pages/today').then((m) => ({ default: m.TodayPage })));
const TestTodayPage = lazy(() =>
  import('@/pages/test-today').then((m) => ({ default: m.TestTodayPage })),
);

const SettingsPage = lazy(() =>
  import('@/pages/settings').then((m) => ({ default: m.SettingsPage })),
);

const ProfilePage = lazy(() => import('@/pages/profile'));
const MaterialPage = lazy(() => import('@/pages/material'));
const ConversionPage = lazy(() =>
  import('@/pages/conversion').then((m) => ({ default: m.ConversionPage })),
);
const AdminPage = lazy(() => import('@/pages/admin').then((m) => ({ default: m.AdminPage })));
const SubscriptionsPage = lazy(() =>
  import('@/pages/subscriptions').then((m) => ({ default: m.SubscriptionsPage })),
);
const DocumentationPage = lazy(() =>
  import('@/pages/documentation').then((m) => ({ default: m.DocumentationPage })),
);

function FeatureRoute({ feature, children }: { feature: FeatureKey; children: ReactNode }) {
  const role = useUserRole();
  const features = useFeatureAccess();
  if (role.isLoading || features.isLoading)
    return (
      <p role="status" className="text-gray-400">
        Проверка прав доступа…
      </p>
    );
  if (!canUseFeature(role.role, features[feature])) {
    return <Navigate to={PAGES.TODAY} replace />;
  }
  return children;
}

export function AppRouter() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path={PAGES.TODAY} element={<TodayPage />} />
        <Route path={PAGES.SETTINGS} element={<SettingsPage />} />
        <Route path={PAGES.PROFILE} element={<ProfilePage />} />
        <Route path={PAGES.DOCUMENTATION} element={<DocumentationPage />} />
        <Route
          path={PAGES.TEST_TODAY}
          element={
            <FeatureRoute feature="test_today">
              <TestTodayPage />
            </FeatureRoute>
          }
        />
        <Route
          path={PAGES.CONVERSION}
          element={
            <FeatureRoute feature="conversion">
              <ConversionPage />
            </FeatureRoute>
          }
        />
        <Route path={PAGES.ADMIN} element={<AdminPage />} />
        <Route
          path={PAGES.SUBSCRIPTIONS}
          element={
            <FeatureRoute feature="subscriptions">
              <SubscriptionsPage />
            </FeatureRoute>
          }
        />
        <Route path="/day/:day/material/:materialId" element={<MaterialPage />} />

        <Route path="*" element={<Navigate to={PAGES.TODAY} replace />} />
      </Route>
    </Routes>
  );
}
