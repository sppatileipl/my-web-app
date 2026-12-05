import { Link } from 'react-router-dom';

/** One headline number. `alert` marks a count that needs attention, when it is above zero. */
export function Kpi({ label, value, to, alert }: { label: string; value: number | string; to?: string; alert?: boolean }) {
  const warn = alert && Number(value) > 0;
  const body = (
    <>
      <span className="block text-xs font-medium leading-snug text-slate-500">{label}</span>
      <span className={`mt-1 block text-2xl font-semibold tracking-tight ${warn ? 'text-red-700' : 'text-slate-900'}`}>
        {warn && <span aria-hidden="true">⚠ </span>}{value}
      </span>
    </>
  );
  const style = `card block px-4 py-3 ${warn ? '!border-red-200 bg-red-50/60' : ''}`;
  return to ? <Link to={to} className={`${style} transition hover:border-sky-200 hover:shadow-md`}>{body}</Link> : <div className={style}>{body}</div>;
}
