/** Shows a PDF or photo full-screen over the current page, in the same window. Other files download. */
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fetchFile, saveBlob } from '../lib/api';
import { useAuth } from '../lib/auth';
import { viewKind, ViewKind } from '../lib/file-kind';

interface Shown { name: string; url: string; blob: Blob; view: ViewKind }
const Ctx = createContext<{ open: (path: string, fileName: string) => Promise<void> } | null>(null);

export function useFileViewer() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useFileViewer must be used inside FileViewerProvider');
  return ctx;
}

export function FileViewerProvider({ children }: { children: ReactNode }) {
  const { t, user } = useAuth();
  const [shown, setShown] = useState<Shown | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const close = useCallback(() => {
    setShown((s) => { if (s) URL.revokeObjectURL(s.url); return null; });
    returnFocus.current?.focus();
  }, []);

  const open = useCallback(async (path: string, fileName: string) => {
    const blob = await fetchFile(path);
    const view = viewKind(fileName, new Uint8Array(await blob.slice(0, 8).arrayBuffer()));
    if (!view) { saveBlob(blob, fileName); return; }
    // The type comes from the checked bytes, never from the server or the file name alone.
    const url = URL.createObjectURL(new Blob([blob], { type: view.type }));
    returnFocus.current = document.activeElement as HTMLElement | null;
    setShown((s) => { if (s) URL.revokeObjectURL(s.url); return { name: fileName, url, blob, view }; });
  }, []);

  // Closes on Esc, and when the user signs out or the session ends.
  useEffect(() => {
    if (!shown) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [shown, close]);
  useEffect(() => { if (!user) close(); }, [user, close]);

  return (
    <Ctx.Provider value={{ open }}>
      {children}
      {shown && (
        <div role="dialog" aria-modal="true" aria-label={shown.name} className="fixed inset-0 z-50 flex flex-col bg-slate-900/80">
          <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2 shadow">
            <span className="min-w-0 flex-1 truncate font-medium text-slate-800" title={shown.name}>{shown.name}</span>
            <button type="button" className="btn-secondary" onClick={() => saveBlob(shown.blob, shown.name)}>{t('download')}</button>
            <button type="button" ref={closeRef} className="btn-primary" onClick={close}>{t('close')}</button>
          </div>
          {shown.view.kind === 'pdf'
            ? <iframe src={shown.url} title={shown.name} className="w-full flex-1 bg-white" />
            : (
              <div className="flex flex-1 items-center justify-center overflow-auto p-4" onClick={close}>
                <img src={shown.url} alt={shown.name} className="max-h-full max-w-full bg-white object-contain shadow-lg"
                  onClick={(e) => e.stopPropagation()} />
              </div>
            )}
        </div>
      )}
    </Ctx.Provider>
  );
}
