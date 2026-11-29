import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { NAV } from '../components/Layout';

export function HomePage() {
  const { t, user, can } = useAuth();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t('welcome')}, {user!.fullName}</h1>
      <dl className="card grid gap-4 p-5 sm:grid-cols-3">
        <div><dt className="th !px-0 !py-0">{t('role')}</dt><dd>{user!.roleName}</dd></div>
        <div><dt className="th !px-0 !py-0">{t('department')}</dt><dd>{user!.departmentName ?? t('none')}</dd></div>
        <div><dt className="th !px-0 !py-0">{t('email')}</dt><dd className="break-all">{user!.email}</dd></div>
      </dl>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {NAV.filter((n) => n.anyOf?.some(can)).map((n) => (
          <Link key={n.to} to={n.to} className="card p-5 font-medium hover:border-sky-600">{t(n.label)}</Link>
        ))}
      </div>
    </div>
  );
}
