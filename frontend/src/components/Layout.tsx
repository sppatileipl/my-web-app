import { Suspense, useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { GlobalSearch } from './GlobalSearch';
import { NotificationBell } from './NotificationBell';
import { Sidebar } from './Sidebar';
import { UserMenu } from './UserMenu';
import { Icon } from './Icon';
import { locate, visibleMenu } from './menu';

export { REQUEST_VIEW } from './menu';
export { LanguageSwitch } from './LanguageSwitch';

export function Layout() {
  const { t, can } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const current = locate(visibleMenu(can), pathname);
  // Pages reached without a menu entry still get a name in the top bar.
  const title = current.item?.label ?? (pathname === '/notifications' ? 'notifications' : null);

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [open]);

  return (
    <div className="min-h-screen md:flex">
      {open && <div className="fixed inset-0 z-30 bg-slate-900/50 md:hidden" onClick={() => setOpen(false)} aria-hidden="true" />}
      {/* A drawer on small screens; a fixed column beside the page on large ones. */}
      <aside className={`${open ? 'block' : 'hidden'} fixed inset-y-0 left-0 z-40 w-72 max-w-[85vw] overflow-y-auto bg-brand-navy md:sticky md:top-0 md:z-auto md:block md:h-screen md:w-64 md:shrink-0`}>
        <Sidebar onNavigate={() => setOpen(false)} />
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-3 lg:w-56 lg:shrink-0 xl:w-72">
            <button type="button" className="btn-secondary !px-2.5 md:hidden" aria-expanded={open} aria-label={t('menu')}
              onClick={() => setOpen(!open)}><Icon name="menu" /></button>
            <nav aria-label={t('breadcrumb')} className="min-w-0 truncate text-sm text-slate-500">
              {current.group && <span className="hidden sm:inline">{t(current.group.label)}<span className="mx-2">/</span></span>}
              {title && current.item && pathname !== current.item.to
                ? <Link to={current.item.to} className="font-medium text-sky-700 hover:underline">{t(title)}</Link>
                : title && <span className="font-medium text-slate-800">{t(title)}</span>}
            </nav>
          </div>
          <div className="flex flex-1 items-center justify-end gap-2">
            <GlobalSearch />
            <NotificationBell />
            <UserMenu />
          </div>
        </header>
        <main className="mx-auto max-w-screen-2xl p-4 md:p-6">
          {/* The menu stays visible while a page's code downloads. */}
          <Suspense fallback={<div className="p-8 text-center text-slate-500">{t('loading')}</div>}><Outlet /></Suspense>
        </main>
      </div>
    </div>
  );
}
