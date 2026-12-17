import { describe, expect, it } from 'vitest';
import { generateXrayConfigs, generateXrayWarpConfigs } from '../../src/cores/xray';
import { createDefaultSettings } from '../../src/shared/defaults';
import { createMockWarpAccount } from '../fixtures/mock-kv';

describe('Xray JSON core generators', () => {
  it('generates BPB-style Xray config array (all CleanIPs/Domains + Best Ping), forceFragment, noise, mux, and filters Non-TLS in Fragment', () => {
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

    // forceFragment overrides fragment.enabled = false and excludes Non-TLS ports
    // 2 protocols x 2 targets x 2 TLS ports = 8 single configs + 1 Best Ping = 9
    const fragConfigs = generateXrayConfigs(settings, 'edge.example.com', {
      forceFragment: true,
    }) as Record<string, any>[];
    expect(Array.isArray(fragConfigs)).toBe(true);
    expect(fragConfigs).toHaveLength(9);

    const firstFrag = fragConfigs[0];
    expect(firstFrag.remarks).toContain('(Fragment)');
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
    expect(fragConfigs[fragConfigs.length - 1].remarks).toContain('Best Ping (Fragment)');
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
});
