/** A bar chart with hover details, a legend for two or more series, and the same figures as a table. */
import { lazy, Suspense } from 'react';
import { useAuth } from '../lib/auth';

const BarChartView = lazy(() => import('./BarChartView'));

export interface Series { key: string; label: string; color: string }

interface Props {
  title: string;
  hint?: string;
  data: object[];
  /** Field holding the month or name. */
  category: string;
  categoryLabel: string;
  series: Series[];
  stacked?: boolean;
  /** Horizontal bars, for names that would not fit under a column. */
  horizontal?: boolean;
  /** Shorter chart and less padding, for the dashboard. */
  compact?: boolean;
}

export function ChartCard({ title, hint, data, category, categoryLabel, series, stacked, horizontal, compact }: Props) {
  const { t } = useAuth();
  const rows = data as Record<string, string | number | null>[];
  const hasData = rows.some((r) => series.some((s) => Number(r[s.key] ?? 0) > 0));
  const bar = compact ? 26 : stacked || series.length === 1 ? 34 : 48;
  const height = horizontal ? Math.max(compact ? 150 : 180, rows.length * bar + (compact ? 50 : 70)) : compact ? 190 : 260;

  return (
    <section className={`card min-w-0 ${compact ? 'p-4' : 'p-5'}`}>
      <h2 className={compact ? 'text-sm font-semibold' : 'font-semibold'}>{title}</h2>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      {!hasData ? <p className="py-10 text-center text-sm text-slate-500">{t('noData')}</p> : (
        <>
          <div className="mt-3" style={{ height }} aria-hidden="true">
            {/* Same height while the chart library loads, so the page does not jump. */}
            <Suspense fallback={<div className="h-full animate-pulse rounded bg-slate-100" />}>
              <BarChartView rows={rows} category={category} series={series} stacked={stacked} horizontal={horizontal} />
            </Suspense>
          </div>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-sky-700">{t('showFigures')}</summary>
            <div className="overflow-x-auto">
              <table className="mt-2 min-w-full">
                <thead>
                  <tr>
                    <th className="th !px-2 !py-1">{categoryLabel}</th>
                    {series.map((s) => <th key={s.key} className="th !px-2 !py-1 text-right">{s.label}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={String(r[category])}>
                      <td className="px-2 py-1">{r[category]}</td>
                      {series.map((s) => <td key={s.key} className="px-2 py-1 text-right tabular-nums">{r[s.key] ?? '–'}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
