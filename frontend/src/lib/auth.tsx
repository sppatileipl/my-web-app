import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, clearToken, login as apiLogin, refreshSession, setSessionLostHandler, SessionUser } from './api';
import { en, mr, Key } from '../i18n/translations';

type Lang = 'en' | 'mr';

interface Ctx {
  user: SessionUser | null;
  ready: boolean;
  lang: Lang;
  t: (key: Key) => string;
  can: (permission: string) => boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
  setLang: (lang: Lang) => void;
}

const AuthContext = createContext<Ctx | null>(null);
export const useAuth = () => useContext(AuthContext)!;

const storedLang = (): Lang => {
  try { return localStorage.getItem('testlab-lang') === 'mr' ? 'mr' : 'en'; } catch { return 'en'; }
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [lang, setLangState] = useState<Lang>(storedLang);

  const applyLang = (l: Lang) => {
    setLangState(l);
    document.documentElement.lang = l;
    try { localStorage.setItem('testlab-lang', l); } catch { /* storage unavailable */ }
  };
  const accept = (u: SessionUser) => { setUser(u); applyLang(u.language); };
  const drop = () => { clearToken(); queryClient.clear(); setUser(null); };

  useEffect(() => {
    setSessionLostHandler(drop);
    refreshSession().then(accept).catch(() => {}).finally(() => setReady(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the app starts
  }, []);

  const value: Ctx = {
    user, ready, lang,
    t: (key) => (lang === 'mr' ? mr : en)[key],
    can: (p) => !!user?.permissions.includes(p),
    signIn: async (email, password) => { queryClient.clear(); accept(await apiLogin(email, password)); },
    signOut: async () => { try { await api('/auth/logout', 'POST'); } finally { drop(); } },
    reload: async () => { accept((await api<{ data: SessionUser }>('/auth/me')).data); },
    setLang: (l) => {
      applyLang(l);
      if (user && !user.mustChangePassword) api('/auth/preferences', 'PATCH', { language: l }).catch(() => {});
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
