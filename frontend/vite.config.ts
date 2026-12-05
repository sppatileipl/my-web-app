import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Same-origin proxy: no CORS setup needed and the refresh cookie stays SameSite=Strict.
  server: { port: 5173, proxy: { '/api': 'http://localhost:4000' } },
  build: {
    rollupOptions: {
      output: {
        // Libraries change less often than the app, so browsers keep them cached across app updates.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\/]node_modules[\/](recharts|d3-[^\/]+|victory-vendor|lodash|recharts-scale|react-smooth|decimal\.js-light|eventemitter3|tiny-invariant|clsx)[\/]/.test(id)) return 'charts';
          if (/[\/]node_modules[\/]@tanstack[\/]/.test(id)) return 'query';
          if (/[\/]node_modules[\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\/]/.test(id)) return 'react';
          return undefined;
        },
      },
    },
  },
});
