import { Navigation } from '@/widgets/navigation';
import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { PageSkeleton } from './PageSkeleton';
import { AdminAuditNotifications } from '@/features/admin';

export function AppLayout() {
  return (
    <>
      <Navigation />
      <AdminAuditNotifications />

      <main className="mx-auto w-full max-w-[78rem] min-w-0 px-3 pb-28 pt-20 sm:px-4 md:pb-10 md:pt-24">
        <Suspense fallback={<PageSkeleton />}>
          <Outlet />
        </Suspense>
      </main>
    </>
  );
}
