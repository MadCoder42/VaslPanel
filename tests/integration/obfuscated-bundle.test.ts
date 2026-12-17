import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import type { ApiResponse, Env, PanelStatusResponse } from '../../src/shared/types';
import { MockAssetsFetcher, MockKVNamespace } from '../fixtures/mock-kv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

const workerBundlePath = path.join(rootDir, 'dist', 'worker', 'worker.js');
const pagesBundlePath = path.join(rootDir, 'dist', 'pages', '_worker.js');

const MAX_RAW_BYTES = 1024 * 1024; // 1 MB
const MAX_GZIP_BYTES = 350 * 1024; // 350 KB

const mockCtx = {
  waitUntil: vi.fn(),
  passThroughOnException: vi.fn(),
  props: {},
} as unknown as ExecutionContext;

describe('Obfuscated Production Bundles (Worker & Pages)', () => {
  it('verifies dist/worker/worker.js exists, meets size budgets, preserves ESM & cloudflare:sockets, and runs cleanly', async () => {
    const raw = await fs.readFile(workerBundlePath);
    const code = raw.toString('utf8');
    const gz = gzipSync(raw, { level: 9 });

    expect(raw.byteLength).toBeGreaterThan(0);
    expect(raw.byteLength).toBeLessThan(MAX_RAW_BYTES);
    expect(gz.byteLength).toBeLessThan(MAX_GZIP_BYTES);
    expect(code).toContain('cloudflare:sockets');
    expect(code).toContain('export default');

    const mod = (await import(pathToFileURL(workerBundlePath).href)) as {
      default: { fetch: (req: Request, env: Env, ctx: ExecutionContext) => Promise<Response> };
    };
    expect(typeof mod.default?.fetch).toBe('function');

    const env: Env = { PANEL_KV: new MockKVNamespace() };

    const statusRes = await mod.default.fetch(
      new Request('https://bundle.vasl.test/api/status'),
      env,
      mockCtx,
    );
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as ApiResponse<PanelStatusResponse>;
    expect(statusJson.success).toBe(true);
    expect(statusJson.data?.appName).toBe('Vasl Panel');
    expect(statusJson.data?.kvBound).toBe(true);

    const camoRes = await mod.default.fetch(
      new Request('https://bundle.vasl.test/'),
      env,
      mockCtx,
    );
    expect(camoRes.status).toBe(200);
    expect(await camoRes.text()).toContain('Edge Systems Journal');

    const panelRes = await mod.default.fetch(
      new Request('https://bundle.vasl.test/panel'),
      env,
      mockCtx,
    );
    expect(panelRes.status).toBe(200);
    expect(panelRes.headers.get('content-type')).toContain('text/html');
  });

  it('verifies dist/pages/_worker.js exists, meets size budgets, preserves ESM & cloudflare:sockets, and runs cleanly', async () => {
    const raw = await fs.readFile(pagesBundlePath);
    const code = raw.toString('utf8');
    const gz = gzipSync(raw, { level: 9 });

    expect(raw.byteLength).toBeGreaterThan(0);
    expect(raw.byteLength).toBeLessThan(MAX_RAW_BYTES);
    expect(gz.byteLength).toBeLessThan(MAX_GZIP_BYTES);
    expect(code).toContain('cloudflare:sockets');
    expect(code).toContain('export default');

    const mod = (await import(pathToFileURL(pagesBundlePath).href)) as {
      default: { fetch: (req: Request, env: Env, ctx: ExecutionContext) => Promise<Response> };
    };
    expect(typeof mod.default?.fetch).toBe('function');

    const env: Env = {
      PANEL_KV: new MockKVNamespace(),
      ASSETS: new MockAssetsFetcher(),
    };

    const statusRes = await mod.default.fetch(
      new Request('https://pages.vasl.test/api/status'),
      env,
      mockCtx,
    );
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as ApiResponse<PanelStatusResponse>;
    expect(statusJson.success).toBe(true);

    const panelRes = await mod.default.fetch(
      new Request('https://pages.vasl.test/panel'),
      env,
      mockCtx,
    );
    expect(panelRes.status).toBe(200);
    expect(await panelRes.text()).toContain('Vasl Panel Pages UI');
  });
});
