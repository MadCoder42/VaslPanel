import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pagesWorker from '../../src/pages-worker';
import { KV_KEYS } from '../../src/shared/constants';
import { createDefaultSettings } from '../../src/shared/defaults';
import type { Env, PanelSettings } from '../../src/shared/types';
import worker from '../../src/worker';
import { MockAssetsFetcher, MockKVNamespace, createMockWarpAccount } from '../fixtures/mock-kv';

const mockCtx = {
  waitUntil: vi.fn(),
  passThroughOnException: vi.fn(),
  props: {},
} as unknown as ExecutionContext;

describe('Private DoH, Camouflage Fallback, Panel Serving & Telegram Webhook', () => {
  let kv: MockKVNamespace;
  let env: Env;
  let settings: PanelSettings;

  beforeEach(async () => {
    kv = new MockKVNamespace();
    settings = createDefaultSettings();
    settings.panelPath = 'admin-secret';
    await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));
    env = { PANEL_KV: kv };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Private DNS-over-HTTPS (/dns-query)', () => {
    it('handles OPTIONS preflight, GET wireformat, GET dns-json, POST wireformat, and error statuses', async () => {
      const optRes = await worker.fetch(
        new Request('https://edge.vasl.test/dns-query', { method: 'OPTIONS' }),
        env,
        mockCtx,
      );
      expect(optRes.status).toBe(204);
      expect(optRes.headers.get('access-control-allow-origin')).toBe('*');

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        const u = String(url);
        if (init?.method === 'POST') {
          return new Response(new Uint8Array([0xaa, 0xbb, 0xcc]), {
            status: 200,
            headers: { 'content-type': 'application/dns-message' },
          });
        }
        if (u.includes('name=example.com')) {
          return new Response(JSON.stringify({ Status: 0, Answer: [{ data: '93.184.216.34' }] }), {
            status: 200,
            headers: { 'content-type': 'application/dns-json' },
          });
        }
        return new Response(new Uint8Array([0x01, 0x02]), {
          status: 200,
          headers: { 'content-type': 'application/dns-message' },
        });
      });

      // GET ?dns=...
      const getWire = await worker.fetch(
        new Request('https://edge.vasl.test/dns-query?dns=AAABAAABAAAAAAAAA3d3dwdleGFtcGxlA2NvbQAAAQAB'),
        env,
        mockCtx,
      );
      expect(getWire.status).toBe(200);
      expect(getWire.headers.get('content-type')).toContain('application/dns-message');
      expect(Array.from(new Uint8Array(await getWire.arrayBuffer()))).toEqual([0x01, 0x02]);

      // GET ?name=example.com&type=A
      const getJson = await worker.fetch(
        new Request('https://edge.vasl.test/dns-query?name=example.com&type=A', {
          headers: { accept: 'application/dns-json' },
        }),
        env,
        mockCtx,
      );
      expect(getJson.status).toBe(200);
      expect(getJson.headers.get('content-type')).toContain('application/dns-json');
      expect(await getJson.json()).toMatchObject({ Status: 0 });

      // POST application/dns-message
      const postWire = await worker.fetch(
        new Request('https://edge.vasl.test/dns-query', {
          method: 'POST',
          headers: { 'content-type': 'application/dns-message' },
          body: new Uint8Array([0x12, 0x34, 0x01, 0x00]),
        }),
        env,
        mockCtx,
      );
      expect(postWire.status).toBe(200);
      expect(Array.from(new Uint8Array(await postWire.arrayBuffer()))).toEqual([0xaa, 0xbb, 0xcc]);
      expect(fetchSpy).toHaveBeenCalledTimes(3);

      // Unsupported content-type -> 415
      const badCt = await worker.fetch(
        new Request('https://edge.vasl.test/dns-query', {
          method: 'POST',
          headers: { 'content-type': 'text/plain' },
          body: 'hello',
        }),
        env,
        mockCtx,
      );
      expect(badCt.status).toBe(415);

      // Unsupported method -> 405
      const badMethod = await worker.fetch(
        new Request('https://edge.vasl.test/dns-query', { method: 'DELETE' }),
        env,
        mockCtx,
      );
      expect(badMethod.status).toBe(405);
    });
  });

  describe('Camouflage Fallback & Panel UI Routing', () => {
    it('serves blog, maintenance, and nginx camouflage templates on /', async () => {
      // blog (default)
      const blogRes = await worker.fetch(new Request('https://edge.vasl.test/'), env, mockCtx);
      expect(blogRes.status).toBe(200);
      expect(await blogRes.text()).toContain('Edge Systems Journal');

      // maintenance
      settings.camouflage.templateName = 'maintenance';
      await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));
      const maintRes = await worker.fetch(new Request('https://edge.vasl.test/'), env, mockCtx);
      expect(maintRes.status).toBe(503);
      expect(maintRes.headers.get('retry-after')).toBe('3600');
      expect(await maintRes.text()).toContain('Scheduled Maintenance');

      // nginx
      settings.camouflage.templateName = 'nginx';
      await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));
      const nginxRes = await worker.fetch(new Request('https://edge.vasl.test/'), env, mockCtx);
      expect(nginxRes.status).toBe(200);
      expect(nginxRes.headers.get('server')).toBe('nginx/1.26.2');
      expect(await nginxRes.text()).toContain('Welcome to nginx!');
    });

    it('reverse-proxies fallback URL and strips sensitive upstream headers', async () => {
      settings.camouflage.mode = 'reverse-proxy';
      settings.camouflage.fallbackUrl = 'https://decoy.example.org';
      await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('<html><body>Decoy Site</body></html>', {
          status: 200,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'set-cookie': 'session=leak',
            'content-security-policy': "default-src 'self'",
          },
        }),
      );

      const res = await worker.fetch(new Request('https://edge.vasl.test/about?q=1'), env, mockCtx);
      expect(res.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://decoy.example.org/about?q=1',
        expect.objectContaining({ method: 'GET' }),
      );
      expect(res.headers.get('set-cookie')).toBeNull();
      expect(res.headers.get('content-security-policy')).toBeNull();
      expect(await res.text()).toContain('Decoy Site');
    });

    it('serves embedded UI HTML on /<panelPath> in Worker and via ASSETS in Pages', async () => {
      const workerPanel = await worker.fetch(
        new Request('https://edge.vasl.test/admin-secret'),
        env,
        mockCtx,
      );
      expect(workerPanel.status).toBe(200);
      expect(workerPanel.headers.get('content-type')).toContain('text/html');
      expect(workerPanel.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(await workerPanel.text()).toMatch(/<!doctype html>/i);

      // Pages worker uses env.ASSETS
      const pagesEnv: Env = { PANEL_KV: kv, ASSETS: new MockAssetsFetcher() };
      const pagesPanel = await pagesWorker.fetch(
        new Request('https://edge.vasl.test/admin-secret'),
        pagesEnv,
        mockCtx,
      );
      expect(pagesPanel.status).toBe(200);
      expect(pagesPanel.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(await pagesPanel.text()).toContain('Vasl Panel Pages UI');

      const pagesAsset = await pagesWorker.fetch(
        new Request('https://edge.vasl.test/assets/app.js'),
        pagesEnv,
        mockCtx,
      );
      expect(pagesAsset.status).toBe(200);
      expect(await pagesAsset.text()).toContain('vasl-pages-asset');
    });
  });

  describe('Telegram Webhook (/api/telegram/webhook)', () => {
    it('returns disabled without TG_BOT_TOKEN, rejects unauthorized chat, and replies to /status & /sub', async () => {
      // Disabled when TG_BOT_TOKEN not set
      const disabledRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message: { chat: { id: 12345 }, text: '/status' } }),
        }),
        env,
        mockCtx,
      );
      expect(disabledRes.status).toBe(200);
      expect(await disabledRes.json()).toEqual({
        success: true,
        data: { enabled: false, ignored: true },
      });

      const tgEnv: Env = {
        PANEL_KV: kv,
        TG_BOT_TOKEN: '123456:TEST_BOT_TOKEN',
        TG_CHAT_ID: '987654321',
      };

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

      // Unauthorized chat ID
      const unauthRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message: { chat: { id: 111111 }, text: '/status' } }),
        }),
        tgEnv,
        mockCtx,
      );
      expect(unauthRes.status).toBe(200);
      expect(await unauthRes.json()).toEqual({
        success: true,
        data: { unauthorized: true },
      });
      expect(fetchSpy).not.toHaveBeenCalled();

      // Authorized /status
      const statusRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message: { chat: { id: 987654321 }, text: '/status' } }),
        }),
        tgEnv,
        mockCtx,
      );
      expect(statusRes.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const statusPayload = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)) as {
        chat_id: number;
        text: string;
      };
      expect(statusPayload.chat_id).toBe(987654321);
      expect(statusPayload.text).toContain('Vasl Panel Status');
      expect(statusPayload.text).toContain('KV Storage: Bound');

      // Authorized /sub
      const subRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message: { chat: { id: 987654321 }, text: '/sub' } }),
        }),
        tgEnv,
        mockCtx,
      );
      expect(subRes.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      const subPayload = JSON.parse(String(fetchSpy.mock.calls[1][1]?.body)) as { text: string };
      expect(subPayload.text).toContain('https://edge.vasl.test/sub');
      expect(subPayload.text).toContain('https://edge.vasl.test/sub/anti-dpi');
      expect(subPayload.text).toContain('https://edge.vasl.test/sub/sni-spoof');
      expect(subPayload.text).toContain('https://edge.vasl.test/sub/pattng/xray');
      expect(subPayload.text).toContain('https://edge.vasl.test/sub/pattng/anti-dpi');
      expect(subPayload.text).toContain('https://edge.vasl.test/sub/pattng/sni-spoof');
      expect(subPayload.text).toContain('https://edge.vasl.test/sub/pattng/psiphon-xray');
      expect(subPayload.text).toContain('https://edge.vasl.test/sub/pattng/psiphon-anti-dpi');
      expect(subPayload.text).toContain('https://edge.vasl.test/sub/pattng/psiphon-sni-spoof');
      expect(subPayload.text).not.toContain('/sub/fragment');
      expect(subPayload.text).toContain('https://edge.vasl.test/dns-query');

      // Authorized /warp with WARP account configured
      settings.warp.primaryAccount = createMockWarpAccount();
      await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));
      const warpRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message: { chat: { id: 987654321 }, text: '/warp' } }),
        }),
        tgEnv,
        mockCtx,
      );
      expect(warpRes.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      const warpPayload = JSON.parse(String(fetchSpy.mock.calls[2][1]?.body)) as { text: string };
      expect(warpPayload.text).toContain('https://edge.vasl.test/sub/warp?core=xray');
      expect(warpPayload.text).toContain('https://edge.vasl.test/sub/pattng/warp');
    });
  });
});
