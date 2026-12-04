/** Grouped menu. One group is open at a time; the group of the open page opens by itself. */
import { ReactNode, useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Icon } from './Icon';
import { isGroup, locate, NavItem, visibleMenu } from './menu';

const row = 'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-white';
const active = 'bg-sky-700 font-medium text-white shadow-sm';
const idle = 'text-slate-200 hover:bg-white/10';

export function Sidebar({ onNavigate }: { onNavigate: () => void }) {
  const { t, can } = useAuth();
  const { pathname } = useLocation();
  const entries = visibleMenu(can);
  const current = locate(entries, pathname);
  const currentGroup = current.group?.id ?? null;
  const [openGroup, setOpenGroup] = useState<string | null>(currentGroup);
  useEffect(() => { setOpenGroup(currentGroup); }, [currentGroup, pathname]);

  const link = (item: NavItem, extra: string, children: ReactNode) => (
    <NavLink key={item.to} to={item.to} end={item.to === '/'} onClick={onNavigate}
      className={({ isActive }) => `${row} ${extra} ${isActive ? active : idle}`}>
      {children}
    </NavLink>
  );

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
        <span className="rounded-lg bg-white p-1">
          <img src="/elcom-logo.png" alt="Elcom International" width={40} height={40} />
        </span>
        <span className="text-sm font-semibold leading-snug text-white">{t('appName')}</span>
      </div>
      <nav aria-label={t('menu')} className="flex-1 space-y-1 p-3">
        {entries.map((entry) => {
          if (!isGroup(entry)) {
            return link(entry, '', <><Icon name={entry.icon} />{t(entry.label)}</>);
          }
          const expanded = openGroup === entry.id;
          return (
            <div key={entry.id}>
              <button type="button" aria-expanded={expanded} aria-controls={`menu-${entry.id}`}
                onClick={() => setOpenGroup(expanded ? null : entry.id)}
                className={`${row} ${currentGroup === entry.id ? 'bg-white/10 font-medium text-white' : idle}`}>
                <Icon name={entry.icon} />
                <span className="flex-1">{t(entry.label)}</span>
                <Icon name="chevron" className={`opacity-70 transition-transform ${expanded ? 'rotate-90' : ''}`} />
              </button>
              <div id={`menu-${entry.id}`} hidden={!expanded} className="ml-5 mt-1 space-y-1 border-l border-white/15 pl-3">
                {entry.items.map((item) => link(item, '!py-2', <>{t(item.label)}</>))}
              </div>
            </div>
          );
        })}
      </nav>
    </div>
  );
}
