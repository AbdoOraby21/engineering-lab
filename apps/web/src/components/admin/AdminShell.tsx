import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { LayoutDashboard, LogOut, Menu, Package, Settings, ShoppingBag, Star, Store, Users, X } from 'lucide-react';
import { api } from '../../lib/api';
import { getCurrentLang } from '../../lib/localized';
import { useAuthStore } from '../../stores/auth.store';
import LanguageSwitcher from '../layout/LanguageSwitcher';
import ThemeToggle from '../layout/ThemeToggle';
import Logo from '../layout/Logo';
import Toaster from '../ui/Toaster';

const NAV = [
  { to: '', end: true, icon: LayoutDashboard, ar: 'نظرة عامة', en: 'Overview' },
  { to: 'orders', icon: ShoppingBag, ar: 'الطلبات', en: 'Orders' },
  { to: 'catalog', icon: Package, ar: 'المنتجات', en: 'Products' },
  { to: 'reviews', icon: Star, ar: 'التقييمات', en: 'Reviews' },
  { to: 'customers', icon: Users, ar: 'العملاء', en: 'Customers' },
  { to: 'settings', icon: Settings, ar: 'الإعدادات', en: 'Settings' },
];

/** Standalone admin layout: no storefront header, footer or cart. */
export default function AdminShell() {
  const { lang } = useParams<{ lang: string }>();
  const currentLang = getCurrentLang(lang);
  const isAr = currentLang === 'ar';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const clearSession = useAuthStore((state) => state.clear);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.documentElement.lang = currentLang;
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  }, [currentLang, isAr]);

  async function logout() {
    await api.post('/auth/logout').catch(() => undefined);
    clearSession();
    queryClient.clear();
    navigate(`/${currentLang}/login`);
  }

  return (
    <div className="flex min-h-screen bg-bg text-content">
      {open ? <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpen(false)} /> : null}
      <aside
        className={`fixed inset-y-0 start-0 z-50 flex w-64 flex-col border-e border-line bg-surface transition-transform lg:static lg:translate-x-0 ${
          open ? 'translate-x-0' : isAr ? 'translate-x-full' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-line px-4">
          <Logo size="sm" />
          <button type="button" className="icon-btn lg:hidden" onClick={() => setOpen(false)} aria-label="close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={`/${currentLang}/admin${item.to ? `/${item.to}` : ''}`}
              end={item.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                  isActive ? 'bg-brand/10 font-semibold text-brand' : 'text-muted hover:bg-surface2 hover:text-content'
                }`
              }
            >
              <item.icon className="h-5 w-5" />
              {isAr ? item.ar : item.en}
            </NavLink>
          ))}
          <NavLink
            to={`/${currentLang}`}
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted transition hover:bg-surface2 hover:text-content"
          >
            <Store className="h-5 w-5" />
            {isAr ? 'عرض المتجر' : 'View store'}
          </NavLink>
        </nav>
        <div className="border-t border-line p-3">
          <p className="truncate px-2 text-sm font-semibold">{user?.name}</p>
          <p className="truncate px-2 pb-2 text-xs text-muted" dir="ltr">{user?.email}</p>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center gap-2 rounded-xl border border-red-500/30 px-3 py-2 text-sm text-red-400 transition hover:bg-red-500/10"
          >
            <LogOut className="h-4 w-4" />
            {isAr ? 'تسجيل الخروج' : 'Log out'}
          </button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-bg/90 px-4 backdrop-blur lg:px-8">
          <button type="button" className="icon-btn lg:hidden" onClick={() => setOpen(true)} aria-label="menu">
            <Menu className="h-4 w-4" />
          </button>
          <h1 className="hidden text-lg font-bold lg:block">{isAr ? 'لوحة التحكم' : 'Admin panel'}</h1>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </header>
        <main className="min-w-0 flex-1 p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}
