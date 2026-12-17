import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
    jsxImportSource: 'preact',
  },
  resolve: {
    preserveSymlinks: true,
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
      'cloudflare:sockets': path.resolve(__dirname, 'tests/fixtures/cloudflare-sockets-mock.ts'),
    },
  },
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    environment: 'node',
    restoreMocks: true,
    clearMocks: true,
  },
});
