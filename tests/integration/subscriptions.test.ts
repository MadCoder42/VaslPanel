import yaml from 'js-yaml';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { base64ToBytes } from '../../src/auth/crypto';
import { KV_KEYS } from '../../src/shared/constants';
import { createDefaultSettings } from '../../src/shared/defaults';
import type { Env, PanelSettings } from '../../src/shared/types';
import worker from '../../src/worker';
import { createMockWarpAccount, MockKVNamespace } from '../fixtures/mock-kv';

const mockCtx = {
  waitUntil: vi.fn(),
  passThroughOnException: vi.fn(),
  props: {},
} as unknown as ExecutionContext;

describe('Subscription Router & User-Agent Auto-Detection Integration', () => {
  let kv: MockKVNamespace;
  let env: Env;
  let settings: PanelSettings;

  beforeEach(async () => {
    kv = new MockKVNamespace();
    env = { PANEL_KV: kv };
    settings = createDefaultSettings({
      UUID: '11223344-5566-4778-99aa-bbccddeeff00',
      TROJAN_PASSWORD: 'SubTrojanPassword!',
    });
    settings.subPath = 'my-secret-sub';
    settings.profileTitle = 'Vasl Edge Sub';
    settings.updateIntervalHours = 6;
    settings.cleanIPs = ['104.16.132.229'];
    settings.warp.primaryAccount = createMockWarpAccount();
    settings.warp.secondaryAccount = createMockWarpAccount({
      id: 'sec-warp',
      ipv4: '172.16.0.8',
      reserved: [3, 2, 1],
    });
    settings.warp.wowEnabled = true;

    await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));
  });

  function fetchSub(path: string, userAgent?: string): Promise<Response> {
    const headers = new Headers();
    if (userAgent) headers.set('user-agent', userAgent);
    return worker.fetch(new Request(`https://sub.vasl.test${path}`, { headers }), env, mockCtx);
  }

  function assertStandardSubscriptionHeaders(res: Response, expectedFilename: string) {
    expect(res.headers.get('profile-title')).toMatch(/^base64:/);
    const b64Title = res.headers.get('profile-title')!.slice('base64:'.length);
    expect(new TextDecoder().decode(base64ToBytes(b64Title))).toBe('Vasl Edge Sub');
    expect(res.headers.get('profile-update-interval')).toBe('6');
    expect(res.headers.get('subscription-userinfo')).toContain('total=');
    expect(res.headers.get('content-disposition')).toBe(
      `inline; filename="${expectedFilename}"`,
    );
  }

  it('auto-detects Clash/Mihomo, Sing-box/Hiddify, and v2rayNG via User-Agent on /<subPath>', async () => {
    // Clash / Mihomo
    const clashRes = await fetchSub('/my-secret-sub', 'ClashMeta/1.18.0 Mihomo');
    expect(clashRes.status).toBe(200);
    expect(clashRes.headers.get('content-type')).toContain('text/yaml');
    assertStandardSubscriptionHeaders(clashRes, 'vasl-clash.yaml');
    const clashDoc = yaml.load(await clashRes.text()) as Record<string, any>;
    expect(Array.isArray(clashDoc.proxies)).toBe(true);
    expect(Array.isArray(clashDoc['proxy-groups'])).toBe(true);

    // Sing-box / Hiddify
    const sbRes = await fetchSub('/my-secret-sub', 'HiddifyNext/2.0.5 (sing-box)');
    expect(sbRes.status).toBe(200);
    expect(sbRes.headers.get('content-type')).toContain('application/json');
    assertStandardSubscriptionHeaders(sbRes, 'vasl-singbox.json');
    const sbJson = (await sbRes.json()) as Record<string, any>;
    expect(sbJson.outbounds.some((o: any) => o.type === 'selector')).toBe(true);

    // v2rayNG -> Base64 URIs
    const normalRes = await fetchSub('/my-secret-sub', 'v2rayNG/1.8.23');
    expect(normalRes.status).toBe(200);
    expect(normalRes.headers.get('content-type')).toContain('text/plain');
    assertStandardSubscriptionHeaders(normalRes, 'vasl-normal.txt');
    const decoded = new TextDecoder().decode(base64ToBytes(await normalRes.text()));
    expect(decoded).toContain('vless://');
    expect(decoded).toContain('trojan://');
  });

  it('serves explicit core endpoints (/normal, /xray, /fragment, /singbox, /clash) and 404 for unknown', async () => {
    const xrayRes = await fetchSub('/my-secret-sub/xray');
    expect(xrayRes.status).toBe(200);
    assertStandardSubscriptionHeaders(xrayRes, 'vasl-xray.json');
    const xrayJson = (await xrayRes.json()) as Record<string, any>[];
    expect(Array.isArray(xrayJson)).toBe(true);
    expect(xrayJson.length).toBeGreaterThan(1);
    expect(xrayJson[0].remarks).not.toContain('(Fragment)');
    expect(xrayJson[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
    expect(xrayJson[xrayJson.length - 1].routing.balancers[0].tag).toBe('best-ping');

    const fragRes = await fetchSub('/my-secret-sub/fragment');
    expect(fragRes.status).toBe(200);
    assertStandardSubscriptionHeaders(fragRes, 'vasl-fragment.json');
    const fragJson = (await fragRes.json()) as Record<string, any>[];
    expect(Array.isArray(fragJson)).toBe(true);
    expect(fragJson.length).toBeGreaterThan(1);
    expect(fragJson[0].remarks).toContain('(Fragment)');
    expect(fragJson[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(true);

    const sbRes = await fetchSub('/my-secret-sub/singbox');
    expect(sbRes.status).toBe(200);
    assertStandardSubscriptionHeaders(sbRes, 'vasl-singbox.json');

    const clashRes = await fetchSub('/my-secret-sub/clash');
    expect(clashRes.status).toBe(200);
    assertStandardSubscriptionHeaders(clashRes, 'vasl-clash.yaml');

    const normRes = await fetchSub('/my-secret-sub/normal');
    expect(normRes.status).toBe(200);
    assertStandardSubscriptionHeaders(normRes, 'vasl-normal.txt');

    const unknownRes = await fetchSub('/my-secret-sub/nonexistent');
    expect(unknownRes.status).toBe(404);
  });

  it('serves WARP endpoints for all 5 cores (wg, amnezia, xray, singbox, clash) and returns 400 if WARP unconfigured', async () => {
    const wgRes = await fetchSub('/my-secret-sub/warp?core=wg');
    expect(wgRes.status).toBe(200);
    assertStandardSubscriptionHeaders(wgRes, 'vasl-wireguard.conf');
    const wgText = await wgRes.text();
    expect(wgText).toContain('[Interface]');
    expect(wgText).not.toContain('Jc =');

    const amneziaRes = await fetchSub('/my-secret-sub/warp?core=amnezia');
    expect(amneziaRes.status).toBe(200);
    assertStandardSubscriptionHeaders(amneziaRes, 'vasl-amneziawg.conf');
    const amneziaText = await amneziaRes.text();
    expect(amneziaText).toContain('Jc = 4');
    expect(amneziaText).toContain('H4 = 4');

    const warpXrayRes = await fetchSub('/my-secret-sub/warp?core=xray');
    expect(warpXrayRes.status).toBe(200);
    assertStandardSubscriptionHeaders(warpXrayRes, 'vasl-warp-xray.json');
    const warpXrayJson = (await warpXrayRes.json()) as Record<string, any>;
    expect(warpXrayJson.outbounds.some((o: any) => o.tag === 'warp-wow')).toBe(true);

    const warpSbRes = await fetchSub('/my-secret-sub/warp?core=singbox');
    expect(warpSbRes.status).toBe(200);
    assertStandardSubscriptionHeaders(warpSbRes, 'vasl-warp-singbox.json');

    const warpClashRes = await fetchSub('/my-secret-sub/warp?core=clash');
    expect(warpClashRes.status).toBe(200);
    assertStandardSubscriptionHeaders(warpClashRes, 'vasl-warp-clash.yaml');
    const warpClashDoc = yaml.load(await warpClashRes.text()) as Record<string, any>;
    expect(warpClashDoc.proxies[0].type).toBe('wireguard');

    // Missing WARP primary account returns 400
    settings.warp.primaryAccount = null;
    await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));
    const missingWarpRes = await fetchSub('/my-secret-sub/warp?core=wg');
    expect(missingWarpRes.status).toBe(400);
  });
});
