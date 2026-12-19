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

  describe('Telegram Webhook (/api/telegram/webhook) & Admin Management', () => {
    const VALID_TOKEN = '123456789:AAH_abcdefghijklmnopqrstuvwxyz12345';
    const VALID_SECRET = 'tg_secret_token_0123456789_abcdef';

    async function getAdminCookie(testEnv: Env): Promise<string> {
      const setupRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/auth/setup', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ password: 'SuperStrongAdminPassword!' }),
        }),
        testEnv,
        mockCtx,
      );
      expect(setupRes.status).toBe(200);
      const setCookie = setupRes.headers.get('set-cookie') || '';
      return setCookie.split(';')[0];
    }

    it('enforces fail-closed stealth 404 on unconfigured/missing/invalid secret, non-POST, and oversized bodies, and replies to authorized /status, /sub, /warp', async () => {
      // Disabled/unconfigured returns stealth 404
      const disabledRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message: { chat: { id: 12345 }, text: '/status' } }),
        }),
        env,
        mockCtx,
      );
      expect(disabledRes.status).toBe(404);

      // Non-POST returns stealth 404
      const getRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', { method: 'GET' }),
        env,
        mockCtx,
      );
      expect(getRes.status).toBe(404);

      const tgEnv: Env = {
        PANEL_KV: kv,
        TG_BOT_TOKEN: VALID_TOKEN,
        TG_CHAT_ID: '987654321, -100555666',
        TG_WEBHOOK_SECRET: VALID_SECRET,
      };

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

      // Missing X-Telegram-Bot-Api-Secret-Token -> stealth 404
      const noSecretRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message: { chat: { id: 987654321 }, text: '/status' } }),
        }),
        tgEnv,
        mockCtx,
      );
      expect(noSecretRes.status).toBe(404);
      expect(fetchSpy).not.toHaveBeenCalled();

      // Wrong X-Telegram-Bot-Api-Secret-Token -> stealth 404
      const badSecretRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-telegram-bot-api-secret-token': 'wrong-secret-token-value',
          },
          body: JSON.stringify({ message: { chat: { id: 987654321 }, text: '/status' } }),
        }),
        tgEnv,
        mockCtx,
      );
      expect(badSecretRes.status).toBe(404);
      expect(fetchSpy).not.toHaveBeenCalled();

      // Oversized payload (> 64 KB) -> stealth 404
      const oversizedRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-telegram-bot-api-secret-token': VALID_SECRET,
          },
          body: JSON.stringify({ message: { chat: { id: 987654321 }, text: 'a'.repeat(70_000) } }),
        }),
        tgEnv,
        mockCtx,
      );
      expect(oversizedRes.status).toBe(404);
      expect(fetchSpy).not.toHaveBeenCalled();

      // Fail-closed when TG_CHAT_ID is empty -> zero outbound calls
      const noChatEnv: Env = {
        PANEL_KV: kv,
        TG_BOT_TOKEN: VALID_TOKEN,
        TG_WEBHOOK_SECRET: VALID_SECRET,
      };
      const emptyChatRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-telegram-bot-api-secret-token': VALID_SECRET,
          },
          body: JSON.stringify({ message: { chat: { id: 987654321 }, text: '/sub' } }),
        }),
        noChatEnv,
        mockCtx,
      );
      expect(emptyChatRes.status).toBe(200);
      expect(await emptyChatRes.json()).toEqual({
        success: true,
        data: { unauthorized: true },
      });
      expect(fetchSpy).not.toHaveBeenCalled();

      // Unauthorized chat ID with valid secret
      const unauthRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-telegram-bot-api-secret-token': VALID_SECRET,
          },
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
          headers: {
            'content-type': 'application/json',
            'x-telegram-bot-api-secret-token': VALID_SECRET,
          },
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

      // Authorized /sub (second allowed group Chat ID)
      const subRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-telegram-bot-api-secret-token': VALID_SECRET,
          },
          body: JSON.stringify({ message: { chat: { id: -100555666 }, text: '/sub' } }),
        }),
        tgEnv,
        mockCtx,
      );
      expect(subRes.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      const subPayload = JSON.parse(String(fetchSpy.mock.calls[1][1]?.body)) as { text: string };
      const t = settings.subToken;
      expect(subPayload.text).toContain(`https://edge.vasl.test/sub/${t}#Vasl-Auto`);
      expect(subPayload.text).toContain(`https://edge.vasl.test/sub/anti-dpi/${t}#Vasl-Anti-DPI`);
      expect(subPayload.text).toContain(`https://edge.vasl.test/sub/sni-spoof/${t}#Vasl-SNI-Spoof`);
      expect(subPayload.text).toContain(
        `https://edge.vasl.test/sub/pattng/xray/${t}#Vasl-Pattng-Xray`,
      );
      expect(subPayload.text).toContain(
        `https://edge.vasl.test/sub/pattng/anti-dpi/${t}#Vasl-Pattng-Anti-DPI`,
      );
      expect(subPayload.text).toContain(
        `https://edge.vasl.test/sub/pattng/sni-spoof/${t}#Vasl-Pattng-SNI-Spoof`,
      );
      expect(subPayload.text).toContain(
        `https://edge.vasl.test/sub/pattng/psiphon-xray/${t}#Vasl-Pattng-Psiphon-Xray`,
      );
      expect(subPayload.text).toContain(
        `https://edge.vasl.test/sub/pattng/psiphon-anti-dpi/${t}#Vasl-Pattng-Psiphon-Anti-DPI`,
      );
      expect(subPayload.text).toContain(
        `https://edge.vasl.test/sub/pattng/psiphon-sni-spoof/${t}#Vasl-Pattng-Psiphon-SNI-Spoof`,
      );
      expect(subPayload.text).not.toContain('/sub/fragment');
      expect(subPayload.text).toContain('https://edge.vasl.test/dns-query');

      // Authorized /warp with WARP account configured
      settings.warp.primaryAccount = createMockWarpAccount();
      await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));
      const warpRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-telegram-bot-api-secret-token': VALID_SECRET,
          },
          body: JSON.stringify({ message: { chat: { id: 987654321 }, text: '/warp' } }),
        }),
        tgEnv,
        mockCtx,
      );
      expect(warpRes.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      const warpPayload = JSON.parse(String(fetchSpy.mock.calls[2][1]?.body)) as { text: string };
      expect(warpPayload.text).toContain(
        `https://edge.vasl.test/sub/warp/${t}?core=xray#Vasl-WARP-Xray`,
      );
      expect(warpPayload.text).toContain(
        `https://edge.vasl.test/sub/pattng/warp/${t}#Vasl-Pattng-WARP`,
      );
    });

    it('manages isolated KV Telegram config, masks secrets, excludes from settings/export, and handles webhook register/info/rotate/test/delete', async () => {
      // Unauthenticated management routes -> 401
      const unauthGet = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/config'),
        env,
        mockCtx,
      );
      expect(unauthGet.status).toBe(401);

      const cookie = await getAdminCookie(env);

      // Save Telegram config to isolated KV key
      const saveRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/config', {
          method: 'PUT',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({
            enabled: true,
            botToken: VALID_TOKEN,
            allowedChatIds: ['987654321'],
          }),
        }),
        env,
        mockCtx,
      );
      expect(saveRes.status).toBe(200);
      const savedText = await saveRes.text();
      // Raw botToken must NEVER be echoed back
      expect(savedText).not.toContain(VALID_TOKEN);
      const savedJson = JSON.parse(savedText) as {
        success: boolean;
        data: {
          enabled: boolean;
          source: string;
          hasBotToken: boolean;
          maskedBotToken: string;
          hasWebhookSecret: boolean;
          allowedChatIds: string[];
          webhookUrl: string;
          ready: boolean;
        };
      };
      expect(savedJson.data).toMatchObject({
        enabled: true,
        source: 'kv',
        hasBotToken: true,
        maskedBotToken: '123456789:••••2345',
        hasWebhookSecret: true,
        allowedChatIds: ['987654321'],
        webhookUrl: 'https://edge.vasl.test/api/telegram/webhook',
        ready: true,
      });

      // Verify PanelSettings & export NEVER contain botToken or webhookSecret
      const storedRaw = JSON.parse((await kv.get(KV_KEYS.TELEGRAM)) || '{}') as {
        webhookSecret: string;
      };
      expect(storedRaw.webhookSecret.length).toBeGreaterThanOrEqual(32);

      const exportRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/settings/export', { headers: { cookie } }),
        env,
        mockCtx,
      );
      const exportText = await exportRes.text();
      expect(exportText).not.toContain(VALID_TOKEN);
      expect(exportText).not.toContain(storedRaw.webhookSecret);

      // /api/status reports telegramEnabled: true
      const statusApiRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/status', { headers: { cookie } }),
        env,
        mockCtx,
      );
      const statusApiJson = (await statusApiRes.json()) as {
        data: { telegramEnabled: boolean };
      };
      expect(statusApiJson.data.telegramEnabled).toBe(true);

      // Mock Telegram Bot API for setWebhook / getWebhookInfo / rotate / test / delete
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) => {
        const urlStr = String(u);
        if (urlStr.endsWith('/getWebhookInfo')) {
          return new Response(
            JSON.stringify({
              ok: true,
              result: {
                url: 'https://edge.vasl.test/api/telegram/webhook',
                has_custom_certificate: false,
                pending_update_count: 2,
                allowed_updates: ['message'],
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
      });

      // Register webhook
      const regRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook/register', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({ dropPendingUpdates: true }),
        }),
        env,
        mockCtx,
      );
      expect(regRes.status).toBe(200);
      const regCallBody = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)) as {
        url: string;
        secret_token: string;
        allowed_updates: string[];
        drop_pending_updates: boolean;
      };
      expect(regCallBody).toEqual({
        url: 'https://edge.vasl.test/api/telegram/webhook',
        secret_token: storedRaw.webhookSecret,
        allowed_updates: ['message'],
        drop_pending_updates: true,
      });

      // Get webhook info
      const infoRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook/info', { headers: { cookie } }),
        env,
        mockCtx,
      );
      expect(infoRes.status).toBe(200);
      const infoJson = (await infoRes.json()) as {
        data: { matchesCurrentHost: boolean; pendingUpdateCount: number };
      };
      expect(infoJson.data.matchesCurrentHost).toBe(true);
      expect(infoJson.data.pendingUpdateCount).toBe(2);

      // Rotate secret (atomic: updates Telegram & persists new secret)
      const rotateRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook/rotate-secret', {
          method: 'POST',
          headers: { cookie },
        }),
        env,
        mockCtx,
      );
      expect(rotateRes.status).toBe(200);
      const rotatedStored = JSON.parse((await kv.get(KV_KEYS.TELEGRAM)) || '{}') as {
        webhookSecret: string;
      };
      expect(rotatedStored.webhookSecret).not.toBe(storedRaw.webhookSecret);

      // Rotate failure MUST NOT overwrite existing working KV secret, and MUST redact token
      fetchSpy.mockRejectedValueOnce(
        new Error(`Network error calling https://api.telegram.org/bot${VALID_TOKEN}/setWebhook`),
      );
      const failRotateRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook/rotate-secret', {
          method: 'POST',
          headers: { cookie },
        }),
        env,
        mockCtx,
      );
      expect(failRotateRes.status).toBe(502);
      const failRotateText = await failRotateRes.text();
      expect(failRotateText).not.toContain(VALID_TOKEN);
      const afterFailStored = JSON.parse((await kv.get(KV_KEYS.TELEGRAM)) || '{}') as {
        webhookSecret: string;
      };
      expect(afterFailStored.webhookSecret).toBe(rotatedStored.webhookSecret);

      // Send test message (rejects non-allowed Chat ID, succeeds on allowed Chat ID)
      const badTestRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/test', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({ chatId: '111111' }),
        }),
        env,
        mockCtx,
      );
      expect(badTestRes.status).toBe(400);

      const okTestRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/test', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({}),
        }),
        env,
        mockCtx,
      );
      expect(okTestRes.status).toBe(200);

      // Delete webhook
      const delRes = await worker.fetch(
        new Request('https://edge.vasl.test/api/telegram/webhook/delete', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({ dropPendingUpdates: false }),
        }),
        env,
        mockCtx,
      );
      expect(delRes.status).toBe(200);
    });
  });
});
