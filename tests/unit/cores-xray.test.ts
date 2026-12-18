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
});
