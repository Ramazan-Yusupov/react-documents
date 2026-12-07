import { ScrollToTop } from '@/shared/hooks/useScrollToTop';
import { AccountWorkspace } from '@/features/account';
import { CalendarPlanBootstrap } from '@/features/calendar-plan';
import { Toaster } from '@/shared/ui';
import type { ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <AccountWorkspace>
        <CalendarPlanBootstrap />
        {children}
      </AccountWorkspace>
      <Toaster />
    </BrowserRouter>
  );
}
