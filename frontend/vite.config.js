import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    {
      // Inline scripts are only needed by the dev server; drop them in builds.
      name: 'strict-csp',
      apply: 'build',
      transformIndexHtml: (html) => html.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'"),
    },
  ],
  base: './',
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
