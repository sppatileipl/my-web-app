import { ReactNode } from 'react';
import { useAuth } from '../lib/auth';

export interface Column<T> { key: string; label: string; sortKey?: string; render: (row: T) => ReactNode }

interface Props<T> {
  columns: Column<T>[]; rows: T[]; rowKey: (r: T) => number; loading: boolean;
  page: number; pageSize: number; total: number; onPage: (p: number) => void;
  sortBy: string; sortDir: 'asc' | 'desc'; onSort: (key: string) => void;
}

export function DataTable<T>(p: Props<T>) {
  const { t } = useAuth();
  const pages = Math.max(1, Math.ceil(p.total / p.pageSize));
  return (
    <div className="card overflow-hidden">
      <div className="max-h-[70vh] overflow-auto">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_#e2e8f0]">
            <tr>
              {p.columns.map((c) => (
                <th key={c.key} className="th" aria-sort={c.sortKey === p.sortBy ? (p.sortDir === 'asc' ? 'ascending' : 'descending') : undefined}>
                  {c.sortKey ? (
                    <button type="button" className="font-medium hover:text-slate-800" onClick={() => p.onSort(c.sortKey!)}>
                      {c.label}{c.sortKey === p.sortBy ? (p.sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  ) : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {p.rows.map((r) => (
              <tr key={p.rowKey(r)} className="transition-colors hover:bg-slate-50">
                {p.columns.map((c) => <td key={c.key} className="td">{c.render(r)}</td>)}
              </tr>
            ))}
            {!p.rows.length && (
              <tr><td className="td py-12 text-center text-slate-500" colSpan={p.columns.length}>{p.loading ? t('loading') : t('noRecords')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-3.5 text-sm">
        <span className="text-slate-500">{p.total} {t('records')} · {p.page}/{pages}</span>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" disabled={p.page <= 1} onClick={() => p.onPage(p.page - 1)}>{t('previous')}</button>
          <button type="button" className="btn-secondary" disabled={p.page >= pages} onClick={() => p.onPage(p.page + 1)}>{t('next')}</button>
        </div>
      </div>
    </div>
  );
}
