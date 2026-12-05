import { FormEvent, ReactNode, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ErrorBox, Field, Notice } from '../components/ui';
import { LanguageSwitch } from '../components/Layout';

function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-sky-50 via-[#f5f7fb] to-[#f5f7fb] p-4">
      <div className="card w-full max-w-md p-8 shadow-lg shadow-slate-900/5">
        <header className="mb-6 text-center">
          {/* The file is in frontend/public. Replace it there to change the logo. */}
          <img src="/elcom-logo.png" alt="Elcom International" width={88} height={89} className="mx-auto" />
          <div className="mt-4 text-lg font-semibold tracking-tight text-slate-900">{t('appName')}</div>
        </header>
        <div className="mb-5 flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          <LanguageSwitch />
        </div>
        {children}
      </div>
    </div>
  );
}

/** Shared submit handling: blocks double submits and shows server errors. */
function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await action(); } catch (err) { setError(err instanceof Error && err.name === 'FormError' ? err.message : errorText(err)); }
    finally { setBusy(false); }
  };
  return { busy, error, submit };
}

const formError = (m: string) => Object.assign(new Error(m), { name: 'FormError' });

export function LoginPage() {
  const { t, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const f = useSubmit(() => signIn(email, password));
  return (
    <AuthShell title={t('signIn')}>
      <form className="space-y-4" onSubmit={f.submit}>
        <ErrorBox message={f.error} />
        <Field label={t('email')}><input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label={t('password')}><input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <button className="btn-primary w-full" disabled={f.busy}>{t('signIn')}</button>
        <Link to="/forgot-password" className="link-btn block text-center">{t('forgotPassword')}</Link>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const { t } = useAuth();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const f = useSubmit(async () => { await api('/auth/forgot-password', 'POST', { email }); setSent(true); });
  return (
    <AuthShell title={t('forgotPassword')}>
      <form className="space-y-4" onSubmit={f.submit}>
        <ErrorBox message={f.error} />
        <Notice message={sent ? t('resetSent') : ''} />
        <Field label={t('email')}><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <button className="btn-primary w-full" disabled={f.busy || sent}>{t('sendResetLink')}</button>
        <Link to="/login" className="link-btn block text-center">{t('backToSignIn')}</Link>
      </form>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const { t } = useAuth();
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '');
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [done, setDone] = useState(false);
  const f = useSubmit(async () => {
    if (pw !== again) throw formError(t('passwordMismatch'));
    await api('/auth/reset-password', 'POST', { token, newPassword: pw });
    window.history.replaceState(null, '', window.location.pathname);
    setDone(true);
  });
  return (
    <AuthShell title={t('resetPassword')}>
      <form className="space-y-4" onSubmit={f.submit}>
        <ErrorBox message={f.error} />
        <Notice message={done ? t('resetDone') : ''} />
        {!done && <>
          <Field label={t('newPassword')} hint={t('passwordRules')}><input className="input" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label={t('confirmPassword')}><input className="input" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
          <button className="btn-primary w-full" disabled={f.busy}>{t('resetPassword')}</button>
        </>}
        <Link to="/login" className="link-btn block text-center">{t('backToSignIn')}</Link>
      </form>
    </AuthShell>
  );
}

export function ChangePasswordPage() {
  const { t, user, reload, signOut } = useAuth();
  const navigate = useNavigate();
  const forced = user!.mustChangePassword;
  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [done, setDone] = useState(false);
  const f = useSubmit(async () => {
    setDone(false);
    if (pw !== again) throw formError(t('passwordMismatch'));
    await api('/auth/change-password', 'POST', { currentPassword: current, newPassword: pw });
    await reload();
    setCurrent(''); setPw(''); setAgain(''); setDone(true);
    if (forced) navigate('/', { replace: true });
  });
  const form = (
    <form className="space-y-4" onSubmit={f.submit}>
      <ErrorBox message={f.error} />
      <Notice message={done ? t('passwordChanged') : forced ? t('mustChange') : ''} />
      <Field label={t('currentPassword')}><input className="input" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
      <Field label={t('newPassword')} hint={t('passwordRules')}><input className="input" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      <Field label={t('confirmPassword')}><input className="input" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
      <button className="btn-primary w-full" disabled={f.busy}>{t('changePassword')}</button>
      {forced && <button type="button" className="link-btn block w-full text-center" onClick={() => signOut().catch(() => {})}>{t('signOut')}</button>}
    </form>
  );
  return forced
    ? <AuthShell title={t('changePassword')}>{form}</AuthShell>
    : <div className="card mx-auto max-w-md p-6"><h1 className="mb-4 text-xl font-semibold">{t('changePassword')}</h1>{form}</div>;
}
