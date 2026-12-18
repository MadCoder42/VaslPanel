import { describe, expect, it } from 'vitest';
import {
  generateSingboxConfig,
  generateSingboxWarpConfig,
} from '../../src/cores/singbox';
import { createDefaultSettings } from '../../src/shared/defaults';
import { createMockWarpAccount } from '../fixtures/mock-kv';

describe('Sing-box JSON core generators', () => {
  it('generates Sing-box config with VLESS/Trojan WS, uTLS, ECH, selector/urltest, chain detour, rules, and FakeDNS', () => {
    const settings = createDefaultSettings({
      UUID: '11223344-5566-4778-99aa-bbccddeeff00',
      TROJAN_PASSWORD: 'TrojanSecretPassword',
    });
    settings.cleanIPs = ['104.16.132.229'];
    settings.tlsPorts = [443];
    settings.fingerprint = 'firefox';
    settings.echEnabled = true;
    settings.echConfig = 'cloudflare-ech.com';
    settings.mux.enabled = true;
    settings.dns.fakeDns = true;
    settings.chainProxyUri = 'socks5://alice:pass@198.51.100.2:1080#ExitSocks';
    settings.routing.bypassChina = true;
    settings.routing.customBlockDomains = ['evil.test'];

    const cfg = generateSingboxConfig(settings, 'edge.example.com') as Record<string, any>;
    const outbounds: any[] = cfg.outbounds;

    const selector = outbounds.find((o) => o.type === 'selector' && o.tag === 'proxy');
    expect(selector.default).toBe('chain');
    expect(selector.outbounds[0]).toBe('chain');
    expect(selector.outbounds).toContain('auto');

    const urltest = outbounds.find((o) => o.type === 'urltest' && o.tag === 'auto');
    expect(urltest.outbounds.length).toBe(2); // VLESS + Trojan

    const vless = outbounds.find((o) => o.type === 'vless');
    expect(vless.uuid).toBe('11223344-5566-4778-99aa-bbccddeeff00');
    expect(vless.transport).toMatchObject({
      type: 'ws',
      max_early_data: 2048,
      early_data_header_name: 'Sec-WebSocket-Protocol',
    });
    expect(vless.transport.path).toMatch(/^\/api\/v1\/sync\/s[a-z0-9]{6}$/);
    expect(vless.tls.utls).toEqual({ enabled: true, fingerprint: 'firefox' });
    expect(vless.tls.ech).toMatchObject({
      enabled: true,
      config: ['cloudflare-ech.com'],
    });
    expect(vless.multiplex).toMatchObject({ enabled: true, protocol: 'h2mux' });

    const trojan = outbounds.find((o) => o.type === 'trojan');
    expect(trojan.password).toBe('TrojanSecretPassword');

    const chain = outbounds.find((o) => o.tag === 'chain');
    expect(chain).toMatchObject({
      type: 'socks',
      server: '198.51.100.2',
      server_port: 1080,
      username: 'alice',
      password: 'pass',
      detour: 'auto',
    });

    // Routing & Rule sets
    expect(cfg.route.final).toBe('proxy');
    expect(cfg.route.rules.some((r: any) => r.protocol === 'quic' && r.outbound === 'block')).toBe(
      true,
    );
    expect(cfg.route.rules.some((r: any) => r.ip_is_private === true && r.outbound === 'direct')).toBe(
      true,
    );
    expect(
      cfg.route.rules.some((r: any) => r.domain_suffix?.includes('evil.test') && r.outbound === 'block'),
    ).toBe(true);
    expect(cfg.route.rule_set.some((rs: any) => rs.tag === 'geosite-ir')).toBe(true);
    expect(cfg.route.rule_set.some((rs: any) => rs.tag === 'geosite-cn')).toBe(true);

    // DNS & FakeIP
    expect(cfg.dns.fakeip).toMatchObject({ enabled: true, inet4_range: '198.18.0.0/15' });
    expect(cfg.dns.servers.some((s: any) => s.tag === 'fake-dns')).toBe(true);
  });

  it('generates Sing-box WARP + WoW config and throws when primaryAccount is absent', () => {
    const settings = createDefaultSettings();
    expect(() => generateSingboxWarpConfig(settings)).toThrow(/primary account/i);

    settings.warp.primaryAccount = createMockWarpAccount();
    settings.warp.endpoints = ['162.159.192.1:2408', '188.114.96.3:2408'];
    settings.warp.wowEnabled = true;
    settings.warp.secondaryAccount = createMockWarpAccount({
      id: 'warp-sec',
      ipv4: '172.16.0.4',
      reserved: [5, 6, 7],
    });

    const cfg = generateSingboxWarpConfig(settings) as Record<string, any>;
    const selector = cfg.outbounds.find((o: any) => o.tag === 'proxy');
    expect(selector.default).toBe('WARP-WoW');

    const wgPrimary = cfg.outbounds.find((o: any) => o.tag === 'WARP-1 (162.159.192.1:2408)');
    expect(wgPrimary).toMatchObject({
      type: 'wireguard',
      server: '162.159.192.1',
      server_port: 2408,
      reserved: [12, 34, 56],
    });

    const wow = cfg.outbounds.find((o: any) => o.tag === 'WARP-WoW');
    expect(wow).toMatchObject({
      type: 'wireguard',
      detour: 'warp-auto',
      reserved: [5, 6, 7],
    });
  });

  it('applies Anti-Sanction in direct-dns mode with anti-sanction-dns rule ordered before local-dns and fake-dns', () => {
    const settings = createDefaultSettings();
    settings.cleanIPs = ['104.16.132.229'];
    settings.tlsPorts = [443];
    settings.dns.fakeDns = true;
    settings.antiSanction = {
      enabled: true,
      mode: 'direct-dns',
      dns: '178.22.122.100',
      useBuiltInDomains: true,
      customDomains: ['my-sanctioned.dev'],
    };

    const cfg = generateSingboxConfig(settings, 'edge.example.com') as Record<string, any>;
    const antiSanctionServer = cfg.dns.servers.find((s: any) => s.tag === 'anti-sanction-dns');
    expect(antiSanctionServer).toEqual({
      tag: 'anti-sanction-dns',
      address: '178.22.122.100',
      detour: 'direct',
    });

    const dnsRules: any[] = cfg.dns.rules;
    const antiSanctionRuleIdx = dnsRules.findIndex((r) => r.server === 'anti-sanction-dns');
    const localDnsRuleIdx = dnsRules.findIndex((r) => r.server === 'local-dns');
    const fakeDnsRuleIdx = dnsRules.findIndex((r) => r.server === 'fake-dns');

    expect(antiSanctionRuleIdx).toBeGreaterThan(-1);
    expect(localDnsRuleIdx).toBeGreaterThan(antiSanctionRuleIdx);
    expect(fakeDnsRuleIdx).toBeGreaterThan(antiSanctionRuleIdx);
    expect(dnsRules[antiSanctionRuleIdx].domain_suffix).toContain('docker.io');
    expect(dnsRules[antiSanctionRuleIdx].domain_suffix).toContain('my-sanctioned.dev');

    expect(
      cfg.route.rules.some(
        (r: any) =>
          Array.isArray(r.domain_suffix) &&
          r.domain_suffix.includes('docker.io') &&
          r.domain_suffix.includes('my-sanctioned.dev') &&
          r.outbound === 'direct',
      ),
    ).toBe(true);

    // Sing-box WARP inherits Anti-Sanction DNS + direct route rule
    settings.warp.primaryAccount = createMockWarpAccount();
    const warpCfg = generateSingboxWarpConfig(settings) as Record<string, any>;
    expect(warpCfg.dns.servers.some((s: any) => s.tag === 'anti-sanction-dns')).toBe(true);
    expect(
      warpCfg.route.rules.some(
        (r: any) => r.domain_suffix?.includes('docker.io') && r.outbound === 'direct',
      ),
    ).toBe(true);
  });

  it('applies Anti-Sanction in proxy mode (routes sanctioned domains to proxy without anti-sanction-dns)', () => {
    const settings = createDefaultSettings();
    settings.cleanIPs = ['104.16.132.229'];
    settings.tlsPorts = [443];
    settings.antiSanction = {
      enabled: true,
      mode: 'proxy',
      dns: 'https://free.shecan.ir/dns-query',
      useBuiltInDomains: false,
      customDomains: ['docker.io', 'nvidia.com'],
    };

    const cfg = generateSingboxConfig(settings, 'edge.example.com') as Record<string, any>;
    expect(cfg.dns.servers.some((s: any) => s.tag === 'anti-sanction-dns')).toBe(false);
    expect(cfg.dns.rules.some((r: any) => r.server === 'anti-sanction-dns')).toBe(false);
    expect(
      cfg.route.rules.some(
        (r: any) =>
          Array.isArray(r.domain_suffix) &&
          r.domain_suffix.includes('docker.io') &&
          r.domain_suffix.includes('nvidia.com') &&
          r.outbound === 'proxy',
      ),
    ).toBe(true);
  });
});
