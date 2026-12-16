import {
  Activity,
  Bell,
  CalendarClock,
  FileText,
  FolderLock,
  HeartPulse,
  Home,
  LogOut,
  Package,
  Pill,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

interface NavItem {
  to: string;
  labelKey: string;
  icon: typeof Home;
  patientOnly?: boolean;
  mobile?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', labelKey: 'nav.dashboard', icon: Home, mobile: true },
  { to: '/vitals', labelKey: 'nav.vitals', icon: HeartPulse, mobile: true },
  { to: '/trends', labelKey: 'nav.trends', icon: Activity },
  { to: '/timetable', labelKey: 'nav.timetable', icon: CalendarClock, mobile: true },
  { to: '/medicines', labelKey: 'nav.medicines', icon: Pill, mobile: true },
  { to: '/stock', labelKey: 'nav.stock', icon: Package },
  { to: '/reports', labelKey: 'nav.reports', icon: FileText },
  { to: '/library', labelKey: 'nav.library', icon: FolderLock },
  { to: '/alerts', labelKey: 'nav.alerts', icon: Bell },
  { to: '/family', labelKey: 'nav.family', icon: Users, patientOnly: true },
  { to: '/settings', labelKey: 'nav.settings', icon: Settings, mobile: true },
  { to: '/audit', labelKey: 'nav.audit', icon: ShieldCheck, patientOnly: true },
];

export function AppShell() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();

  if (!user) return null;

  const visibleNav = NAV_ITEMS.filter((item) => !item.patientOnly || user.role === 'patient');
  const mobileNav = visibleNav.filter((item) => item.mobile);

  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:border-r md:border-slate-200 md:bg-white">
        <div className="border-b border-slate-200 px-5 py-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white">
              <HeartPulse className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-900 leading-tight">{t('app.name')}</h1>
              <p className="text-xs text-slate-500">{user.familyName}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
          {visibleNav.map(({ to, labelKey, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-teal-50 text-teal-800 border border-teal-200'
                    : 'text-slate-700 hover:bg-slate-100'
                }`
              }
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t(labelKey)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-3">
            <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
            <p className="text-xs text-slate-600">{t(`roles.${user.role}`)}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{t('nav.logout')}</span>
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-h-screen flex-1 flex-col">
        {/* Mobile header */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-700 text-white">
              <HeartPulse className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 leading-tight">{t('app.name')}</p>
              <p className="text-xs text-slate-500">{user.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
            aria-label={t('nav.logout')}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{t('nav.logout')}</span>
          </button>
        </header>

        <main className="flex-1 px-4 py-5 pb-24 md:px-8 md:py-7 md:pb-8">
          <div className="mx-auto max-w-5xl">
            <Outlet />
          </div>
        </main>

        {/* Mobile bottom navigation bar */}
        <nav
          className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white md:hidden"
          aria-label="Mobile navigation"
        >
          <div className="grid grid-cols-5">
            {mobileNav.map(({ to, labelKey, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-1.5 text-xs font-medium ${
                    isActive ? 'text-teal-700 bg-teal-50/70' : 'text-slate-600'
                  }`
                }
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="truncate">{t(labelKey)}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}
