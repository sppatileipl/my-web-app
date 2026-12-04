import { KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorText, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useDebounced } from './ui';

export interface ProductOption { id: number; code: string; name: string; category?: string | null }

const labelOf = (p: ProductOption) => (p.name && p.name !== p.code ? `${p.code} · ${p.name}` : p.code);

/** A search box for one product. Only a product chosen from the list is accepted. */
export function ProductPicker({ value, onChange }: { value: ProductOption | null; onChange: (p: ProductOption | null) => void }) {
  const { t } = useAuth();
  const id = useId();
  const listId = `${id}-list`;
  const input = useRef<HTMLInputElement | null>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = text.trim();
  const term = useDebounced(typed, 250);
  const search = useQuery({
    queryKey: ['product-options', term], enabled: open, staleTime: 0,
    queryFn: () => api<{ data: { items: ProductOption[]; more: boolean } }>(`/test-requests/product-options?${qs({ q: term })}`)
      .then((r) => r.data),
  });
  // Results of an earlier text are never offered while the new search is still waiting.
  const waiting = typed !== term || search.isFetching;
  const items = !waiting && search.data ? search.data.items : [];

  // The browser blocks saving until a product has been chosen, and says why.
  useEffect(() => {
    input.current?.setCustomValidity(value ? '' : t('chooseProductFromList'));
  }, [value, t]);
  useEffect(() => { setActive(0); }, [term]);
  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open, id]);

  const choose = (p: ProductOption) => { onChange(p); setText(''); setOpen(false); };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      const step = e.key === 'ArrowDown' ? 1 : -1;
      if (items.length) setActive((a) => (a + step + items.length) % items.length);
    } else if (e.key === 'Enter' && open) {
      e.preventDefault(); // Enter picks a product; it must not save the form.
      if (items[active]) choose(items[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="required-label mb-1 block text-sm font-medium text-slate-700">{t('product')}</label>
      <input ref={input} id={id} className="input" role="combobox" required autoComplete="off" maxLength={60}
        aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={open && items[active] ? `${id}-${active}` : undefined}
        placeholder={t('searchProduct')}
        value={value ? labelOf(value) : text}
        onFocus={(e) => e.currentTarget.select()}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKey}
        onChange={(e) => {
          // Editing the shown product starts a new search.
          if (value) onChange(null);
          setText(e.target.value);
          setOpen(true);
        }} />
      <span className={`mt-1 block text-xs ${value ? 'text-emerald-700' : 'text-slate-500'}`}>
        {value ? `✓ ${t('productChosen')}${value.category ? ` · ${value.category}` : ''}` : t('productSearchHint')}
      </span>
      {open && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-slate-300 bg-white shadow-lg"
          // Keeps the focus in the box while the list is clicked or scrolled.
          onMouseDown={(e) => e.preventDefault()}>
          <ul id={listId} role="listbox" aria-label={t('products')} className="max-h-64 overflow-y-auto">
            {items.map((p, i) => (
              <li key={p.id} id={`${id}-${i}`} role="option" aria-selected={i === active}
                className={`cursor-pointer px-3 py-2 text-sm ${i === active ? 'bg-slate-100' : ''}`}
                onMouseEnter={() => setActive(i)} onClick={() => choose(p)}>
                <span className="block break-all font-medium">{labelOf(p)}</span>
                {p.category && <span className="block text-xs text-slate-500">{p.category}</span>}
              </li>
            ))}
          </ul>
          <p role="status" className={`px-3 text-xs ${search.error ? 'text-red-700' : 'text-slate-500'}`}>
            {waiting ? <span className="block py-2">{t('loading')}</span>
              : search.error ? <span className="block py-2">{errorText(search.error)}</span>
                : !items.length ? <span className="block py-2">{t('noProductFound')}</span>
                  : search.data?.more ? <span className="block border-t py-2">{t('moreProducts')}</span> : null}
          </p>
        </div>
      )}
    </div>
  );
}
