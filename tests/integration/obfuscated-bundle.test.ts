import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import {
  CIPHER_SUITES_PRESETS,
  DIAL_MODE_PRESETS,
  FINAL_MASK_PRESETS,
  KV_KEYS,
} from '../../src/shared/constants';
import { createDefaultSettings } from '../../src/shared/defaults';
import type { ApiResponse, Env, PanelStatusResponse } from '../../src/shared/types';
import { MockAssetsFetcher, MockKVNamespace } from '../fixtures/mock-kv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

const workerBundlePath = path.join(rootDir, 'dist', 'worker', 'worker.js');
const pagesBundlePath = path.join(rootDir, 'dist', 'pages', '_worker.js');
const pagesIndexPath = path.join(rootDir, 'dist', 'pages', 'index.html');
const pagesAssetsDir = path.join(rootDir, 'dist', 'pages', 'assets');

const MAX_RAW_BYTES = 1024 * 1024; // 1 MB
const MAX_GZIP_BYTES = 350 * 1024; // 350 KB

const FORBIDDEN_PLAINTEXT_SIGNATURES = [
  'vless',
  'trojan',
  'proxyip',
  'v2rayng',
  'hiddify',
  'amnezia',
  'sec-websocket-protocol',
  'WebSocketPair',
  'finalmask',
  'ciphersuites',
  'dialmode',
  'tlshello',
  'pattng',
  'antidpi',
  'anti-dpi',
  'snispoof',
  'sni-spoof',
  'semi-python-ciphersuites',
  'real-firefox-ciphersuites',
  'psiphon',
  'aether',
  'aethercommand',
  '_0x',
];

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
    const expectedVersion =
      (process.env.VASL_VERSION || '').trim().replace(/^v(?=\d)/i, '') || '1.0.0';
    expect(statusJson.success).toBe(true);
    expect(statusJson.data?.appName).toBe('Vasl Panel');
    expect(statusJson.data?.version).toBe(expectedVersion);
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

    // Runtime check for obfuscated Anti-DPI & SNI-Spoof subscription routing
    const antiDpiSettings = createDefaultSettings();
    antiDpiSettings.cleanIPs = ['104.16.132.229'];
    antiDpiSettings.tlsPorts = [443];
    antiDpiSettings.fragment.enabled = true;
    antiDpiSettings.antiDpiTls = {
      fingerprint: 'unsafe',
      cipherSuitesEnabled: true,
      cipherSuites: CIPHER_SUITES_PRESETS[0].value,
    };
    antiDpiSettings.finalMask = {
      enabled: true,
      rawJson: FINAL_MASK_PRESETS[0].value,
    };
    antiDpiSettings.dialMode = {
      enabled: true,
      mode: DIAL_MODE_PRESETS[2].value,
    };
    await env.PANEL_KV!.put(KV_KEYS.SETTINGS, JSON.stringify(antiDpiSettings));
    const t = antiDpiSettings.subToken;

    // Missing token returns fail-closed 404
    const noTokenRes = await mod.default.fetch(
      new Request('https://bundle.vasl.test/sub/anti-dpi'),
      env,
      mockCtx,
    );
    expect(noTokenRes.status).toBe(404);

    const antiDpiRes = await mod.default.fetch(
      new Request(`https://bundle.vasl.test/sub/anti-dpi/${t}`),
      env,
      mockCtx,
    );
    expect(antiDpiRes.status).toBe(200);
    const antiDpiJson = (await antiDpiRes.json()) as Record<string, any>[];
    expect(antiDpiJson[0].remarks).toContain('(Anti-DPI)');
    expect(antiDpiJson[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
    const proxyOut = antiDpiJson[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(proxyOut.streamSettings.finalmask).toEqual(JSON.parse(FINAL_MASK_PRESETS[0].value));
    expect(proxyOut.streamSettings.tlsSettings.fingerprint).toBe('unsafe');
    expect(proxyOut.streamSettings.tlsSettings.cipherSuites).toBe(CIPHER_SUITES_PRESETS[0].value);
    expect(proxyOut.streamSettings.sockopt.dialMode).toBeUndefined();

    const sniSpoofRes = await mod.default.fetch(
      new Request(`https://bundle.vasl.test/sub/sni-spoof/${t}`),
      env,
      mockCtx,
    );
    expect(sniSpoofRes.status).toBe(200);
    const sniSpoofJson = (await sniSpoofRes.json()) as Record<string, any>[];
    expect(sniSpoofJson[0].remarks).toContain('(SNI-Spoof)');
    expect(sniSpoofJson[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
    const spoofProxyOut = sniSpoofJson[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(spoofProxyOut.streamSettings.sockopt.dialMode).toBe(DIAL_MODE_PRESETS[2].value);
    expect(spoofProxyOut.streamSettings.finalmask).toBeUndefined();
    expect(spoofProxyOut.streamSettings.tlsSettings.cipherSuites).toBeUndefined();

    const legacyFragRes = await mod.default.fetch(
      new Request(`https://bundle.vasl.test/sub/fragment/${t}`),
      env,
      mockCtx,
    );
    expect(legacyFragRes.status).toBe(404);

    // Runtime check for obfuscated PattNG Anti-DPI & SNI-Spoof subscription routing
    const pattngAntiDpiRes = await mod.default.fetch(
      new Request(`https://bundle.vasl.test/sub/pattng/anti-dpi/${t}`),
      env,
      mockCtx,
    );
    expect(pattngAntiDpiRes.status).toBe(200);
    const pattngAntiDpiJson = (await pattngAntiDpiRes.json()) as Record<string, any>[];
    expect(pattngAntiDpiJson[0].remarks).toContain('(PattNG Anti-DPI)');
    expect(pattngAntiDpiJson[0].inbounds[0].tag).toBe('socks');
    expect(pattngAntiDpiJson[0].inbounds.some((i: any) => i.tag === 'tun')).toBe(false);
    expect(pattngAntiDpiJson[0].dns.tag).toBe('dns-module');
    expect(pattngAntiDpiJson[0].dns.disableFallbackIfMatch).toBe(true);
    expect(pattngAntiDpiJson[0].outbounds.some((o: any) => o.tag === 'dns-out')).toBe(true);
    expect(pattngAntiDpiJson[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
    const pattngAntiDpiProxy = pattngAntiDpiJson[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(pattngAntiDpiProxy.settings.vnext).toBeUndefined();
    expect(pattngAntiDpiProxy.settings.address).toBeDefined();
    expect('allowInsecure' in pattngAntiDpiProxy.streamSettings.tlsSettings).toBe(false);
    expect(pattngAntiDpiProxy.streamSettings.wsSettings.host).toBeDefined();
    expect(pattngAntiDpiProxy.streamSettings.finalmask).toEqual(JSON.parse(FINAL_MASK_PRESETS[0].value));
    expect(pattngAntiDpiProxy.streamSettings.tlsSettings.fingerprint).toBe('unsafe');
    expect(pattngAntiDpiProxy.streamSettings.tlsSettings.cipherSuites).toBe(CIPHER_SUITES_PRESETS[0].value);
    expect(pattngAntiDpiProxy.streamSettings.sockopt.dialMode).toBeUndefined();

    const pattngSniSpoofRes = await mod.default.fetch(
      new Request(`https://bundle.vasl.test/sub/pattng/sni-spoof/${t}`),
      env,
      mockCtx,
    );
    expect(pattngSniSpoofRes.status).toBe(200);
    const pattngSniSpoofJson = (await pattngSniSpoofRes.json()) as Record<string, any>[];
    expect(pattngSniSpoofJson[0].remarks).toContain('(PattNG SNI-Spoof)');
    expect(pattngSniSpoofJson[0].inbounds[0].tag).toBe('socks');
    expect(pattngSniSpoofJson[0].inbounds.some((i: any) => i.tag === 'tun')).toBe(false);
    expect(pattngSniSpoofJson[0].dns.tag).toBe('dns-module');
    expect(pattngSniSpoofJson[0].dns.disableFallbackIfMatch).toBe(true);
    expect(pattngSniSpoofJson[0].outbounds.some((o: any) => o.tag === 'dns-out')).toBe(true);
    const pattngSpoofProxy = pattngSniSpoofJson[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(pattngSpoofProxy.settings.vnext).toBeUndefined();
    expect(pattngSpoofProxy.settings.address).toBeDefined();
    expect('allowInsecure' in pattngSpoofProxy.streamSettings.tlsSettings).toBe(false);
    expect(pattngSpoofProxy.streamSettings.wsSettings.host).toBeDefined();
    expect(pattngSpoofProxy.streamSettings.sockopt.dialMode).toBe(DIAL_MODE_PRESETS[2].value);
    expect(pattngSpoofProxy.streamSettings.finalmask).toBeUndefined();
    expect(pattngSpoofProxy.streamSettings.tlsSettings.cipherSuites).toBeUndefined();

    // Runtime check for obfuscated PattNG Psiphon subscription routing
    const pattngPsiphonXrayRes = await mod.default.fetch(
      new Request(`https://bundle.vasl.test/sub/pattng/psiphon-xray/${t}`),
      env,
      mockCtx,
    );
    expect(pattngPsiphonXrayRes.status).toBe(200);
    const pattngPsiphonXrayJson = (await pattngPsiphonXrayRes.json()) as Record<string, any>[];
    expect(Array.isArray(pattngPsiphonXrayJson)).toBe(true);
    expect(pattngPsiphonXrayJson[0].remarks).toContain(' (PattNG Psiphon)');
    expect(pattngPsiphonXrayJson[0].aetherCommand).toContain(
      'aether --bind 127.0.0.1:10819 --psiphon-only',
    );
    expect(pattngPsiphonXrayJson[0].aetherCommand).toContain('--upstream socks5://127.0.0.1:10822');
    expect(pattngPsiphonXrayJson[0].inbounds.some((i: any) => i.tag === 'secondary-socks')).toBe(true);
    const psiphonOut = pattngPsiphonXrayJson[0].outbounds.find((o: any) => o.tag === 'psiphon');
    expect(psiphonOut).toEqual({
      tag: 'psiphon',
      protocol: 'socks',
      settings: { address: '127.0.0.1', port: 10819 },
    });

    const pattngPsiphonAntiDpiRes = await mod.default.fetch(
      new Request(`https://bundle.vasl.test/sub/pattng/psiphon-anti-dpi/${t}`),
      env,
      mockCtx,
    );
    expect(pattngPsiphonAntiDpiRes.status).toBe(200);
    const pattngPsiphonAntiDpiJson = (await pattngPsiphonAntiDpiRes.json()) as Record<string, any>[];
    expect(pattngPsiphonAntiDpiJson[0].remarks).toContain(' (PattNG Psiphon Anti-DPI)');
    expect(pattngPsiphonAntiDpiJson[0].aetherCommand).toContain(
      'aether --bind 127.0.0.1:10819 --psiphon-only',
    );
    const psiphonAntiDpiProxy = pattngPsiphonAntiDpiJson[0].outbounds.find(
      (o: any) => o.tag === 'proxy',
    );
    expect(psiphonAntiDpiProxy.streamSettings.finalmask).toEqual(
      JSON.parse(FINAL_MASK_PRESETS[0].value),
    );
    expect(psiphonAntiDpiProxy.streamSettings.tlsSettings.fingerprint).toBe('unsafe');
    expect(psiphonAntiDpiProxy.streamSettings.tlsSettings.cipherSuites).toBe(
      CIPHER_SUITES_PRESETS[0].value,
    );

    const pattngPsiphonSniSpoofRes = await mod.default.fetch(
      new Request(`https://bundle.vasl.test/sub/pattng/psiphon-sni-spoof/${t}`),
      env,
      mockCtx,
    );
    expect(pattngPsiphonSniSpoofRes.status).toBe(200);
    const pattngPsiphonSniSpoofJson = (await pattngPsiphonSniSpoofRes.json()) as Record<
      string,
      any
    >[];
    expect(pattngPsiphonSniSpoofJson[0].remarks).toContain(' (PattNG Psiphon SNI-Spoof)');
    expect(pattngPsiphonSniSpoofJson[0].aetherCommand).toContain(
      'aether --bind 127.0.0.1:10819 --psiphon-only',
    );
    const psiphonSpoofProxy = pattngPsiphonSniSpoofJson[0].outbounds.find(
      (o: any) => o.tag === 'proxy',
    );
    expect(psiphonSpoofProxy.streamSettings.sockopt.dialMode).toBe(DIAL_MODE_PRESETS[2].value);
    expect(psiphonSpoofProxy.streamSettings.finalmask).toBeUndefined();
    expect(psiphonSpoofProxy.streamSettings.tlsSettings.cipherSuites).toBeUndefined();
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

  it('passes Static Signature Audit with ZERO plaintext proxy keywords or _0x signatures across all dist outputs', async () => {
    const assetEntries = await fs.readdir(pagesAssetsDir);
    const assetJsFiles = assetEntries
      .filter((name) => name.endsWith('.js'))
      .map((name) => path.join(pagesAssetsDir, name));

    expect(assetJsFiles.length).toBeGreaterThan(0);

    const filesToAudit = [workerBundlePath, pagesBundlePath, pagesIndexPath, ...assetJsFiles];
    const violations: string[] = [];

    for (const filePath of filesToAudit) {
      const content = await fs.readFile(filePath, 'utf8');
      const lower = content.toLowerCase();
      const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');

      for (const sig of FORBIDDEN_PLAINTEXT_SIGNATURES) {
        const idx = lower.indexOf(sig.toLowerCase());
        if (idx !== -1) {
          const snippet = content.slice(Math.max(0, idx - 25), Math.min(content.length, idx + sig.length + 25));
          violations.push(`${relPath} matched "${sig}" near: ${JSON.stringify(snippet)}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
