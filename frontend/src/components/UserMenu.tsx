/** Name, role, language, password and sign out, behind one button in the top bar. */
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { LanguageSwitch } from './LanguageSwitch';

export const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => Array.from(w)[0] ?? '').join('').toUpperCase();

export function UserMenu() {
  const { user, t, signOut } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useId();

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}
        aria-label={`${t('accountMenu')}: ${user!.fullName}`}
        className="flex items-center gap-2 rounded-lg p-1 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-700 text-sm font-semibold text-white">
          {initials(user!.fullName)}
        </span>
        <span className="hidden text-left text-sm leading-tight sm:block">
          <span className="block max-w-[12rem] truncate font-medium">{user!.fullName}</span>
          <span className="block max-w-[12rem] truncate text-xs text-slate-500">{user!.roleName}</span>
        </span>
      </button>
      {open && (
        <div id={panel} className="card absolute right-0 z-30 mt-2 w-64 space-y-3 p-4 shadow-lg">
          <div className="border-b border-slate-100 pb-3 text-sm">
            <div className="font-medium">{user!.fullName}</div>
            <div className="text-slate-500">{user!.roleName}{user!.departmentName ? ` · ${user!.departmentName}` : ''}</div>
            <div className="break-all text-xs text-slate-500">{user!.email}</div>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">{t('language')}</span>
            <LanguageSwitch className="!w-full" />
          </label>
          <Link to="/change-password" className="link-btn block">{t('changePassword')}</Link>
          <button type="button" className="btn-secondary w-full" onClick={() => signOut().catch(() => {})}>{t('signOut')}</button>
        </div>
      )}
    </div>
  );
}
