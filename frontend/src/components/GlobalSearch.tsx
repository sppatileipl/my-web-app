/** The search box in the top bar. Results link straight to the record. */
import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorText, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { SEARCH_KIND_LABEL, SearchGroup } from '../lib/workspace';
import { useDebounced } from './ui';
import { Icon } from './Icon';

export function GlobalSearch() {
  const { t } = useAuth();
  const navigate = useNavigate();
  const { key: visit } = useLocation();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false); // small screens only
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const wanted = text.trim();
  const term = useDebounced(wanted, 300);
  const results = useQuery({
    queryKey: ['global-search', term], enabled: term.length >= 2,
    // Results depend on who is signed in, so they are not kept after the box is closed.
    gcTime: 0, staleTime: 0,
    queryFn: () => api<{ data: SearchGroup[] }>(`/search?${qs({ q: term })}`),
  });
  // Only answers to what is in the box now are shown or opened.
  const current = wanted === term && wanted.length >= 2;
  const groups = current ? results.data?.data ?? [] : [];
  const hits = groups.flatMap((g) => g.items.map((item) => ({ ...item, option: `${g.kind}-${item.id}` })));
  const selected = hits[Math.min(active, hits.length - 1)];

  useEffect(() => { setActive(0); }, [term]);
  // Opening any page closes and empties the box.
  useEffect(() => { setOpen(false); setExpanded(false); setText(''); }, [visit]);
  useEffect(() => { if (expanded) input.current?.focus(); }, [expanded]);
  useEffect(() => {
    if (!open && !expanded) return;
    const outside = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) { setOpen(false); setExpanded(false); }
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open, expanded]);

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') { setOpen(false); setExpanded(false); input.current?.blur(); return; }
    if (!hits.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length);
    } else if (e.key === 'Enter' && open && selected) {
      e.preventDefault();
      navigate(selected.to);
    }
  };

  const showPanel = open && wanted.length > 0;
  return (
    <div ref={root} className="lg:relative lg:w-full lg:max-w-md">
      <button type="button" className="btn-secondary !px-2.5 lg:hidden" aria-expanded={expanded}
        aria-label={t('globalSearch')} onClick={() => setExpanded(!expanded)}><Icon name="search" /></button>
      <div className={`${expanded ? 'block' : 'hidden'} absolute inset-x-0 top-full z-30 border-b border-slate-200 bg-white p-2 lg:static lg:block lg:border-0 lg:p-0`}>
        <input ref={input} className="input w-full" type="search" maxLength={60} autoComplete="off"
          placeholder={t('globalSearchHint')} aria-label={t('globalSearch')}
          role="combobox" aria-expanded={showPanel} aria-controls="global-search-results" aria-autocomplete="list"
          aria-activedescendant={showPanel && selected ? `hit-${selected.option}` : undefined}
          value={text} onFocus={() => setOpen(true)} onKeyDown={onKey}
          onChange={(e) => { setText(e.target.value); setOpen(true); }} />
        {showPanel && (
          <div id="global-search-results" role="listbox" aria-label={t('searchResults')}
            className="mt-1 max-h-[70vh] overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg lg:absolute lg:left-0 lg:right-0 lg:top-full lg:z-30">
            {wanted.length < 2 && <p className="p-3 text-sm text-slate-500">{t('searchMinimum')}</p>}
            {wanted.length >= 2 && (!current || results.isFetching) && !hits.length
              && <p className="p-3 text-sm text-slate-500" role="status">{t('searching')}</p>}
            {current && results.error && <p className="p-3 text-sm text-red-700" role="alert">{errorText(results.error)}</p>}
            {current && results.isSuccess && !results.isFetching && !hits.length
              && <p className="p-3 text-sm text-slate-500" role="status">{t('noMatches')}</p>}
            {groups.map((g) => (
              <div key={g.kind} role="group" aria-label={t(SEARCH_KIND_LABEL[g.kind])}>
                <div className="bg-slate-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {t(SEARCH_KIND_LABEL[g.kind])}</div>
                {g.items.map((item) => {
                  const option = `${g.kind}-${item.id}`;
                  const on = selected?.option === option;
                  return (
                    <Link key={option} id={`hit-${option}`} role="option" aria-selected={on} to={item.to}
                      className={`block px-3 py-2 text-sm ${on ? 'bg-sky-50' : 'hover:bg-slate-50'}`}
                      onMouseEnter={() => setActive(hits.findIndex((h) => h.option === option))}>
                      <span className="font-mono font-medium text-sky-700">{item.ref}</span>
                      <span className="ml-2 text-slate-800">{item.title}</span>
                      <span className="block truncate text-xs text-slate-500">{item.detail}</span>
                    </Link>
                  );
                })}
                {g.more && <p className="px-3 pb-2 text-xs text-slate-500">{t('moreMatches')}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
