import path from 'node:path';
import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isSingleFile = process.env.BUILD_SINGLEFILE === '1';
const releaseVersion = (process.env.VASL_VERSION || '').trim().replace(/^v(?=\d)/i, '');

export default defineConfig({
  root: __dirname,
  base: isSingleFile ? './' : '/',
  define: {
    __VASL_APP_VERSION__: JSON.stringify(releaseVersion),
  },
  plugins: isSingleFile ? [preact(), viteSingleFile()] : [preact()],
  resolve: {
    preserveSymlinks: true,
    alias: {
      '@shared': path.resolve(__dirname, '../src/shared'),
    },
  },
  css: {
    postcss: __dirname,
  },
  build: {
    outDir: path.resolve(__dirname, isSingleFile ? '../dist/ui-single' : '../dist/pages'),
    emptyOutDir: true,
    target: 'es2022',
    minify: 'esbuild',
    sourcemap: false,
    cssCodeSplit: !isSingleFile,
    assetsInlineLimit: isSingleFile ? 100_000_000 : 4096,
    rollupOptions: isSingleFile
      ? undefined
      : {
          output: {
            entryFileNames: 'assets/[hash].js',
            chunkFileNames: 'assets/[hash].js',
            assetFileNames: 'assets/[hash].[ext]',
          },
        },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
      '/sub': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
      '/dns-query': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
});
