import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'web',
  publicDir: 'public',
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0 },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  server: { port: 5290, strictPort: true, proxy: { '/api': 'http://127.0.0.1:5291', '/api2': 'http://127.0.0.1:5291' } },
  test: { root: '.', include: ['tests/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000 },
});
