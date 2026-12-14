import { Navigation } from '@/widgets/navigation';
import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { PageSkeleton } from './PageSkeleton';
import { AdminAuditNotifications } from '@/features/admin';
import { useLocation } from 'react-router-dom';
import { PAGES } from '@/shared/config';
import { cn } from '@/shared/lib';

export function AppLayout() {
  const location = useLocation();
  const dashboard = location.pathname.startsWith(PAGES.ADMIN);
  return (
    <>
      <Navigation />
      <AdminAuditNotifications />

      <main
        className={cn(
          'mx-auto w-full min-w-0 px-3 pb-28 pt-20 sm:px-4 md:pb-10 md:pt-24',
          dashboard ? 'max-w-none px-0 pb-0 pt-16 sm:px-0 md:pb-0 md:pt-16' : 'max-w-[78rem]',
        )}
      >
        <Suspense fallback={<PageSkeleton />}>
          <Outlet />
        </Suspense>
      </main>
    </>
  );
}
