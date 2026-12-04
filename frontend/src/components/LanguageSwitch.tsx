import { useAuth } from '../lib/auth';

export function LanguageSwitch({ className = '' }: { className?: string }) {
  const { lang, setLang, t } = useAuth();
  return (
    <select aria-label={t('language')} className={`input w-auto ${className}`} value={lang} onChange={(e) => setLang(e.target.value as 'en' | 'mr')}>
      <option value="en">English</option>
      <option value="mr">मराठी</option>
    </select>
  );
}
