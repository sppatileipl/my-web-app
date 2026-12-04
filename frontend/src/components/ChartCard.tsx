/** A bar chart with hover details, a legend for two or more series, and the same figures as a table. */
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../lib/auth';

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
}

export function ChartCard({ title, hint, data, category, categoryLabel, series, stacked, horizontal }: Props) {
  const { t } = useAuth();
  const rows = data as Record<string, string | number | null>[];
  const hasData = rows.some((r) => series.some((s) => Number(r[s.key] ?? 0) > 0));
  const height = horizontal ? Math.max(180, rows.length * (stacked || series.length === 1 ? 34 : 48) + 70) : 260;
  const axis = { fontSize: 12, fill: '#475569' };
  const shorten = (v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v);

  return (
    <section className="card min-w-0 p-4">
      <h2 className="font-semibold">{title}</h2>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      {!hasData ? <p className="py-10 text-center text-sm text-slate-500">{t('noData')}</p> : (
        <>
          <div className="mt-3" style={{ height }} aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="#e2e8f0" horizontal={!horizontal} vertical={!!horizontal} />
                {horizontal ? <XAxis type="number" allowDecimals={false} tick={axis} /> : <XAxis dataKey={category} tick={axis} />}
                {horizontal
                  ? <YAxis type="category" dataKey={category} width={140} tick={axis} tickFormatter={shorten} interval={0} />
                  : <YAxis allowDecimals={false} width={36} tick={axis} />}
                <Tooltip cursor={{ fill: '#f1f5f9' }} />
                {series.length > 1 && <Legend formatter={(value) => <span style={{ color: '#334155' }}>{value}</span>} />}
                {series.map((s) => (
                  <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} maxBarSize={24} isAnimationActive={false}
                    stackId={stacked ? 'all' : undefined} stroke="#ffffff" strokeWidth={stacked ? 2 : 0} />
                ))}
              </BarChart>
            </ResponsiveContainer>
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
