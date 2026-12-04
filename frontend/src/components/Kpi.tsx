import { Link } from 'react-router-dom';

/** One headline number. `alert` marks a count that needs attention, when it is above zero. */
export function Kpi({ label, value, to, alert }: { label: string; value: number | string; to?: string; alert?: boolean }) {
  const warn = alert && Number(value) > 0;
  const body = (
    <>
      <span className="block text-sm text-slate-600">{label}</span>
      <span className={`block text-2xl font-semibold ${warn ? 'text-red-700' : ''}`}>
        {warn && <span aria-hidden="true">⚠ </span>}{value}
      </span>
    </>
  );
  const style = `card block border-l-4 p-4 ${warn ? 'border-l-red-600 bg-red-50/40' : 'border-l-sky-700'}`;
  return to ? <Link to={to} className={`${style} transition hover:shadow-md`}>{body}</Link> : <div className={style}>{body}</div>;
}
