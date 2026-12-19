import { describe, expect, it } from 'vitest';
import { generateXrayConfigs, generateXrayWarpConfigs } from '../../src/cores/xray';
import {
  CIPHER_SUITES_PRESETS,
  DIAL_MODE_PRESETS,
  FINAL_MASK_PRESETS,
} from '../../src/shared/constants';
import { createDefaultSettings } from '../../src/shared/defaults';
import { createMockWarpAccount } from '../fixtures/mock-kv';

describe('Xray JSON core generators', () => {
  it('generates BPB-style Xray config array (all CleanIPs/Domains + Best Ping), antiDpi, noise, mux, and filters Non-TLS in Anti-DPI', () => {
    const settings = createDefaultSettings({
      UUID: '11223344-5566-4778-99aa-bbccddeeff00',
      TROJAN_PASSWORD: 'TrojanSecretPassword',
    });
    settings.cleanIPs = ['104.16.132.229'];
    settings.cleanDomains = ['cdn.example.net'];
    settings.tlsPorts = [443, 8443];
    settings.enableNonTls = true;
    settings.nonTlsPorts = [80];
    settings.fragment.enabled = false;
    settings.noise.enabled = true;
    settings.mux.enabled = true;
    settings.mux.concurrency = 12;

    // 2 protocols x 2 targets x 3 ports = 12 single configs + 1 Best Ping = 13
    const normalConfigs = generateXrayConfigs(settings, 'edge.example.com') as Record<string, any>[];
    expect(Array.isArray(normalConfigs)).toBe(true);
    expect(normalConfigs).toHaveLength(13);

    const firstNormal = normalConfigs[0];
    expect(firstNormal.outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
    expect(firstNormal.routing.balancers).toBeUndefined();
    expect(firstNormal.observatory).toBeUndefined();
    const noiseOut = firstNormal.outbounds.find((o: any) => o.tag === 'noise');
    expect(noiseOut).toBeDefined();
    expect(noiseOut.settings.noises[0]).toMatchObject({
      type: settings.noise.type,
      packet: settings.noise.packet,
    });

    const vlessOut = firstNormal.outbounds.find((o: any) => o.protocol === 'vless');
    expect(vlessOut.tag).toBe('proxy');
    expect(vlessOut.streamSettings.sockopt.dialerProxy).toBe('noise');
    expect(vlessOut.mux).toMatchObject({ enabled: true, concurrency: 12 });

    const bestPingNormal = normalConfigs[normalConfigs.length - 1];
    expect(bestPingNormal.remarks).toContain('Best Ping');
    expect(bestPingNormal.routing.balancers[0]).toMatchObject({
      tag: 'best-ping',
      strategy: { type: 'leastPing' },
    });
    expect(bestPingNormal.observatory.subjectSelector).toEqual(['proxy-']);

    // antiDpi: true with fragment.enabled = false omits fragment outbound & dialerProxy: 'fragment'
    const antiDpiNoFrag = generateXrayConfigs(settings, 'edge.example.com', {
      antiDpi: true,
    }) as Record<string, any>[];
    expect(Array.isArray(antiDpiNoFrag)).toBe(true);
    const firstNoFrag = antiDpiNoFrag[0];
    expect(firstNoFrag.remarks).toContain('(Anti-DPI)');
    expect(firstNoFrag.outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
    const noFragVless = firstNoFrag.outbounds.find((o: any) => o.protocol === 'vless');
    expect(noFragVless.streamSettings.sockopt.dialerProxy).not.toBe('fragment');
    expect(noFragVless.streamSettings.sockopt.dialerProxy).toBe('noise');

    // Enabling fragment.enabled with antiDpi: true emits fragment outbound and excludes Non-TLS ports
    // 2 protocols x 2 targets x 2 TLS ports = 8 single configs + 1 Best Ping = 9
    settings.fragment.enabled = true;
    const fragConfigs = generateXrayConfigs(settings, 'edge.example.com', {
      antiDpi: true,
    }) as Record<string, any>[];
    expect(Array.isArray(fragConfigs)).toBe(true);
    expect(fragConfigs).toHaveLength(9);

    const firstFrag = fragConfigs[0];
    expect(firstFrag.remarks).toContain('(Anti-DPI)');
    expect(firstFrag.remarks).toContain('104.16.132.229:443');
    const fragOut = firstFrag.outbounds.find((o: any) => o.tag === 'fragment');
    expect(fragOut).toBeDefined();
    expect(fragOut.settings.fragment).toEqual({
      packets: settings.fragment.packets,
      length: settings.fragment.length,
      interval: settings.fragment.interval,
    });
    const fragVless = firstFrag.outbounds.find((o: any) => o.protocol === 'vless');
    expect(fragVless.streamSettings.sockopt.dialerProxy).toBe('fragment');
    expect(fragConfigs.some((c) => c.remarks.includes('cdn.example.net:8443'))).toBe(true);
    expect(fragConfigs.some((c) => c.remarks.includes(':80'))).toBe(false);
    expect(fragConfigs[fragConfigs.length - 1].remarks).toContain('Best Ping (Anti-DPI)');
  });

  it('omits fragment outbound and dialerProxy when antiDpi: true and fragment.enabled = false (with noise disabled)', () => {
    const settings = createDefaultSettings();
    settings.cleanIPs = ['104.16.132.229'];
    settings.tlsPorts = [443];
    settings.fragment.enabled = false;
    settings.noise.enabled = false;
    settings.finalMask.enabled = false;

    const configs = generateXrayConfigs(settings, 'edge.example.com', {
      antiDpi: true,
    }) as Record<string, any>[];
    expect(configs.length).toBeGreaterThan(1);

    for (const cfg of configs) {
      expect(cfg.remarks).toContain('(Anti-DPI)');
      expect(cfg.outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
      const proxyOutbounds = cfg.outbounds.filter(
        (o: any) => o.protocol === 'vless' || o.protocol === 'trojan',
      );
      for (const out of proxyOutbounds) {
        expect(out.streamSettings.sockopt?.dialerProxy).toBeUndefined();
      }
    }
  });

  it('injects unsafe fingerprint and CIPHER_SUITES_PRESETS on antiDpi (single-node and Best Ping), and omits them when antiDpi is false or fingerprint !== unsafe', () => {
    for (const preset of CIPHER_SUITES_PRESETS) {
      const settings = createDefaultSettings();
      settings.cleanIPs = ['104.16.132.229'];
      settings.tlsPorts = [443];
      settings.enableNonTls = true;
      settings.nonTlsPorts = [80];
      settings.fragment.enabled = false;
      settings.antiDpiTls = {
        fingerprint: 'unsafe',
        cipherSuitesEnabled: true,
        cipherSuites: preset.value,
      };

      const antiDpiConfigs = generateXrayConfigs(settings, 'edge.example.com', {
        antiDpi: true,
      }) as Record<string, any>[];
      expect(antiDpiConfigs.some((c) => c.remarks.includes(':80'))).toBe(false);

      const singleProxy = antiDpiConfigs[0].outbounds.find((o: any) => o.tag === 'proxy');
      expect(singleProxy.streamSettings.tlsSettings.fingerprint).toBe('unsafe');
      expect(singleProxy.streamSettings.tlsSettings.cipherSuites).toBe(preset.value);

      const bestPing = antiDpiConfigs[antiDpiConfigs.length - 1];
      const bestPingProxies = bestPing.outbounds.filter((o: any) => o.tag.startsWith('proxy-'));
      expect(bestPingProxies.length).toBeGreaterThan(0);
      for (const out of bestPingProxies) {
        expect(out.streamSettings.tlsSettings.fingerprint).toBe('unsafe');
        expect(out.streamSettings.tlsSettings.cipherSuites).toBe(preset.value);
      }

      // Omitted when antiDpi: false
      const standardConfigs = generateXrayConfigs(settings, 'edge.example.com', {
        antiDpi: false,
      }) as Record<string, any>[];
      const stdProxy = standardConfigs[0].outbounds.find((o: any) => o.tag === 'proxy');
      expect(stdProxy.streamSettings.tlsSettings.fingerprint).toBe(settings.fingerprint);
      expect(stdProxy.streamSettings.tlsSettings.cipherSuites).toBeUndefined();

      // Omitted when fingerprint !== 'unsafe'
      settings.antiDpiTls.fingerprint = 'firefox';
      const nonUnsafeConfigs = generateXrayConfigs(settings, 'edge.example.com', {
        antiDpi: true,
      }) as Record<string, any>[];
      const nonUnsafeProxy = nonUnsafeConfigs[0].outbounds.find((o: any) => o.tag === 'proxy');
      expect(nonUnsafeProxy.streamSettings.tlsSettings.fingerprint).toBe('firefox');
      expect(nonUnsafeProxy.streamSettings.tlsSettings.cipherSuites).toBeUndefined();
    }
  });

  it('injects all 4 FINAL_MASK_PRESETS and custom JSON into lowercase streamSettings.finalmask and suppresses legacy fragment', () => {
    const customFinalMask = {
      tcp: [{ type: 'fragment', settings: { packets: 'tlshello', lengths: ['12', '80'] } }],
    };
    const cases = [
      ...FINAL_MASK_PRESETS.map((p) => ({
        name: p.id,
        rawJson: p.value,
        expected: JSON.parse(p.value),
      })),
      {
        name: 'custom-json',
        rawJson: JSON.stringify(customFinalMask),
        expected: customFinalMask,
      },
    ];

    for (const tc of cases) {
      const settings = createDefaultSettings();
      settings.cleanIPs = ['104.16.132.229'];
      settings.tlsPorts = [443];
      settings.fragment.enabled = true;
      settings.noise.enabled = false;
      settings.finalMask = {
        enabled: true,
        rawJson: tc.rawJson,
      };

      const configs = generateXrayConfigs(settings, 'edge.example.com', {
        antiDpi: true,
      }) as Record<string, any>[];

      const singleCfg = configs[0];
      expect(singleCfg.outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
      const singleProxy = singleCfg.outbounds.find((o: any) => o.tag === 'proxy');
      expect(singleProxy.streamSettings.finalmask).toEqual(tc.expected);
      expect(singleProxy.streamSettings.finalMask).toBeUndefined();
      expect(singleProxy.streamSettings.sockopt?.dialerProxy).toBeUndefined();

      const bestPing = configs[configs.length - 1];
      expect(bestPing.outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
      const bestPingProxies = bestPing.outbounds.filter((o: any) => o.tag.startsWith('proxy-'));
      expect(bestPingProxies.length).toBeGreaterThan(0);
      for (const out of bestPingProxies) {
        expect(out.streamSettings.finalmask).toEqual(tc.expected);
        expect(out.streamSettings.sockopt?.dialerProxy).toBeUndefined();
      }

      // Standard /xray (antiDpi: false) does not get finalmask
      const standardConfigs = generateXrayConfigs(settings, 'edge.example.com', {
        antiDpi: false,
      }) as Record<string, any>[];
      const stdProxy = standardConfigs[0].outbounds.find((o: any) => o.tag === 'proxy');
      expect(stdProxy.streamSettings.finalmask).toBeUndefined();
    }
  });

  it('applies all 4 DIAL_MODE_PRESETS strictly on SNI-Spoof (sniSpoof: true), keeping /anti-dpi and /xray isolated', () => {
    for (const preset of DIAL_MODE_PRESETS) {
      const settings = createDefaultSettings();
      settings.cleanIPs = ['104.16.132.229'];
      settings.tlsPorts = [443];
      settings.enableNonTls = true;
      settings.nonTlsPorts = [80];
      settings.fragment.enabled = true;
      settings.noise.enabled = false;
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
        mode: preset.value,
      };

      const sniSpoofConfigs = generateXrayConfigs(settings, 'edge.example.com', {
        sniSpoof: true,
      }) as Record<string, any>[];

      expect(sniSpoofConfigs.length).toBeGreaterThan(1);
      expect(sniSpoofConfigs[0].remarks).toContain('(SNI-Spoof)');
      expect(sniSpoofConfigs[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
      // TLS-only endpoints filtered when sniSpoof is active
      expect(sniSpoofConfigs.some((c) => c.remarks.includes(':80'))).toBe(false);

      const singleProxy = sniSpoofConfigs[0].outbounds.find((o: any) => o.tag === 'proxy');
      expect(singleProxy.streamSettings.sockopt.dialMode).toBe(preset.value);
      expect(singleProxy.streamSettings.sockopt.tcpKeepAliveIdle).toBeDefined();
      expect(singleProxy.streamSettings.sockopt.tcpNoDelay).toBe(true);
      expect(singleProxy.streamSettings.sockopt.domainStrategy).toBeDefined();
      expect(singleProxy.streamSettings.sockopt.dialerProxy).toBeUndefined();
      // Independent of Anti-DPI settings
      expect(singleProxy.streamSettings.finalmask).toBeUndefined();
      expect(singleProxy.streamSettings.tlsSettings.fingerprint).toBe(settings.fingerprint);
      expect(singleProxy.streamSettings.tlsSettings.cipherSuites).toBeUndefined();

      const bestPing = sniSpoofConfigs[sniSpoofConfigs.length - 1];
      expect(bestPing.remarks).toContain('Best Ping (SNI-Spoof)');
      for (const out of bestPing.outbounds.filter((o: any) => o.tag.startsWith('proxy-'))) {
        expect(out.streamSettings.sockopt.dialMode).toBe(preset.value);
        expect(out.streamSettings.finalmask).toBeUndefined();
        expect(out.streamSettings.tlsSettings.cipherSuites).toBeUndefined();
      }

      // Omitted on /anti-dpi (antiDpi: true)
      const antiDpiConfigs = generateXrayConfigs(settings, 'edge.example.com', {
        antiDpi: true,
      }) as Record<string, any>[];
      const antiDpiProxy = antiDpiConfigs[0].outbounds.find((o: any) => o.tag === 'proxy');
      expect(antiDpiProxy.streamSettings.sockopt.dialMode).toBeUndefined();

      // Omitted on /xray (antiDpi: false)
      const standardConfigs = generateXrayConfigs(settings, 'edge.example.com', {
        antiDpi: false,
      }) as Record<string, any>[];
      const stdProxy = standardConfigs[0].outbounds.find((o: any) => o.tag === 'proxy');
      expect(stdProxy.streamSettings.sockopt.dialMode).toBeUndefined();
    }

    // Uses default Decoy222.auto.chatgpt.com when enabled by default, and omits when disabled
    const defaultSettings = createDefaultSettings();
    defaultSettings.cleanIPs = ['104.16.132.229'];
    defaultSettings.tlsPorts = [443];
    const defaultSpoof = generateXrayConfigs(defaultSettings, 'edge.example.com', {
      sniSpoof: true,
    }) as Record<string, any>[];
    expect(defaultSpoof[0].outbounds.find((o: any) => o.tag === 'proxy').streamSettings.sockopt.dialMode).toBe(
      'Decoy222.auto.chatgpt.com',
    );

    defaultSettings.dialMode.enabled = false;
    const disabledSpoof = generateXrayConfigs(defaultSettings, 'edge.example.com', {
      sniSpoof: true,
    }) as Record<string, any>[];
    expect(
      disabledSpoof[0].outbounds.find((o: any) => o.tag === 'proxy').streamSettings.sockopt.dialMode,
    ).toBeUndefined();
  });

  it('wires client-side Chain Proxy outbound and routes default traffic through chain', () => {
    const settings = createDefaultSettings({
      UUID: '11223344-5566-4778-99aa-bbccddeeff00',
    });
    settings.chainProxyUri =
      'vless://aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee@exit.example.net:443?security=reality&sni=www.microsoft.com&fp=chrome&pbk=PUBKEY123&sid=abcd&flow=xtls-rprx-vision#ExitNode';

    const configs = generateXrayConfigs(settings, 'edge.example.com') as Record<string, any>[];
    expect(Array.isArray(configs)).toBe(true);
    const cfg = configs[0];
    const chainOut = cfg.outbounds[0];
    expect(chainOut.tag).toBe('chain');
    expect(chainOut.protocol).toBe('vless');
    expect(chainOut.streamSettings.sockopt.dialerProxy).toBe('proxy');
    expect(chainOut.streamSettings.realitySettings).toMatchObject({
      serverName: 'www.microsoft.com',
      publicKey: 'PUBKEY123',
      shortId: 'abcd',
    });

    const finalRule = cfg.routing.rules[cfg.routing.rules.length - 1];
    expect(finalRule.outboundTag).toBe('chain');
  });

  it('generates standard geosite routing rules (without non-standard malware/phishing), QUIC, custom rules, and FakeDNS', () => {
    const settings = createDefaultSettings();
    settings.routing = {
      bypassLan: true,
      bypassIran: true,
      bypassChina: true,
      bypassRussia: true,
      blockAds: true,
      blockMalware: true,
      blockPhishing: true,
      blockPorn: true,
      blockQuic: true,
      customBypassDomains: ['bank.local'],
      customBypassIPs: ['10.20.0.0/16'],
      customBlockDomains: ['tracker.bad'],
      customBlockIPs: ['203.0.113.5'],
      customProxyDomains: ['openai.com'],
      customProxyIPs: ['1.1.1.1/32'],
    };
    settings.dns.fakeDns = true;

    const configs = generateXrayConfigs(settings, 'edge.example.com') as Record<string, any>[];
    const cfg = configs[0];
    expect(cfg.fakedns).toEqual([{ ipPool: '198.18.0.0/15', poolSize: 65535 }]);
    expect(cfg.dns.servers[0]).toBe('fakedns');
    expect(cfg.inbounds[0].sniffing.destOverride).toContain('fakedns');

    const rules: any[] = cfg.routing.rules;
    expect(rules.some((r) => r.network === 'udp' && r.port === '443' && r.outboundTag === 'block')).toBe(
      true,
    );
    expect(
      rules.some(
        (r) =>
          Array.isArray(r.domain) &&
          r.domain.includes('geosite:category-ads-all') &&
          r.domain.includes('geosite:category-porn') &&
          !r.domain.includes('geosite:malware') &&
          !r.domain.includes('geosite:phishing') &&
          r.outboundTag === 'block',
      ),
    ).toBe(true);
    expect(
      rules.some(
        (r) =>
          Array.isArray(r.domain) &&
          r.domain.includes('domain:ir') &&
          !r.domain.includes('geosite:ir') &&
          r.domain.includes('geosite:cn') &&
          r.domain.includes('geosite:ru') &&
          r.outboundTag === 'direct',
      ),
    ).toBe(true);
    expect(
      rules.some(
        (r) =>
          Array.isArray(r.ip) &&
          r.ip.includes('geoip:private') &&
          r.ip.includes('geoip:ir') &&
          r.ip.includes('geoip:cn') &&
          r.ip.includes('geoip:ru') &&
          r.outboundTag === 'direct',
      ),
    ).toBe(true);
    expect(rules.some((r) => r.domain?.includes('tracker.bad') && r.outboundTag === 'block')).toBe(
      true,
    );
    expect(rules.some((r) => r.domain?.includes('bank.local') && r.outboundTag === 'direct')).toBe(
      true,
    );
    expect(rules.some((r) => r.domain?.includes('openai.com'))).toBe(true);
  });

  it('generates Xray WARP configs (primary + WoW) and throws if primaryAccount missing', () => {
    const settings = createDefaultSettings();
    expect(() => generateXrayWarpConfigs(settings)).toThrow(/primary account/i);

    settings.warp.primaryAccount = createMockWarpAccount();
    settings.warp.endpoints = ['162.159.192.1:2408', '[2606:4700:d0::a29f:c001]:2408'];
    settings.warp.wowEnabled = true;
    settings.warp.secondaryAccount = createMockWarpAccount({
      id: 'warp-secondary-id',
      privateKey: 'c2Vjb25kYXJ5LXByaXZhdGUta2V5LTMwLWJ5dGVzPT0=',
      ipv4: '172.16.0.3',
      reserved: [99, 88, 77],
    });

    const cfg = generateXrayWarpConfigs(settings) as Record<string, any>;
    expect(cfg.remarks).toContain('WoW');

    const wowOut = cfg.outbounds.find((o: any) => o.tag === 'warp-wow');
    expect(wowOut).toBeDefined();
    expect(wowOut.protocol).toBe('wireguard');
    expect(wowOut.settings.reserved).toEqual([99, 88, 77]);
    expect(wowOut.streamSettings.sockopt.dialerProxy).toBe('warp-primary-1');

    const ipv6Primary = cfg.outbounds.find((o: any) => o.tag === 'warp-primary-2');
    expect(ipv6Primary.settings.peers[0].endpoint).toBe('[2606:4700:d0::a29f:c001]:2408');

    const finalRule = cfg.routing.rules[cfg.routing.rules.length - 1];
    expect(finalRule.outboundTag).toBe('warp-wow');
  });

  it('applies Anti-Sanction in direct-dns mode (DNS server with skipFallback + direct rule) across Xray, Anti-DPI, and Xray WARP', () => {
    const settings = createDefaultSettings();
    settings.cleanIPs = ['104.16.132.229'];
    settings.tlsPorts = [443];
    settings.antiSanction = {
      enabled: true,
      mode: 'direct-dns',
      dns: 'https://free.shecan.ir/dns-query',
      useBuiltInDomains: true,
      customDomains: ['Custom.Sanctioned.IO', 'docker.io'],
    };

    const configs = generateXrayConfigs(settings, 'edge.example.com', {
      antiDpi: true,
    }) as Record<string, any>[];
    const cfg = configs[0];

    const servers: any[] = cfg.dns.servers;
    const antiSanctionDnsIdx = servers.findIndex(
      (s) => typeof s === 'object' && s.address === 'https://free.shecan.ir/dns-query',
    );
    const localDnsIdx = servers.findIndex(
      (s) =>
        s === settings.dns.localDns ||
        (typeof s === 'object' && s.address === settings.dns.localDns),
    );
    expect(antiSanctionDnsIdx).toBeGreaterThan(-1);
    expect(localDnsIdx).toBeGreaterThan(antiSanctionDnsIdx);
    expect(servers[antiSanctionDnsIdx]).toMatchObject({
      address: 'https://free.shecan.ir/dns-query',
      skipFallback: true,
    });
    expect(servers[antiSanctionDnsIdx].domains).toContain('domain:docker.io');
    expect(servers[antiSanctionDnsIdx].domains).toContain('domain:custom.sanctioned.io');

    const rules: any[] = cfg.routing.rules;
    const sanctionRuleIdx = rules.findIndex(
      (r) =>
        Array.isArray(r.domain) &&
        r.domain.includes('domain:docker.io') &&
        r.domain.includes('domain:custom.sanctioned.io') &&
        r.outboundTag === 'direct',
    );
    const iranBypassIdx = rules.findIndex(
      (r) => Array.isArray(r.domain) && r.domain.includes('domain:ir') && r.outboundTag === 'direct',
    );
    expect(sanctionRuleIdx).toBeGreaterThan(-1);
    expect(sanctionRuleIdx).toBeLessThan(iranBypassIdx);

    // Verify Xray WARP also receives Anti-Sanction DNS + direct routing rule
    settings.warp.primaryAccount = createMockWarpAccount();
    const warpCfg = generateXrayWarpConfigs(settings) as Record<string, any>;
    expect(
      warpCfg.dns.servers.some(
        (s: any) =>
          typeof s === 'object' &&
          s.address === 'https://free.shecan.ir/dns-query' &&
          s.skipFallback === true &&
          s.domains.includes('domain:docker.io'),
      ),
    ).toBe(true);
    expect(
      warpCfg.routing.rules.some(
        (r: any) =>
          Array.isArray(r.domain) &&
          r.domain.includes('domain:docker.io') &&
          r.outboundTag === 'direct',
      ),
    ).toBe(true);
  });

  it('applies Anti-Sanction in proxy mode (routes sanctioned domains to proxy / balancer without Anti-Sanction DNS)', () => {
    const settings = createDefaultSettings();
    settings.cleanIPs = ['104.16.132.229'];
    settings.tlsPorts = [443];
    settings.antiSanction = {
      enabled: true,
      mode: 'proxy',
      dns: '178.22.122.100',
      useBuiltInDomains: false,
      customDomains: ['docker.io', 'gitlab.com'],
    };

    const configs = generateXrayConfigs(settings, 'edge.example.com') as Record<string, any>[];
    const singleCfg = configs[0];
    const bestPingCfg = configs[configs.length - 1];

    // No Anti-Sanction DNS entry in proxy mode
    expect(
      singleCfg.dns.servers.some(
        (s: any) => typeof s === 'object' && s.address === '178.22.122.100',
      ),
    ).toBe(false);

    // Single node routes sanctioned domains to outboundTag: 'proxy'
    expect(
      singleCfg.routing.rules.some(
        (r: any) =>
          Array.isArray(r.domain) &&
          r.domain.includes('domain:docker.io') &&
          r.domain.includes('domain:gitlab.com') &&
          r.outboundTag === 'proxy',
      ),
    ).toBe(true);

    // Best Ping config routes sanctioned domains to balancerTag: 'best-ping'
    expect(
      bestPingCfg.routing.rules.some(
        (r: any) =>
          Array.isArray(r.domain) &&
          r.domain.includes('domain:docker.io') &&
          r.balancerTag === 'best-ping',
      ),
    ).toBe(true);

    // Xray WARP routes sanctioned domains to active WARP balancer/outbound
    settings.warp.primaryAccount = createMockWarpAccount();
    settings.warp.endpoints = ['162.159.192.1:2408', '188.114.96.3:2408'];
    const warpCfg = generateXrayWarpConfigs(settings) as Record<string, any>;
    expect(
      warpCfg.routing.rules.some(
        (r: any) =>
          Array.isArray(r.domain) &&
          r.domain.includes('domain:docker.io') &&
          r.balancerTag === 'warp-best',
      ),
    ).toBe(true);
  });

  it('generates PattNG Xray routing profile for xray, antiDpi, sniSpoof, and warp while keeping standard unchanged', () => {
    const settings = createDefaultSettings();
    settings.cleanIPs = ['104.16.132.229'];
    settings.tlsPorts = [443];
    settings.dns.fakeDns = true;
    settings.routing.bypassLan = true;
    settings.routing.bypassIran = true;
    settings.routing.bypassChina = true;
    settings.routing.bypassRussia = true;
    settings.routing.customBypassDomains = ['local.corp'];
    settings.antiSanction = {
      enabled: true,
      mode: 'direct-dns',
      dns: 'https://free.shecan.ir/dns-query',
      useBuiltInDomains: true,
      customDomains: ['docker.io'],
    };
    settings.fragment.enabled = true;
    settings.allowInsecure = true;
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

    const assertPattngBase = (cfg: Record<string, any>, expectedTarget: Record<string, string>) => {
      // Single socks inbound, no tun or http-in
      expect(cfg.inbounds).toHaveLength(1);
      expect(cfg.inbounds[0]).toMatchObject({
        tag: 'socks',
        port: 10808,
        listen: '127.0.0.1',
        protocol: 'socks',
        settings: { auth: 'noauth', udp: true },
        sniffing: {
          enabled: true,
          routeOnly: false,
        },
      });
      expect(cfg.inbounds[0].sniffing.destOverride).toContain('fakedns');
      expect(cfg.inbounds.some((i: any) => i.protocol === 'tun' || i.tag === 'tun')).toBe(false);

      // DNS module with disableFallbackIfMatch, bootstrap hosts, and NO top-level fakedns
      expect(cfg.fakedns).toBeUndefined();
      expect(cfg.policy).toEqual({
        levels: {
          '0': { uplinkOnly: 0, downlinkOnly: 0 },
          '12': { connIdle: 12, uplinkOnly: 0, downlinkOnly: 0 },
        },
      });
      expect(cfg.dns.tag).toBe('dns-module');
      expect(cfg.dns.queryStrategy).toBe('UseIP');
      expect(cfg.dns.disableFallbackIfMatch).toBe(true);
      expect(cfg.dns.hosts).toMatchObject({
        'dns.google': ['8.8.8.8', '8.8.4.4'],
        'cloudflare-dns.com': ['1.1.1.1', '1.0.0.1'],
      });
      expect(cfg.dns.servers[0]).toBe('fakedns');
      // Catch-all remoteDns MUST come last (after domestic-dns) for disableFallbackIfMatch
      expect(cfg.dns.servers[cfg.dns.servers.length - 1]).toBe(settings.dns.remoteDns);

      // domestic-dns tags on anti-sanction and bypass servers
      const domesticServers = cfg.dns.servers.filter(
        (s: any) => typeof s === 'object' && s.tag === 'domestic-dns',
      );
      expect(domesticServers.length).toBe(2);
      for (const s of domesticServers) {
        expect(s.skipFallback).toBe(true);
        expect(s.finalQuery).toBe(true);
      }
      expect(domesticServers[1].domains).toContain('geosite:private');
      expect(domesticServers[1].domains).toContain('domain:ir');
      expect(domesticServers[1].domains).toContain('geosite:category-ir');
      expect(domesticServers[1].domains).toContain('geosite:cn');
      expect(domesticServers[1].domains).toContain('geosite:category-ru');
      expect(domesticServers[1].domains).toContain('local.corp');

      // Auxiliary outbounds: clean freedom/blackhole + dns-out, no legacy fragment/noise freedom
      expect(cfg.outbounds).toContainEqual({ tag: 'direct', protocol: 'freedom' });
      expect(cfg.outbounds).toContainEqual({ tag: 'block', protocol: 'blackhole' });
      expect(cfg.outbounds).toContainEqual({
        tag: 'dns-out',
        protocol: 'dns',
        settings: { userLevel: 12 },
      });
      expect(cfg.outbounds.some((o: any) => o.tag === 'fragment' || o.tag === 'noise')).toBe(false);

      // Proxy outbounds use Xray-core v26 flat settings (no vnext/servers), wsSettings.host, and omit allowInsecure
      const proxyOutbounds = cfg.outbounds.filter(
        (o: any) => o.protocol === 'vless' || o.protocol === 'trojan',
      );
      for (const out of proxyOutbounds) {
        expect(out.settings.vnext).toBeUndefined();
        expect(out.settings.servers).toBeUndefined();
        expect(out.settings.address).toBeDefined();
        expect(out.settings.port).toBeDefined();
        if (out.protocol === 'vless') {
          expect(out.settings.id).toBe(settings.uuid);
          expect(out.settings.encryption).toBe('none');
        } else {
          expect(out.settings.password).toBe(settings.trojanPassword);
        }
        expect(out.streamSettings.wsSettings.host).toBeDefined();
        expect(out.streamSettings.wsSettings.headers?.Host).toBeUndefined();
        if (out.streamSettings.tlsSettings) {
          expect('allowInsecure' in out.streamSettings.tlsSettings).toBe(false);
        }
      }

      // Exact prepended routing rule order
      expect(cfg.routing.domainStrategy).toBe('IPIfNonMatch');
      expect(cfg.routing.rules[0]).toEqual({
        type: 'field',
        inboundTag: ['tun', 'socks'],
        port: '53',
        outboundTag: 'dns-out',
      });
      expect(cfg.routing.rules[1]).toEqual({
        type: 'field',
        inboundTag: ['domestic-dns'],
        outboundTag: 'direct',
      });
      expect(cfg.routing.rules[2]).toEqual({
        type: 'field',
        inboundTag: ['dns-module'],
        ...expectedTarget,
      });
      expect(cfg.routing.rules[3]).toEqual({
        type: 'field',
        protocol: ['bittorrent'],
        outboundTag: 'direct',
      });

      // Direct geo rules include geosite:private, geosite:category-ir, and geosite:category-ru
      const directDomainRule = cfg.routing.rules.find(
        (r: any) =>
          Array.isArray(r.domain) &&
          r.domain.includes('domain:ir') &&
          r.outboundTag === 'direct',
      );
      expect(directDomainRule.domain).toContain('geosite:private');
      expect(directDomainRule.domain).toContain('geosite:category-ir');
      expect(directDomainRule.domain).toContain('geosite:cn');
      expect(directDomainRule.domain).toContain('geosite:category-ru');

      // Final catch-all
      expect(cfg.routing.rules[cfg.routing.rules.length - 1]).toEqual({
        type: 'field',
        network: 'tcp,udp',
        ...expectedTarget,
      });
    };

    // 1) PattNG Xray
    const pattngXray = generateXrayConfigs(settings, 'edge.example.com', {
      antiDpi: false,
      profile: 'pattng',
    }) as Record<string, any>[];
    expect(pattngXray[0].remarks).toContain('(PattNG)');
    expect(pattngXray[pattngXray.length - 1].remarks).toContain('Best Ping (PattNG)');
    assertPattngBase(pattngXray[0], { outboundTag: 'proxy' });
    assertPattngBase(pattngXray[pattngXray.length - 1], { balancerTag: 'best-ping' });

    // 2) PattNG Anti-DPI
    const pattngAntiDpi = generateXrayConfigs(settings, 'edge.example.com', {
      antiDpi: true,
      profile: 'pattng',
    }) as Record<string, any>[];
    expect(pattngAntiDpi[0].remarks).toContain('(PattNG Anti-DPI)');
    expect(pattngAntiDpi[pattngAntiDpi.length - 1].remarks).toContain('Best Ping (PattNG Anti-DPI)');
    assertPattngBase(pattngAntiDpi[0], { outboundTag: 'proxy' });
    const antiDpiProxy = pattngAntiDpi[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(antiDpiProxy.streamSettings.finalmask).toEqual(JSON.parse(FINAL_MASK_PRESETS[0].value));
    expect(antiDpiProxy.streamSettings.tlsSettings.fingerprint).toBe('unsafe');
    expect(antiDpiProxy.streamSettings.tlsSettings.cipherSuites).toBe(CIPHER_SUITES_PRESETS[0].value);
    expect(antiDpiProxy.streamSettings.sockopt.dialMode).toBeUndefined();
    expect(pattngAntiDpi[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);

    // 2b) PattNG Anti-DPI with finalMask disabled auto-converts Fragment to finalmask.tcp
    const fragOnlySettings = createDefaultSettings();
    fragOnlySettings.cleanIPs = ['104.16.132.229'];
    fragOnlySettings.tlsPorts = [443];
    fragOnlySettings.fragment = {
      enabled: true,
      packets: 'tlshello',
      length: '50-100',
      interval: '10-20',
    };
    fragOnlySettings.finalMask.enabled = false;
    const pattngAutoFrag = generateXrayConfigs(fragOnlySettings, 'edge.example.com', {
      antiDpi: true,
      profile: 'pattng',
    }) as Record<string, any>[];
    expect(pattngAutoFrag[0].outbounds.some((o: any) => o.tag === 'fragment')).toBe(false);
    const autoFragProxy = pattngAutoFrag[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(autoFragProxy.streamSettings.sockopt.dialerProxy).toBeUndefined();
    expect(autoFragProxy.streamSettings.finalmask).toEqual({
      tcp: [
        {
          type: 'fragment',
          settings: {
            packets: 'tlshello',
            length: '50-100',
            delay: '10-20',
          },
        },
      ],
    });

    // 2c) PattNG Chain Proxy uses flat settings (no vnext/servers) and wsSettings.host
    const chainSettings = createDefaultSettings();
    chainSettings.cleanIPs = ['104.16.132.229'];
    chainSettings.tlsPorts = [443];
    chainSettings.chainProxyUri =
      'vless://aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee@exit.example.net:443?type=ws&host=ws.exit.net&path=%2Fws&security=tls&sni=ws.exit.net&fp=chrome#ExitNode';
    const pattngChain = generateXrayConfigs(chainSettings, 'edge.example.com', {
      profile: 'pattng',
    }) as Record<string, any>[];
    const pattngChainOut = pattngChain[0].outbounds.find((o: any) => o.tag === 'chain');
    expect(pattngChainOut.settings).toEqual({
      address: 'exit.example.net',
      port: 443,
      id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      encryption: 'none',
    });
    expect(pattngChainOut.settings.vnext).toBeUndefined();
    expect(pattngChainOut.streamSettings.wsSettings).toEqual({
      path: '/ws',
      host: 'ws.exit.net',
    });

    // 3) PattNG SNI-Spoof
    const pattngSniSpoof = generateXrayConfigs(settings, 'edge.example.com', {
      sniSpoof: true,
      profile: 'pattng',
    }) as Record<string, any>[];
    expect(pattngSniSpoof[0].remarks).toContain('(PattNG SNI-Spoof)');
    expect(pattngSniSpoof[pattngSniSpoof.length - 1].remarks).toContain('Best Ping (PattNG SNI-Spoof)');
    assertPattngBase(pattngSniSpoof[0], { outboundTag: 'proxy' });
    const spoofProxy = pattngSniSpoof[0].outbounds.find((o: any) => o.tag === 'proxy');
    expect(spoofProxy.streamSettings.sockopt.dialMode).toBe(DIAL_MODE_PRESETS[3].value);
    expect(spoofProxy.streamSettings.finalmask).toBeUndefined();
    expect(spoofProxy.streamSettings.tlsSettings.cipherSuites).toBeUndefined();

    // 4) PattNG WARP (with WoW + noise -> finalmask.udp + remoteDNS)
    settings.warp.primaryAccount = createMockWarpAccount();
    settings.warp.secondaryAccount = createMockWarpAccount({ id: 'sec', ipv4: '172.16.0.9' });
    settings.warp.wowEnabled = true;
    settings.noise.enabled = true;
    const pattngWarp = generateXrayWarpConfigs(settings, 'pattng') as Record<string, any>;
    expect(pattngWarp.remarks).toContain('WARP WoW (PattNG)');
    assertPattngBase(pattngWarp, { outboundTag: 'warp-wow' });
    expect(pattngWarp.outbounds.some((o: any) => o.tag === 'noise')).toBe(false);
    const pattngWarpPrimary = pattngWarp.outbounds.find((o: any) => o.tag === 'warp-primary-1');
    expect(pattngWarpPrimary.settings.remoteDNS).toEqual(['1.1.1.1', '8.8.8.8']);
    expect(pattngWarpPrimary.streamSettings.network).toBeUndefined();
    expect(pattngWarpPrimary.streamSettings.sockopt?.dialerProxy).toBeUndefined();
    expect(pattngWarpPrimary.streamSettings.finalmask).toEqual({
      udp: [
        {
          type: 'noise',
          settings: {
            reset: 0,
            noise: [{ rand: settings.noise.packet, delay: settings.noise.delay }],
          },
        },
      ],
    });
    const pattngWarpWow = pattngWarp.outbounds.find((o: any) => o.tag === 'warp-wow');
    expect(pattngWarpWow.settings.remoteDNS).toEqual(['1.1.1.1', '8.8.8.8']);
    expect(pattngWarpWow.streamSettings.sockopt.dialerProxy).toBe('warp-primary-1');
    settings.noise.enabled = false;

    // 5) Conditional domestic-dns omitted when all bypass and anti-sanction direct-dns disabled
    const bareSettings = createDefaultSettings();
    bareSettings.cleanIPs = ['104.16.132.229'];
    bareSettings.tlsPorts = [443];
    bareSettings.dns.fakeDns = false;
    bareSettings.routing.bypassLan = false;
    bareSettings.routing.bypassIran = false;
    bareSettings.routing.bypassChina = false;
    bareSettings.routing.bypassRussia = false;
    bareSettings.routing.customBypassDomains = [];
    bareSettings.antiSanction.enabled = false;
    const barePattng = generateXrayConfigs(bareSettings, 'edge.example.com', {
      profile: 'pattng',
    }) as Record<string, any>[];
    const bareCfg = barePattng[0];
    expect(
      bareCfg.dns.servers.some((s: any) => typeof s === 'object' && s.tag === 'domestic-dns'),
    ).toBe(false);
    expect(bareCfg.dns.servers).toContain(bareSettings.dns.localDns);
    expect(
      bareCfg.routing.rules.some(
        (r: any) => Array.isArray(r.inboundTag) && r.inboundTag.includes('domestic-dns'),
      ),
    ).toBe(false);
    expect(bareCfg.routing.rules[0]).toEqual({
      type: 'field',
      inboundTag: ['tun', 'socks'],
      port: '53',
      outboundTag: 'dns-out',
    });
    expect(bareCfg.routing.rules[1]).toEqual({
      type: 'field',
      inboundTag: ['dns-module'],
      outboundTag: 'proxy',
    });
    expect(bareCfg.routing.rules[2]).toEqual({
      type: 'field',
      protocol: ['bittorrent'],
      outboundTag: 'direct',
    });

    // 6) Verify profile: 'standard' retains vnext/servers, allowInsecure, legacy freedom,
    //    while gaining dns-out, dns-module, routeOnly: false, clean blackhole, and YouTube exemption
    const stdConfigs = generateXrayConfigs(settings, 'edge.example.com', {
      profile: 'standard',
    }) as Record<string, any>[];
    const stdCfg = stdConfigs[0];
    expect(stdCfg.remarks).not.toContain('PattNG');
    expect(stdCfg.inbounds).toHaveLength(2);
    expect(stdCfg.inbounds.map((i: any) => i.tag)).toEqual(['socks-in', 'http-in']);
    expect(stdCfg.inbounds[0].sniffing.routeOnly).toBe(false);
    expect(stdCfg.inbounds[1].sniffing.routeOnly).toBe(false);
    expect(stdCfg.dns.tag).toBe('dns-module');
    expect(stdCfg.dns.hosts).toMatchObject({
      'dns.google': ['8.8.8.8', '8.8.4.4'],
      'cloudflare-dns.com': ['1.1.1.1', '1.0.0.1'],
    });
    expect(stdCfg.dns.disableFallbackIfMatch).toBeUndefined();
    expect(stdCfg.fakedns).toEqual([{ ipPool: '198.18.0.0/15', poolSize: 65535 }]);
    expect(stdCfg.outbounds).toContainEqual({ tag: 'block', protocol: 'blackhole' });
    expect(stdCfg.outbounds).toContainEqual({ tag: 'dns-out', protocol: 'dns' });
    const stdProxy = stdCfg.outbounds.find((o: any) => o.tag === 'proxy');
    expect(stdProxy.settings.vnext).toBeDefined();
    expect(stdProxy.streamSettings.tlsSettings.allowInsecure).toBe(true);
    expect(stdCfg.routing.rules[0]).toEqual({
      type: 'field',
      inboundTag: ['tun', 'socks-in'],
      port: '53',
      outboundTag: 'dns-out',
    });
    expect(stdCfg.routing.rules[1]).toEqual({
      type: 'field',
      inboundTag: ['dns-module'],
      domain: ['full:free.shecan.ir'],
      outboundTag: 'direct',
    });
    expect(stdCfg.routing.rules[2]).toEqual({
      type: 'field',
      inboundTag: ['dns-module'],
      outboundTag: 'proxy',
    });
    expect(
      stdCfg.routing.rules.some((r: any) => Array.isArray(r.protocol) && r.protocol.includes('bittorrent')),
    ).toBe(false);
    expect(
      stdCfg.routing.rules.some(
        (r: any) => Array.isArray(r.inboundTag) && r.inboundTag.includes('domestic-dns'),
      ),
    ).toBe(false);
    expect(
      stdCfg.routing.rules.some(
        (r: any) =>
          Array.isArray(r.domain) &&
          (r.domain.includes('geosite:category-ir') || r.domain.includes('geosite:private')),
      ),
    ).toBe(false);

    // 7) Verify IP-literal Anti-Sanction DNS rule uses `ip` instead of `domain` on standard profile
    const ipSanctionSettings = createDefaultSettings();
    ipSanctionSettings.cleanIPs = ['104.16.132.229'];
    ipSanctionSettings.tlsPorts = [443];
    ipSanctionSettings.antiSanction = {
      enabled: true,
      mode: 'direct-dns',
      dns: 'tls://178.22.122.100:853',
      useBuiltInDomains: true,
      customDomains: [],
    };
    const ipSanctionCfg = (
      generateXrayConfigs(ipSanctionSettings, 'edge.example.com', {
        profile: 'standard',
      }) as Record<string, any>[]
    )[0];
    expect(ipSanctionCfg.routing.rules[1]).toEqual({
      type: 'field',
      inboundTag: ['dns-module'],
      ip: ['178.22.122.100'],
      outboundTag: 'direct',
    });

    // 8) Verify YouTube video playback domains are exempted BEFORE geosite:category-ads-all
    //    when blockAds: true, and omitted when blockAds: false
    for (const profile of ['standard', 'pattng'] as const) {
      const ytSettings = createDefaultSettings();
      ytSettings.cleanIPs = ['104.16.132.229'];
      ytSettings.tlsPorts = [443];
      ytSettings.routing.blockAds = true;
      const ytCfg = (
        generateXrayConfigs(ytSettings, 'edge.example.com', { profile }) as Record<string, any>[]
      )[0];
      const ytRules: any[] = ytCfg.routing.rules;
      const ytExemptIdx = ytRules.findIndex(
        (r) =>
          Array.isArray(r.domain) &&
          r.domain.includes('domain:googlevideo.com') &&
          r.domain.includes('domain:youtubei.googleapis.com') &&
          r.domain.includes('domain:jnn-pa.googleapis.com') &&
          r.domain.includes('domain:ytimg.com') &&
          r.outboundTag === 'proxy',
      );
      const adsBlockIdx = ytRules.findIndex(
        (r) => Array.isArray(r.domain) && r.domain.includes('geosite:category-ads-all'),
      );
      expect(ytExemptIdx).toBeGreaterThan(-1);
      expect(adsBlockIdx).toBeGreaterThan(ytExemptIdx);

      ytSettings.routing.blockAds = false;
      const noAdsCfg = (
        generateXrayConfigs(ytSettings, 'edge.example.com', { profile }) as Record<string, any>[]
      )[0];
      expect(
        noAdsCfg.routing.rules.some(
          (r: any) => Array.isArray(r.domain) && r.domain.includes('domain:googlevideo.com'),
        ),
      ).toBe(false);
    }
  });

  describe('PattNG Psiphon chaining (aetherCommand)', () => {
    it('generates worker-to-psiphon configs (single-node and Best Ping) with secondary-socks Rule 0, dns-module -> Worker, user traffic -> psiphon, and ignores chainProxyUri', () => {
      const settings = createDefaultSettings({
        UUID: '11223344-5566-4778-99aa-bbccddeeff00',
        TROJAN_PASSWORD: 'TrojanSecretPassword',
      });
      settings.cleanIPs = ['104.16.132.229'];
      settings.tlsPorts = [443];
      settings.chainProxyUri =
        'vless://aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee@exit.example.net:443?security=tls&sni=exit.example.net#ExitNode';
      // Default psiphon: worker-to-psiphon, mode: 'auto', region: '', tactics: 'auto', useBundledList: true

      const configs = generateXrayConfigs(settings, 'edge.example.com', {
        antiDpi: false,
        profile: 'pattng',
        psiphon: true,
      }) as Record<string, any>[];

      expect(configs.length).toBeGreaterThan(1);

      const single = configs[0];
      const bestPing = configs[configs.length - 1];

      expect(single.remarks).toContain(' (PattNG Psiphon)');
      expect(bestPing.remarks).toContain('Best Ping (PattNG Psiphon)');

      const expectedCmd =
        'aether --bind 127.0.0.1:10819 --psiphon-only --psiphon-mode auto --psiphon-server-entries shipped-list --upstream socks5://127.0.0.1:10822';

      for (const [cfg, workerTarget] of [
        [single, { outboundTag: 'proxy' }],
        [bestPing, { balancerTag: 'best-ping' }],
      ] as const) {
        expect(cfg.aetherCommand).toBe(expectedCmd);

        // Inbounds: socks:10808 + secondary-socks:10822 (mixed, udp: true)
        expect(cfg.inbounds).toHaveLength(2);
        expect(cfg.inbounds[0]).toMatchObject({
          tag: 'socks',
          port: 10808,
          listen: '127.0.0.1',
          protocol: 'socks',
        });
        expect(cfg.inbounds[1]).toEqual({
          tag: 'secondary-socks',
          port: 10822,
          listen: '127.0.0.1',
          protocol: 'mixed',
          settings: { udp: true },
        });

        // Outbounds: psiphon SOCKS5 with numeric port 10819, NO chain outbound
        const psiphonOut = cfg.outbounds.find((o: any) => o.tag === 'psiphon');
        expect(psiphonOut).toEqual({
          tag: 'psiphon',
          protocol: 'socks',
          settings: { address: '127.0.0.1', port: 10819 },
        });
        expect(typeof psiphonOut.settings.port).toBe('number');
        expect(cfg.outbounds.some((o: any) => o.tag === 'chain')).toBe(false);

        // Worker proxy outbound(s) do NOT dial through psiphon in worker-to-psiphon
        const workerOuts = cfg.outbounds.filter(
          (o: any) => o.protocol === 'vless' || o.protocol === 'trojan',
        );
        expect(workerOuts.length).toBeGreaterThan(0);
        for (const out of workerOuts) {
          expect(out.streamSettings.sockopt?.dialerProxy).toBeUndefined();
        }

        // Rule 0 (top priority): secondary-socks -> Worker proxy / best-ping
        expect(cfg.routing.rules[0]).toEqual({
          type: 'field',
          inboundTag: ['secondary-socks'],
          ...workerTarget,
        });

        // dns-module routes via Worker proxy / best-ping for fast resolution during Psiphon warm-up
        const dnsRule = cfg.routing.rules.find(
          (r: any) => Array.isArray(r.inboundTag) && r.inboundTag.includes('dns-module'),
        );
        expect(dnsRule).toEqual({
          type: 'field',
          inboundTag: ['dns-module'],
          ...workerTarget,
        });

        // User traffic catch-all routes through psiphon
        const finalRule = cfg.routing.rules[cfg.routing.rules.length - 1];
        expect(finalRule).toEqual({
          type: 'field',
          network: 'tcp,udp',
          outboundTag: 'psiphon',
        });
      }
    });

    it('generates psiphon-to-worker configs (single-node and Best Ping) with dialerProxy: psiphon, no secondary-socks, no --upstream, and ignores chainProxyUri', () => {
      const settings = createDefaultSettings({
        UUID: '11223344-5566-4778-99aa-bbccddeeff00',
        TROJAN_PASSWORD: 'TrojanSecretPassword',
      });
      settings.cleanIPs = ['104.16.132.229'];
      settings.tlsPorts = [443];
      settings.chainProxyUri =
        'vless://aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee@exit.example.net:443?security=tls&sni=exit.example.net#ExitNode';
      settings.psiphon = {
        ...settings.psiphon,
        chainDirection: 'psiphon-to-worker',
      };

      const configs = generateXrayConfigs(settings, 'edge.example.com', {
        antiDpi: false,
        profile: 'pattng',
        psiphon: true,
      }) as Record<string, any>[];

      expect(configs.length).toBeGreaterThan(1);

      const single = configs[0];
      const bestPing = configs[configs.length - 1];

      expect(single.remarks).toContain(' (PattNG Psiphon)');
      expect(bestPing.remarks).toContain('Best Ping (PattNG Psiphon)');

      const expectedCmd =
        'aether --bind 127.0.0.1:10819 --psiphon-only --psiphon-mode auto --psiphon-server-entries shipped-list';

      for (const [cfg, workerTarget] of [
        [single, { outboundTag: 'proxy' }],
        [bestPing, { balancerTag: 'best-ping' }],
      ] as const) {
        expect(cfg.aetherCommand).toBe(expectedCmd);
        expect(cfg.aetherCommand).not.toContain('--upstream');

        // Only socks inbound, NO secondary-socks
        expect(cfg.inbounds).toHaveLength(1);
        expect(cfg.inbounds[0].tag).toBe('socks');
        expect(cfg.inbounds.some((i: any) => i.tag === 'secondary-socks')).toBe(false);

        // psiphon outbound present with numeric port 10819, NO chain outbound
        const psiphonOut = cfg.outbounds.find((o: any) => o.tag === 'psiphon');
        expect(psiphonOut).toEqual({
          tag: 'psiphon',
          protocol: 'socks',
          settings: { address: '127.0.0.1', port: 10819 },
        });
        expect(typeof psiphonOut.settings.port).toBe('number');
        expect(cfg.outbounds.some((o: any) => o.tag === 'chain')).toBe(false);

        // Worker proxy outbound(s) dial through psiphon
        const workerOuts = cfg.outbounds.filter(
          (o: any) => o.protocol === 'vless' || o.protocol === 'trojan',
        );
        expect(workerOuts.length).toBeGreaterThan(0);
        for (const out of workerOuts) {
          expect(out.streamSettings.sockopt.dialerProxy).toBe('psiphon');
        }

        // No secondary-socks routing rule
        expect(
          cfg.routing.rules.some(
            (r: any) => Array.isArray(r.inboundTag) && r.inboundTag.includes('secondary-socks'),
          ),
        ).toBe(false);

        // dns-module routes via Worker proxy / best-ping
        const dnsRule = cfg.routing.rules.find(
          (r: any) => Array.isArray(r.inboundTag) && r.inboundTag.includes('dns-module'),
        );
        expect(dnsRule).toEqual({
          type: 'field',
          inboundTag: ['dns-module'],
          ...workerTarget,
        });

        // User traffic catch-all routes through Worker proxy / best-ping
        const finalRule = cfg.routing.rules[cfg.routing.rules.length - 1];
        expect(finalRule).toEqual({
          type: 'field',
          network: 'tcp,udp',
          ...workerTarget,
        });
      }
    });

    it('builds exact aetherCommand CLI flags across modes, canonical cdnSets, cdnIps/cdnSni gating, uppercase region, tactics, and useBundledList', () => {
      type PsiphonPatch = Partial<ReturnType<typeof createDefaultSettings>['psiphon']>;
      const makeCmd = (patch: PsiphonPatch) => {
        const s = createDefaultSettings();
        s.cleanIPs = ['104.16.132.229'];
        s.tlsPorts = [443];
        s.psiphon = { ...s.psiphon, ...patch };
        const cfgs = generateXrayConfigs(s, 'edge.example.com', {
          profile: 'pattng',
          psiphon: true,
        }) as Record<string, any>[];
        return cfgs[0].aetherCommand as string;
      };

      // Full CDN mode with canonical cdnSets ordering, cdnIps + cdnSni, lowercase region -> uppercased, tactics: 'on' -> 1, useBundledList: true
      expect(
        makeCmd({
          chainDirection: 'worker-to-psiphon',
          mode: 'cdn',
          cdnIps: '104.16.132.229, 104.16.133.229',
          cdnSni: 'front.example.com',
          cdnSets: ['legacy-android-overrides', 'github', 'cloudflare', 'fastly'],
          region: 'de',
          tactics: 'on',
          useBundledList: true,
        }),
      ).toBe(
        'aether --bind 127.0.0.1:10819 --psiphon-only --psiphon-mode cdn --psiphon-cdn-ips 104.16.132.229,104.16.133.229 --psiphon-cdn-sni front.example.com --psiphon-cdn-sets cloudflare,fastly,github,legacy-android-overrides --psiphon-region DE --psiphon-tactics 1 --psiphon-server-entries shipped-list --upstream socks5://127.0.0.1:10822',
      );

      // mode: 'direct' omits --psiphon-cdn-ips, --psiphon-cdn-sni, and --psiphon-cdn-sets; tactics: 'off' -> 0; useBundledList: false omits --psiphon-server-entries
      expect(
        makeCmd({
          chainDirection: 'psiphon-to-worker',
          mode: 'direct',
          cdnIps: '104.16.132.229',
          cdnSni: 'front.example.com',
          cdnSets: ['cloudflare', 'fastly'],
          region: 'nl',
          tactics: 'off',
          useBundledList: false,
        }),
      ).toBe(
        'aether --bind 127.0.0.1:10819 --psiphon-only --psiphon-mode direct --psiphon-region NL --psiphon-tactics 0',
      );

      // cdnSni is gated by non-empty cdnIps (omitted when cdnIps is empty)
      const noIpsCmd = makeCmd({
        mode: 'auto',
        cdnIps: '',
        cdnSni: 'front.example.com',
        cdnSets: ['vercel', 'cloudfront'],
        region: '',
        tactics: 'auto',
        useBundledList: true,
      });
      expect(noIpsCmd).not.toContain('--psiphon-cdn-ips');
      expect(noIpsCmd).not.toContain('--psiphon-cdn-sni');
      expect(noIpsCmd).not.toContain('--psiphon-region');
      expect(noIpsCmd).not.toContain('--psiphon-tactics');
      expect(noIpsCmd).toContain('--psiphon-cdn-sets cloudfront,vercel');
      expect(noIpsCmd).toContain('--psiphon-server-entries shipped-list');

      // Defensive stripping of flag-like values starting with '-'
      const injectedCmd = makeCmd({
        mode: 'cdn',
        cdnIps: '-104.16.132.229',
        cdnSni: '--upstream',
        region: '-X',
      });
      expect(injectedCmd).not.toContain('-104.16.132.229');
      expect(injectedCmd).not.toContain('--psiphon-cdn-sni');
      expect(injectedCmd).not.toContain('--psiphon-region');
    });

    it('composes PattNG Psiphon cleanly with Anti-DPI (finalmask, unsafe, cipherSuites) and SNI-Spoof (dialMode) in both directions', () => {
      for (const direction of ['worker-to-psiphon', 'psiphon-to-worker'] as const) {
        const settings = createDefaultSettings();
        settings.cleanIPs = ['104.16.132.229'];
        settings.tlsPorts = [443];
        settings.enableNonTls = true;
        settings.nonTlsPorts = [80];
        settings.psiphon = {
          ...settings.psiphon,
          chainDirection: direction,
          region: 'DE',
        };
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

        // 1) PattNG Psiphon Anti-DPI
        const antiDpiConfigs = generateXrayConfigs(settings, 'edge.example.com', {
          antiDpi: true,
          profile: 'pattng',
          psiphon: true,
        }) as Record<string, any>[];
        expect(antiDpiConfigs[0].remarks).toContain(' (PattNG Psiphon Anti-DPI)');
        expect(antiDpiConfigs[antiDpiConfigs.length - 1].remarks).toContain(
          'Best Ping (PattNG Psiphon Anti-DPI)',
        );
        expect(antiDpiConfigs.some((c) => c.remarks.includes(':80'))).toBe(false);
        expect(antiDpiConfigs[0].aetherCommand).toContain('--psiphon-region DE');

        const antiDpiProxy = antiDpiConfigs[0].outbounds.find((o: any) => o.tag === 'proxy');
        expect(antiDpiProxy.streamSettings.finalmask).toEqual(
          JSON.parse(FINAL_MASK_PRESETS[0].value),
        );
        expect(antiDpiProxy.streamSettings.tlsSettings.fingerprint).toBe('unsafe');
        expect(antiDpiProxy.streamSettings.tlsSettings.cipherSuites).toBe(
          CIPHER_SUITES_PRESETS[0].value,
        );
        expect(antiDpiProxy.streamSettings.sockopt?.dialMode).toBeUndefined();
        if (direction === 'psiphon-to-worker') {
          expect(antiDpiProxy.streamSettings.sockopt.dialerProxy).toBe('psiphon');
        } else {
          expect(antiDpiProxy.streamSettings.sockopt?.dialerProxy).toBeUndefined();
        }

        // 2) PattNG Psiphon SNI-Spoof
        const sniSpoofConfigs = generateXrayConfigs(settings, 'edge.example.com', {
          sniSpoof: true,
          profile: 'pattng',
          psiphon: true,
        }) as Record<string, any>[];
        expect(sniSpoofConfigs[0].remarks).toContain(' (PattNG Psiphon SNI-Spoof)');
        expect(sniSpoofConfigs[sniSpoofConfigs.length - 1].remarks).toContain(
          'Best Ping (PattNG Psiphon SNI-Spoof)',
        );
        expect(sniSpoofConfigs.some((c) => c.remarks.includes(':80'))).toBe(false);
        expect(sniSpoofConfigs[0].aetherCommand).toContain('--psiphon-region DE');

        const spoofProxy = sniSpoofConfigs[0].outbounds.find((o: any) => o.tag === 'proxy');
        expect(spoofProxy.streamSettings.sockopt.dialMode).toBe(DIAL_MODE_PRESETS[3].value);
        expect(spoofProxy.streamSettings.finalmask).toBeUndefined();
        expect(spoofProxy.streamSettings.tlsSettings.cipherSuites).toBeUndefined();
        if (direction === 'psiphon-to-worker') {
          expect(spoofProxy.streamSettings.sockopt.dialerProxy).toBe('psiphon');
        } else {
          expect(spoofProxy.streamSettings.sockopt?.dialerProxy).toBeUndefined();
        }
      }
    });

    it('never emits aetherCommand, psiphon outbound, or secondary-socks on standard v2rayNG profile or non-psiphon PattNG configs', () => {
      const settings = createDefaultSettings();
      settings.cleanIPs = ['104.16.132.229'];
      settings.tlsPorts = [443];
      settings.psiphon = {
        ...settings.psiphon,
        chainDirection: 'psiphon-to-worker',
        region: 'DE',
      };

      const standardWithPsiphonFlag = generateXrayConfigs(settings, 'edge.example.com', {
        profile: 'standard',
        psiphon: true,
      }) as Record<string, any>[];
      const defaultStandard = generateXrayConfigs(settings, 'edge.example.com', {
        psiphon: true,
      }) as Record<string, any>[];
      const pattngNonPsiphon = generateXrayConfigs(settings, 'edge.example.com', {
        profile: 'pattng',
        psiphon: false,
      }) as Record<string, any>[];

      for (const configs of [standardWithPsiphonFlag, defaultStandard, pattngNonPsiphon]) {
        for (const cfg of configs) {
          expect(cfg.aetherCommand).toBeUndefined();
          expect(cfg.outbounds.some((o: any) => o.tag === 'psiphon')).toBe(false);
          expect(cfg.inbounds.some((i: any) => i.tag === 'secondary-socks')).toBe(false);
          for (const out of cfg.outbounds) {
            expect(out.streamSettings?.sockopt?.dialerProxy).not.toBe('psiphon');
          }
        }
      }
    });
  });
});
