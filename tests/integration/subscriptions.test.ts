import yaml from 'js-yaml';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { base64ToBytes } from '../../src/auth/crypto';
import { buildSubscriptionUrls } from '../../src/cores/subscription';
import {
  CIPHER_SUITES_PRESETS,
  DIAL_MODE_PRESETS,
  FINAL_MASK_PRESETS,
  KV_KEYS,
} from '../../src/shared/constants';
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
    settings.subToken = 'FUoJcYUgIzC2UzFu';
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

  function assertStandardSubscriptionHeaders(
    res: Response,
    expectedFilename: string,
    expectedTitle: string,
  ) {
    expect(res.headers.get('profile-title')).toMatch(/^base64:/);
    const b64Title = res.headers.get('profile-title')!.slice('base64:'.length);
    expect(new TextDecoder().decode(base64ToBytes(b64Title))).toBe(expectedTitle);
    expect(res.headers.get('profile-update-interval')).toBe('6');
    expect(res.headers.get('subscription-userinfo')).toContain('total=');
    expect(res.headers.get('content-disposition')).toBe(
      `inline; filename="${expectedFilename}"`,
    );
  }

  it('auto-detects Clash/Mihomo, Sing-box/Hiddify, and v2rayNG via User-Agent on /<subPath>/<subToken> and rejects missing/wrong tokens with 404', async () => {
    // Missing, wrong, or wrong-case subToken -> fail-closed 404
    expect((await fetchSub('/my-secret-sub', 'v2rayNG/1.8.23')).status).toBe(404);
    expect((await fetchSub('/my-secret-sub/xray')).status).toBe(404);
    expect((await fetchSub('/my-secret-sub/pattng/xray')).status).toBe(404);
    expect((await fetchSub('/my-secret-sub/WRONGTOKEN123456')).status).toBe(404);
    expect((await fetchSub('/my-secret-sub/pattng/xray/fuojcyugizc2uzfu')).status).toBe(404);

    // Clash / Mihomo
    const clashRes = await fetchSub('/my-secret-sub/FUoJcYUgIzC2UzFu', 'ClashMeta/1.18.0 Mihomo');
    expect(clashRes.status).toBe(200);
    expect(clashRes.headers.get('content-type')).toContain('text/yaml');
    assertStandardSubscriptionHeaders(clashRes, 'profile.yaml', 'Vasl-Edge-Sub-Auto');
    const clashDoc = yaml.load(await clashRes.text()) as Record<string, any>;
    expect(Array.isArray(clashDoc.proxies)).toBe(true);
    expect(Array.isArray(clashDoc['proxy-groups'])).toBe(true);

    // Sing-box / Hiddify
    const sbRes = await fetchSub('/my-secret-sub/FUoJcYUgIzC2UzFu', 'HiddifyNext/2.0.5 (sing-box)');
    expect(sbRes.status).toBe(200);
    expect(sbRes.headers.get('content-type')).toContain('application/json');
    assertStandardSubscriptionHeaders(sbRes, 'config.json', 'Vasl-Edge-Sub-Auto');
    const sbJson = (await sbRes.json()) as Record<string, any>;
    expect(sbJson.outbounds.some((o: any) => o.type === 'selector')).toBe(true);

    // v2rayNG -> Base64 URIs
    const normalRes = await fetchSub('/my-secret-sub/FUoJcYUgIzC2UzFu', 'v2rayNG/1.8.23');
    expect(normalRes.status).toBe(200);
    expect(normalRes.headers.get('content-type')).toContain('text/plain');
    assertStandardSubscriptionHeaders(normalRes, 'profile.txt', 'Vasl-Edge-Sub-Auto');
    const decoded = new TextDecoder().decode(base64ToBytes(await normalRes.text()));
    expect(decoded).toContain('vless://');
    expect(decoded).toContain('trojan://');
  });

  it('serves explicit core endpoints (/normal, /xray, /anti-dpi, /sni-spoof, /singbox, /clash) with token + synced profile-title and returns 404 for /fragment and unknown', async () => {
    const t = settings.subToken;
    const xrayRes = await fetchSub(`/my-secret-sub/xray/${t}`);
    expect(xrayRes.status).toBe(200);
    assertStandardSubscriptionHeaders(xrayRes, 'config.json', 'Vasl-Edge-Sub-Xray');
    const xrayJson = (await xrayRes.json()) as Record<string, any>[];
    expect(Array.isArray(xrayJson)).toBe(true);
    expect(xrayJson.length).toBeGreaterThan(1);
    expect(xrayJson[0].remarks).not.toContain('(Anti-DPI)');
    expect(xrayJson[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
    expect(xrayJson[xrayJson.length - 1].routing.balancers[0].tag).toBe('best-ping');

    const legacyFragRes = await fetchSub(`/my-secret-sub/fragment/${t}`);
    expect(legacyFragRes.status).toBe(404);

    const antiDpiRes = await fetchSub(`/my-secret-sub/anti-dpi/${t}`);
    expect(antiDpiRes.status).toBe(200);
    assertStandardSubscriptionHeaders(antiDpiRes, 'config.json', 'Vasl-Edge-Sub-Anti-DPI');
    const antiDpiJson = (await antiDpiRes.json()) as Record<string, any>[];
    expect(Array.isArray(antiDpiJson)).toBe(true);
    expect(antiDpiJson.length).toBeGreaterThan(1);
    expect(antiDpiJson[0].remarks).toContain('(Anti-DPI)');
    expect(antiDpiJson[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(true);

    const sniSpoofRes = await fetchSub(`/my-secret-sub/sni-spoof/${t}`);
    expect(sniSpoofRes.status).toBe(200);
    assertStandardSubscriptionHeaders(sniSpoofRes, 'config.json', 'Vasl-Edge-Sub-SNI-Spoof');
    const sniSpoofJson = (await sniSpoofRes.json()) as Record<string, any>[];
    expect(Array.isArray(sniSpoofJson)).toBe(true);
    expect(sniSpoofJson.length).toBeGreaterThan(1);
    expect(sniSpoofJson[0].remarks).toContain('(SNI-Spoof)');
    expect(sniSpoofJson[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
    const defaultSniSpoofProxy = sniSpoofJson[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(defaultSniSpoofProxy.streamSettings.sockopt.dialMode).toBe('Decoy222.auto.chatgpt.com');

    const sbRes = await fetchSub(`/my-secret-sub/singbox/${t}`);
    expect(sbRes.status).toBe(200);
    assertStandardSubscriptionHeaders(sbRes, 'config.json', 'Vasl-Edge-Sub-Singbox');

    const clashRes = await fetchSub(`/my-secret-sub/clash/${t}`);
    expect(clashRes.status).toBe(200);
    assertStandardSubscriptionHeaders(clashRes, 'profile.yaml', 'Vasl-Edge-Sub-Clash');

    const normRes = await fetchSub(`/my-secret-sub/normal/${t}`);
    expect(normRes.status).toBe(200);
    assertStandardSubscriptionHeaders(normRes, 'profile.txt', 'Vasl-Edge-Sub-Normal');

    const unknownRes = await fetchSub(`/my-secret-sub/nonexistent/${t}`);
    expect(unknownRes.status).toBe(404);
  });

  it('isolates Anti-DPI settings on /anti-dpi, dialMode on /sni-spoof, and leaves /xray, /singbox, /clash, and /normal unaffected', async () => {
    const t = settings.subToken;
    settings.fragment.enabled = true;
    settings.antiDpiTls = {
      fingerprint: 'unsafe',
      cipherSuitesEnabled: true,
      cipherSuites: CIPHER_SUITES_PRESETS[1].value,
    };
    settings.finalMask = {
      enabled: true,
      rawJson: FINAL_MASK_PRESETS[0].value,
    };
    settings.dialMode = {
      enabled: true,
      mode: DIAL_MODE_PRESETS[2].value,
    };
    await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));

    const antiDpiRes = await fetchSub(`/my-secret-sub/anti-dpi/${t}`);
    expect(antiDpiRes.status).toBe(200);
    const antiDpiJson = (await antiDpiRes.json()) as Record<string, any>[];
    expect(antiDpiJson[0].remarks).toContain('(Anti-DPI)');
    expect(antiDpiJson[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
    const antiDpiProxy = antiDpiJson[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(antiDpiProxy.streamSettings.tlsSettings.fingerprint).toBe('unsafe');
    expect(antiDpiProxy.streamSettings.tlsSettings.cipherSuites).toBe(CIPHER_SUITES_PRESETS[1].value);
    expect(antiDpiProxy.streamSettings.finalmask).toEqual(JSON.parse(FINAL_MASK_PRESETS[0].value));
    expect(antiDpiProxy.streamSettings.sockopt.dialMode).toBeUndefined();
    expect(antiDpiProxy.streamSettings.sockopt.dialerProxy).toBeUndefined();

    // /sni-spoof has dialMode only, independent of Anti-DPI settings
    const sniSpoofRes = await fetchSub(`/my-secret-sub/sni-spoof/${t}`);
    expect(sniSpoofRes.status).toBe(200);
    const sniSpoofJson = (await sniSpoofRes.json()) as Record<string, any>[];
    expect(sniSpoofJson[0].remarks).toContain('(SNI-Spoof)');
    expect(sniSpoofJson[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
    const sniSpoofProxy = sniSpoofJson[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(sniSpoofProxy.streamSettings.sockopt.dialMode).toBe(DIAL_MODE_PRESETS[2].value);
    expect(sniSpoofProxy.streamSettings.finalmask).toBeUndefined();
    expect(sniSpoofProxy.streamSettings.tlsSettings.fingerprint).toBe(settings.fingerprint);
    expect(sniSpoofProxy.streamSettings.tlsSettings.cipherSuites).toBeUndefined();

    // /xray unaffected
    const xrayRes = await fetchSub(`/my-secret-sub/xray/${t}`);
    expect(xrayRes.status).toBe(200);
    const xrayJson = (await xrayRes.json()) as Record<string, any>[];
    const xrayProxy = xrayJson[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(xrayProxy.streamSettings.tlsSettings.fingerprint).toBe(settings.fingerprint);
    expect(xrayProxy.streamSettings.tlsSettings.cipherSuites).toBeUndefined();
    expect(xrayProxy.streamSettings.finalmask).toBeUndefined();
    expect(xrayProxy.streamSettings.sockopt.dialMode).toBeUndefined();

    // /singbox unaffected
    const sbRes = await fetchSub(`/my-secret-sub/singbox/${t}`);
    expect(sbRes.status).toBe(200);
    const sbText = await sbRes.text();
    expect(sbText).not.toContain('finalmask');
    expect(sbText).not.toContain('cipherSuites');
    expect(sbText).not.toContain('dialMode');
    expect(sbText).not.toContain('"unsafe"');

    // /clash unaffected
    const clashRes = await fetchSub(`/my-secret-sub/clash/${t}`);
    expect(clashRes.status).toBe(200);
    const clashText = await clashRes.text();
    expect(clashText).not.toContain('finalmask');
    expect(clashText).not.toContain('cipherSuites');
    expect(clashText).not.toContain('dialMode');
    expect(clashText).not.toContain('client-fingerprint: unsafe');

    // /normal unaffected
    const normRes = await fetchSub(`/my-secret-sub/normal/${t}`);
    expect(normRes.status).toBe(200);
    const decoded = new TextDecoder().decode(base64ToBytes(await normRes.text()));
    expect(decoded).not.toContain('fp=unsafe');
    expect(decoded).not.toContain('finalmask');
    expect(decoded).not.toContain('dialMode');
  });

  it('serves WARP endpoints for all 5 cores (wg, amnezia, xray, singbox, clash) and returns 400 if WARP unconfigured', async () => {
    const t = settings.subToken;
    const wgRes = await fetchSub(`/my-secret-sub/warp/${t}?core=wg`);
    expect(wgRes.status).toBe(200);
    assertStandardSubscriptionHeaders(wgRes, 'tunnel.conf', 'Vasl-Edge-Sub-WARP-WireGuard');
    const wgText = await wgRes.text();
    expect(wgText).toContain('[Interface]');
    expect(wgText).not.toContain('Jc =');

    const amneziaRes = await fetchSub(`/my-secret-sub/warp/${t}?core=amnezia`);
    expect(amneziaRes.status).toBe(200);
    assertStandardSubscriptionHeaders(amneziaRes, 'tunnel.conf', 'Vasl-Edge-Sub-WARP-AmneziaWG');
    const amneziaText = await amneziaRes.text();
    expect(amneziaText).toContain('Jc = 4');
    expect(amneziaText).toContain('H4 = 4');

    const warpXrayRes = await fetchSub(`/my-secret-sub/warp/${t}?core=xray`);
    expect(warpXrayRes.status).toBe(200);
    assertStandardSubscriptionHeaders(warpXrayRes, 'config.json', 'Vasl-Edge-Sub-WARP-Xray');
    const warpXrayJson = (await warpXrayRes.json()) as Record<string, any>;
    expect(warpXrayJson.outbounds.some((o: any) => o.tag === 'warp-wow')).toBe(true);

    const warpSbRes = await fetchSub(`/my-secret-sub/warp/${t}?core=singbox`);
    expect(warpSbRes.status).toBe(200);
    assertStandardSubscriptionHeaders(warpSbRes, 'config.json', 'Vasl-Edge-Sub-WARP-Singbox');

    const warpClashRes = await fetchSub(`/my-secret-sub/warp/${t}?core=clash`);
    expect(warpClashRes.status).toBe(200);
    assertStandardSubscriptionHeaders(warpClashRes, 'profile.yaml', 'Vasl-Edge-Sub-WARP-Clash');
    const warpClashDoc = yaml.load(await warpClashRes.text()) as Record<string, any>;
    expect(warpClashDoc.proxies[0].type).toBe('wireguard');

    // Missing WARP primary account returns 400
    settings.warp.primaryAccount = null;
    await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));
    const missingWarpRes = await fetchSub(`/my-secret-sub/warp/${t}?core=wg`);
    expect(missingWarpRes.status).toBe(400);
  });

  it('serves PattNG endpoints (/pattng/xray, /pattng/anti-dpi, /pattng/sni-spoof, /pattng/warp), 400 without WARP, and 404 for unknown pattng/* or /fragment', async () => {
    const t = settings.subToken;
    const assertPattngShape = (cfg: Record<string, any>) => {
      expect(cfg.inbounds).toHaveLength(1);
      expect(cfg.inbounds[0].tag).toBe('socks');
      expect(cfg.inbounds.some((i: any) => i.protocol === 'tun')).toBe(false);
      expect(cfg.policy?.levels?.['12']).toBeDefined();
      expect(cfg.dns.tag).toBe('dns-module');
      expect(cfg.dns.disableFallbackIfMatch).toBe(true);
      expect(cfg.fakedns).toBeUndefined();
      expect(cfg.outbounds.some((o: any) => o.tag === 'dns-out')).toBe(true);
      expect(cfg.outbounds.some((o: any) => o.tag === 'fragment' || o.tag === 'noise')).toBe(false);
      for (const out of cfg.outbounds) {
        if (out.protocol === 'vless' || out.protocol === 'trojan') {
          expect(out.settings.vnext).toBeUndefined();
          expect(out.settings.servers).toBeUndefined();
          expect(out.settings.address).toBeDefined();
          expect(out.settings.port).toBeDefined();
          if (out.streamSettings?.tlsSettings) {
            expect('allowInsecure' in out.streamSettings.tlsSettings).toBe(false);
          }
        }
      }
    };

    const pattngXrayRes = await fetchSub(`/my-secret-sub/pattng/xray/${t}`);
    expect(pattngXrayRes.status).toBe(200);
    assertStandardSubscriptionHeaders(pattngXrayRes, 'config.json', 'Vasl-Edge-Sub-Pattng-Xray');
    const pattngXrayJson = (await pattngXrayRes.json()) as Record<string, any>[];
    expect(Array.isArray(pattngXrayJson)).toBe(true);
    expect(pattngXrayJson.length).toBeGreaterThan(1);
    expect(pattngXrayJson[0].remarks).toContain('(PattNG)');
    assertPattngShape(pattngXrayJson[0]);

    const pattngAntiDpiRes = await fetchSub(`/my-secret-sub/pattng/anti-dpi/${t}`);
    expect(pattngAntiDpiRes.status).toBe(200);
    assertStandardSubscriptionHeaders(
      pattngAntiDpiRes,
      'config.json',
      'Vasl-Edge-Sub-Pattng-Anti-DPI',
    );
    const pattngAntiDpiJson = (await pattngAntiDpiRes.json()) as Record<string, any>[];
    expect(Array.isArray(pattngAntiDpiJson)).toBe(true);
    expect(pattngAntiDpiJson[0].remarks).toContain('(PattNG Anti-DPI)');
    assertPattngShape(pattngAntiDpiJson[0]);

    const pattngSniSpoofRes = await fetchSub(`/my-secret-sub/pattng/sni-spoof/${t}`);
    expect(pattngSniSpoofRes.status).toBe(200);
    assertStandardSubscriptionHeaders(
      pattngSniSpoofRes,
      'config.json',
      'Vasl-Edge-Sub-Pattng-SNI-Spoof',
    );
    const pattngSniSpoofJson = (await pattngSniSpoofRes.json()) as Record<string, any>[];
    expect(Array.isArray(pattngSniSpoofJson)).toBe(true);
    expect(pattngSniSpoofJson[0].remarks).toContain('(PattNG SNI-Spoof)');
    assertPattngShape(pattngSniSpoofJson[0]);

    const pattngWarpRes = await fetchSub(`/my-secret-sub/pattng/warp/${t}`);
    expect(pattngWarpRes.status).toBe(200);
    assertStandardSubscriptionHeaders(pattngWarpRes, 'config.json', 'Vasl-Edge-Sub-Pattng-WARP');
    const pattngWarpJson = (await pattngWarpRes.json()) as Record<string, any>;
    expect(pattngWarpJson.remarks).toContain('(PattNG)');
    assertPattngShape(pattngWarpJson);

    const unknownPattngRes = await fetchSub(`/my-secret-sub/pattng/unknown/${t}`);
    expect(unknownPattngRes.status).toBe(404);

    const fragmentRes = await fetchSub(`/my-secret-sub/fragment/${t}`);
    expect(fragmentRes.status).toBe(404);

    // Missing WARP primary account returns 400 on /pattng/warp
    settings.warp.primaryAccount = null;
    await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));
    const missingPattngWarpRes = await fetchSub(`/my-secret-sub/pattng/warp/${t}`);
    expect(missingPattngWarpRes.status).toBe(400);
  });

  it('serves PattNG Psiphon endpoints with token + #fragment and exposes exact formatted URLs in buildSubscriptionUrls', async () => {
    const t = settings.subToken;
    // Default "Vasl Panel" title produces "Vasl" prefix (matching #Vasl-Pattng-Xray)
    const defaultTitleSettings = { ...settings, profileTitle: 'Vasl Panel' };
    const defaultUrls = buildSubscriptionUrls('https://sub.vasl.test', defaultTitleSettings);
    expect(defaultUrls.pattngXray).toBe(
      `https://sub.vasl.test/my-secret-sub/pattng/xray/${t}#Vasl-Pattng-Xray`,
    );
    expect(defaultUrls.auto).toBe(`https://sub.vasl.test/my-secret-sub/${t}#Vasl-Auto`);
    expect(defaultUrls.warpXray).toBe(
      `https://sub.vasl.test/my-secret-sub/warp/${t}?core=xray#Vasl-WARP-Xray`,
    );
    expect(defaultUrls.doh).toBe('https://sub.vasl.test/dns-query');

    const urls = buildSubscriptionUrls('https://sub.vasl.test', settings);
    expect(urls.pattngPsiphonXray).toBe(
      `https://sub.vasl.test/my-secret-sub/pattng/psiphon-xray/${t}#Vasl-Edge-Sub-Pattng-Psiphon-Xray`,
    );
    expect(urls.pattngPsiphonAntiDpi).toBe(
      `https://sub.vasl.test/my-secret-sub/pattng/psiphon-anti-dpi/${t}#Vasl-Edge-Sub-Pattng-Psiphon-Anti-DPI`,
    );
    expect(urls.pattngPsiphonSniSpoof).toBe(
      `https://sub.vasl.test/my-secret-sub/pattng/psiphon-sni-spoof/${t}#Vasl-Edge-Sub-Pattng-Psiphon-SNI-Spoof`,
    );

    settings.antiDpiTls = {
      fingerprint: 'unsafe',
      cipherSuitesEnabled: true,
      cipherSuites: CIPHER_SUITES_PRESETS[0].value,
    };
    settings.finalMask = {
      enabled: true,
      rawJson: FINAL_MASK_PRESETS[0].value,
    };
    settings.dialMode = {
      enabled: true,
      mode: DIAL_MODE_PRESETS[3].value,
    };
    settings.psiphon = {
      ...settings.psiphon,
      chainDirection: 'worker-to-psiphon',
      region: 'DE',
    };
    await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));

    const xrayRes = await fetchSub(`/my-secret-sub/pattng/psiphon-xray/${t}`);
    expect(xrayRes.status).toBe(200);
    assertStandardSubscriptionHeaders(
      xrayRes,
      'config.json',
      'Vasl-Edge-Sub-Pattng-Psiphon-Xray',
    );
    const xrayJson = (await xrayRes.json()) as Record<string, any>[];
    expect(Array.isArray(xrayJson)).toBe(true);
    expect(xrayJson.length).toBeGreaterThan(1);
    expect(xrayJson[0].remarks).toContain(' (PattNG Psiphon)');
    expect(xrayJson[0].aetherCommand).toContain('--psiphon-only');
    expect(xrayJson[0].aetherCommand).toContain('--psiphon-region DE');
    expect(xrayJson[0].aetherCommand).toContain('--upstream socks5://127.0.0.1:10822');
    expect(xrayJson[0].inbounds.some((i: any) => i.tag === 'secondary-socks')).toBe(true);
    expect(xrayJson[0].outbounds.find((o: any) => o.tag === 'psiphon')).toEqual({
      tag: 'psiphon',
      protocol: 'socks',
      settings: { address: '127.0.0.1', port: 10819 },
    });

    const antiDpiRes = await fetchSub(`/my-secret-sub/pattng/psiphon-anti-dpi/${t}`);
    expect(antiDpiRes.status).toBe(200);
    assertStandardSubscriptionHeaders(
      antiDpiRes,
      'config.json',
      'Vasl-Edge-Sub-Pattng-Psiphon-Anti-DPI',
    );
    const antiDpiJson = (await antiDpiRes.json()) as Record<string, any>[];
    expect(Array.isArray(antiDpiJson)).toBe(true);
    expect(antiDpiJson[0].remarks).toContain(' (PattNG Psiphon Anti-DPI)');
    expect(antiDpiJson[0].aetherCommand).toContain('--psiphon-only');
    const antiDpiProxy = antiDpiJson[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(antiDpiProxy.streamSettings.finalmask).toEqual(JSON.parse(FINAL_MASK_PRESETS[0].value));
    expect(antiDpiProxy.streamSettings.tlsSettings.fingerprint).toBe('unsafe');
    expect(antiDpiProxy.streamSettings.tlsSettings.cipherSuites).toBe(
      CIPHER_SUITES_PRESETS[0].value,
    );

    const sniSpoofRes = await fetchSub(`/my-secret-sub/pattng/psiphon-sni-spoof/${t}`);
    expect(sniSpoofRes.status).toBe(200);
    assertStandardSubscriptionHeaders(
      sniSpoofRes,
      'config.json',
      'Vasl-Edge-Sub-Pattng-Psiphon-SNI-Spoof',
    );
    const sniSpoofJson = (await sniSpoofRes.json()) as Record<string, any>[];
    expect(Array.isArray(sniSpoofJson)).toBe(true);
    expect(sniSpoofJson[0].remarks).toContain(' (PattNG Psiphon SNI-Spoof)');
    expect(sniSpoofJson[0].aetherCommand).toContain('--psiphon-only');
    const spoofProxy = sniSpoofJson[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(spoofProxy.streamSettings.sockopt.dialMode).toBe(DIAL_MODE_PRESETS[3].value);
    expect(spoofProxy.streamSettings.finalmask).toBeUndefined();
    expect(spoofProxy.streamSettings.tlsSettings.cipherSuites).toBeUndefined();

    // Verify psiphon-to-worker mode over HTTP subscription route
    settings.psiphon.chainDirection = 'psiphon-to-worker';
    await kv.put(KV_KEYS.SETTINGS, JSON.stringify(settings));
    const p2wRes = await fetchSub(`/my-secret-sub/pattng/psiphon-xray/${t}`);
    expect(p2wRes.status).toBe(200);
    const p2wJson = (await p2wRes.json()) as Record<string, any>[];
    expect(p2wJson[0].aetherCommand).not.toContain('--upstream');
    expect(p2wJson[0].inbounds.some((i: any) => i.tag === 'secondary-socks')).toBe(false);
    const p2wProxy = p2wJson[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(p2wProxy.streamSettings.sockopt.dialerProxy).toBe('psiphon');
  });
});
