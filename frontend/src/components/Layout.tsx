import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Key } from '../i18n/translations';

/** Menu entries are shown only when the user holds the required permission. */
export const REQUEST_VIEW = ['requests.view_own', 'requests.view_department', 'requests.view_all'];

export const NAV: { to: string; label: Key; anyOf?: string[] }[] = [
  { to: '/', label: 'home' },
  { to: '/requests', label: 'testRequests', anyOf: REQUEST_VIEW },
  { to: '/samples', label: 'samples', anyOf: ['samples.view'] },
  { to: '/test-jobs', label: 'testJobs', anyOf: ['jobs.view'] },
  { to: '/schedule', label: 'schedule', anyOf: ['jobs.view'] },
  { to: '/reports', label: 'testReports', anyOf: ['reports.view'] },
  { to: '/equipment', label: 'equipment', anyOf: ['equipment.view'] },
  { to: '/calibration', label: 'calibration', anyOf: ['equipment.view'] },
  { to: '/maintenance', label: 'maintenance', anyOf: ['equipment.view'] },
  { to: '/test-master', label: 'testMaster', anyOf: ['testmaster.view'] },
  { to: '/masters', label: 'masters', anyOf: ['masters.view'] },
  { to: '/users', label: 'users', anyOf: ['users.view'] },
  { to: '/departments', label: 'departments', anyOf: ['departments.view'] },
  { to: '/roles', label: 'roles', anyOf: ['roles.view'] },
];

export function LanguageSwitch() {
  const { lang, setLang, t } = useAuth();
  return (
    <select aria-label={t('language')} className="input w-auto" value={lang} onChange={(e) => setLang(e.target.value as 'en' | 'mr')}>
      <option value="en">English</option>
      <option value="mr">मराठी</option>
    </select>
  );
}

export function Layout() {
  const { user, t, can, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen md:flex">
      <aside className={`${open ? 'block' : 'hidden'} bg-slate-900 text-slate-200 md:block md:w-64 md:shrink-0`}>
        <div className="border-b border-slate-700 px-5 py-4 font-semibold">{t('appName')}</div>
        <nav className="space-y-1 p-3">
          {NAV.filter((n) => !n.anyOf || n.anyOf.some(can)).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} onClick={() => setOpen(false)}
              className={({ isActive }) => `block rounded-md px-3 py-2 text-sm ${isActive ? 'bg-sky-700 text-white' : 'hover:bg-slate-800'}`}>
              {t(n.label)}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
          <button type="button" className="btn-secondary md:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>{t('menu')}</button>
          <div className="text-sm">
            <div className="font-medium">{user!.fullName}</div>
            <div className="text-slate-500">{user!.roleName}{user!.departmentName ? ` · ${user!.departmentName}` : ''}</div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <LanguageSwitch />
            <NavLink to="/change-password" className="link-btn">{t('changePassword')}</NavLink>
            <button type="button" className="btn-secondary" onClick={() => signOut().catch(() => {})}>{t('signOut')}</button>
          </div>
        </header>
        <main className="p-4 md:p-6"><Outlet /></main>
      </div>
    </div>
  );
}
