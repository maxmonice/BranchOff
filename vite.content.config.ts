import { defineConfig } from 'vite';

// Content scripts cannot be ES modules in MV3, so bundle to a single IIFE.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: 'src/content/index.ts',
      formats: ['iife'],
      name: 'BranchOffContent',
      fileName: () => 'content.js',
    },
  },
});
