/** The chart drawing of ChartCard. In its own file so the chart library loads only when a chart is shown. */
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Series } from './ChartCard';

interface Props {
  rows: Record<string, string | number | null>[];
  category: string;
  series: Series[];
  stacked?: boolean;
  horizontal?: boolean;
}

const axis = { fontSize: 12, fill: '#475569' };
const shorten = (v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v);

export default function BarChartView({ rows, category, series, stacked, horizontal }: Props) {
  return (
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
  );
}
