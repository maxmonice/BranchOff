import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Adds the `identity` permission and the single Supabase origin to the built manifest, only when a project is configured. */
function accountPermissions(url: string | undefined): Plugin {
  return {
    name: 'branchoff-account-permissions',
    apply: 'build',
    writeBundle() {
      if (!url) return;
      const file = 'dist/manifest.json';
      const m = JSON.parse(readFileSync(file, 'utf8'));
      m.permissions = [...new Set([...m.permissions, 'identity'])];
      m.host_permissions = [...new Set([...m.host_permissions, `${new URL(url).origin}/*`])];
      writeFileSync(file, JSON.stringify(m, null, 2));
    },
  };
}

// Side panel (HTML + React) and the module service worker. The content script
// is a classic script and is built separately: see vite.content.config.ts.
export default defineConfig(({ mode }) => ({
  plugins: [react(), accountPermissions(loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL)],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        sidepanel: 'sidepanel.html',
        background: 'src/background/index.ts',
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
      },
    },
  },
}));
