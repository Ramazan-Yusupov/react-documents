import { PAGES } from '@/shared/config';
import { cn } from '@/shared/lib';
import { AccountAvatar, useAccount, useUserRole } from '@/features/account';
import { isSuperadminActivated } from '@/features/admin';
import { useEffect, useState, type ReactNode } from 'react';
import {
  FaArrowRightArrowLeft,
  FaChartLine,
  FaGear,
  FaListCheck,
  FaUserShield,
} from 'react-icons/fa6';
import { NavLink } from 'react-router-dom';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

const ITEMS: NavItem[] = [
  { to: PAGES.TODAY, label: 'Сегодня', icon: <FaListCheck /> },
  { to: PAGES.PROGRESS, label: 'Прогресс', icon: <FaChartLine /> },
  { to: PAGES.CONVERSION, label: 'Конвертация', icon: <FaArrowRightArrowLeft /> },
  { to: PAGES.SETTINGS, label: 'Настройки', icon: <FaGear /> },
];

/** Общая шапка с навигацией и профилем пользователя. */
export function Navigation() {
  const access = useUserRole();
  const account = useAccount();
  const accountSessionKey = account ? `${account.id}:${account.last_sign_in_at ?? ''}` : '';
  const [revealedSessionKey, setRevealedSessionKey] = useState(() =>
    isSuperadminActivated() ? accountSessionKey : '',
  );

  useEffect(() => {
    const reveal = () => setRevealedSessionKey(accountSessionKey);
    window.addEventListener('superadmin-navigation-revealed', reveal);
    return () => window.removeEventListener('superadmin-navigation-revealed', reveal);
  }, [accountSessionKey]);

  const passwordRecovery =
    new URLSearchParams(window.location.search).get('password-recovery') === '1';
  const signupConfirmed =
    new URLSearchParams(window.location.search).get('signup-confirmed') === '1';

  const items =
    access.role === 'admin' ||
    (access.role === 'superadmin' && revealedSessionKey === accountSessionKey)
      ? [...ITEMS, { to: PAGES.ADMIN, label: 'Админ', icon: <FaUserShield /> }]
      : ITEMS;
  if (passwordRecovery || signupConfirmed) return null;
  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-neutral-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
          <nav aria-label="Основная навигация" className="flex min-w-0 items-center gap-2">
            <span className="mr-2 shrink-0 font-semibold text-white">Документы</span>

            <div className="hidden items-center gap-1 md:flex">
              {items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === PAGES.TODAY}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors',
                      isActive ? 'bg-white/10 text-white' : 'text-gray-400 hover:text-white',
                    )
                  }
                >
                  {item.icon}
                  {item.label}
                </NavLink>
              ))}
            </div>
          </nav>

          <NavLink
            to={PAGES.PROFILE}
            aria-label="Открыть профиль"
            className="rounded-xl p-1 hover:bg-white/10 focus-visible:outline-blue-400"
          >
            <AccountAvatar size="sm" />
          </NavLink>
        </div>
      </header>

      <nav
        aria-label="Основная навигация"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-neutral-950/95 backdrop-blur md:hidden"
      >
        <ul className={cn('grid', items.length === 5 ? 'grid-cols-5' : 'grid-cols-4')}>
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.to === PAGES.TODAY}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center gap-1 py-2.5 text-[11px] transition-colors',
                    isActive ? 'text-blue-400' : 'text-gray-400',
                  )
                }
              >
                <span className="text-lg">{item.icon}</span>
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
