import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './lib/auth';
import { App } from './App';
import { FileViewerProvider } from './components/FileViewer';
import './index.css';

// After an update the old page files are gone from the server. A page still showing the old
// version then cannot load the next screen: reload once to get the new version.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('testlab-reloaded-at') ?? 0);
  if (Date.now() - last < 60_000) return; // already reloaded: show the error instead of looping
  event.preventDefault();
  sessionStorage.setItem('testlab-reloaded-at', String(Date.now()));
  window.location.reload();
});

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <FileViewerProvider>
            <App />
          </FileViewerProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
