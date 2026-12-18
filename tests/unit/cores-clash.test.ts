import yaml from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { generateClashWarpYaml, generateClashYaml } from '../../src/cores/clash';
import { createDefaultSettings } from '../../src/shared/defaults';
import { createMockWarpAccount } from '../fixtures/mock-kv';

describe('Clash / Mihomo YAML core generators', () => {
  it('generates valid Clash YAML parsed by js-yaml with unique proxy names, groups, chain dialer-proxy, DNS, and rules', () => {
    const settings = createDefaultSettings({
      UUID: '11223344-5566-4778-99aa-bbccddeeff00',
      TROJAN_PASSWORD: 'My:Quoted"Trojan#Pass',
    });
    settings.profileTitle = 'Vasl: پنل "اصلی" #1';
    settings.cleanIPs = ['104.16.132.229'];
    settings.tlsPorts = [443, 8443];
    settings.dns.fakeDns = true;
    settings.chainProxyUri =
      'trojan://chainpass@chain.example.org:443?type=ws&host=chain.example.org&path=%2Fws#Chain%20Exit';

    const yamlText = generateClashYaml(settings, 'worker.example.com');
    const doc = yaml.load(yamlText) as Record<string, any>;

    expect(doc).toBeTruthy();
    expect(doc['mixed-port']).toBe(7890);
    expect(doc.mode).toBe('rule');
    expect(doc.dns.enable).toBe(true);
    expect(doc.dns['enhanced-mode']).toBe('fake-ip');

    // Verify unique proxy names
    expect(Array.isArray(doc.proxies)).toBe(true);
    const names = doc.proxies.map((p: any) => p.name);
    expect(new Set(names).size).toBe(names.length);

    // VLESS and Trojan proxies exist and carry special password verbatim
    const trojanProxy = doc.proxies.find((p: any) => p.type === 'trojan' && !p['dialer-proxy']);
    expect(trojanProxy.password).toBe('My:Quoted"Trojan#Pass');

    // Chain proxy references dialer-proxy: Auto and appears first in Select group
    const chainProxy = doc.proxies.find((p: any) => p.name === 'Chain Exit');
    expect(chainProxy).toBeDefined();
    expect(chainProxy['dialer-proxy']).toBe('Auto');

    const selectGroup = doc['proxy-groups'].find((g: any) => g.name === 'Select');
    const autoGroup = doc['proxy-groups'].find((g: any) => g.name === 'Auto');
    expect(selectGroup.proxies[0]).toBe('Chain Exit');
    expect(selectGroup.proxies).toContain('Auto');
    expect(selectGroup.proxies).toContain('DIRECT');
    expect(autoGroup.type).toBe('url-test');
    expect(autoGroup.proxies.length).toBe(4); // 2 protocols * 2 ports

    // Rules
    expect(doc.rules).toContain('AND,((NETWORK,UDP),(DST-PORT,443)),REJECT');
    expect(doc.rules).toContain('GEOSITE,ir,DIRECT');
    expect(doc.rules[doc.rules.length - 1]).toBe('MATCH,Select');
  });

  it('generates valid Clash WARP YAML with amnezia-wg-option and WoW dialer-proxy', () => {
    const settings = createDefaultSettings();
    expect(() => generateClashWarpYaml(settings)).toThrow(/primary account/i);

    settings.warp.primaryAccount = createMockWarpAccount();
    settings.warp.endpoints = ['162.159.192.1:2408', '[2606:4700:d0::a29f:c001]:2408'];
    settings.warp.wowEnabled = true;
    settings.warp.secondaryAccount = createMockWarpAccount({
      id: 'warp-sec',
      ipv4: '172.16.0.9',
      reserved: [1, 2, 3],
    });
    settings.warp.pro = {
      enabled: true,
      jc: 5,
      jmin: 50,
      jmax: 100,
      s1: 15,
      s2: 20,
      h1: 101,
      h2: 202,
      h3: 303,
      h4: 404,
    };

    const yamlWithPro = generateClashWarpYaml(settings);
    const doc = yaml.load(yamlWithPro) as Record<string, any>;

    expect(doc.proxies).toHaveLength(3); // 2 primary endpoints + 1 WoW
    const primaryWg = doc.proxies[0];
    expect(primaryWg.type).toBe('wireguard');
    expect(primaryWg.reserved).toEqual([12, 34, 56]);
    expect(primaryWg['amnezia-wg-option']).toEqual({
      jc: 5,
      jmin: 50,
      jmax: 100,
      s1: 15,
      s2: 20,
      h1: 101,
      h2: 202,
      h3: 303,
      h4: 404,
    });

    const wowWg = doc.proxies.find((p: any) => p.name === 'WARP-on-WARP');
    expect(wowWg).toBeDefined();
    expect(wowWg['dialer-proxy']).toBe('Auto');
    expect(wowWg.reserved).toEqual([1, 2, 3]);

    // When WARP Pro disabled, amnezia-wg-option is omitted
    settings.warp.pro.enabled = false;
    const docNoPro = yaml.load(generateClashWarpYaml(settings)) as Record<string, any>;
    expect(docNoPro.proxies[0]['amnezia-wg-option']).toBeUndefined();
  });

  it('applies Anti-Sanction in direct-dns mode (nameserver-policy + DOMAIN-SUFFIX,...,DIRECT) across Clash and Clash WARP', () => {
    const settings = createDefaultSettings();
    settings.cleanIPs = ['104.16.132.229'];
    settings.tlsPorts = [443];
    settings.antiSanction = {
      enabled: true,
      mode: 'direct-dns',
      dns: 'https://dns.403.online/dns-query',
      useBuiltInDomains: false,
      customDomains: ['docker.io', 'gitlab.com'],
    };

    const doc = yaml.load(generateClashYaml(settings, 'worker.example.com')) as Record<string, any>;
    expect(doc.dns['nameserver-policy']).toEqual({
      '+.docker.io': ['https://dns.403.online/dns-query'],
      '+.gitlab.com': ['https://dns.403.online/dns-query'],
    });
    expect(doc.rules).toContain('DOMAIN-SUFFIX,docker.io,DIRECT');
    expect(doc.rules).toContain('DOMAIN-SUFFIX,gitlab.com,DIRECT');

    // Clash WARP also receives nameserver-policy and DIRECT rules
    settings.warp.primaryAccount = createMockWarpAccount();
    const warpDoc = yaml.load(generateClashWarpYaml(settings)) as Record<string, any>;
    expect(warpDoc.dns['nameserver-policy']['+.docker.io']).toEqual([
      'https://dns.403.online/dns-query',
    ]);
    expect(warpDoc.rules).toContain('DOMAIN-SUFFIX,docker.io,DIRECT');
  });

  it('applies Anti-Sanction in proxy mode (DOMAIN-SUFFIX,...,Select without nameserver-policy)', () => {
    const settings = createDefaultSettings();
    settings.cleanIPs = ['104.16.132.229'];
    settings.tlsPorts = [443];
    settings.antiSanction = {
      enabled: true,
      mode: 'proxy',
      dns: 'https://free.shecan.ir/dns-query',
      useBuiltInDomains: false,
      customDomains: ['docker.io', 'openai.com'],
    };

    const doc = yaml.load(generateClashYaml(settings, 'worker.example.com')) as Record<string, any>;
    expect(doc.dns['nameserver-policy']).toBeUndefined();
    expect(doc.rules).toContain('DOMAIN-SUFFIX,docker.io,Select');
    expect(doc.rules).toContain('DOMAIN-SUFFIX,openai.com,Select');
  });
});
