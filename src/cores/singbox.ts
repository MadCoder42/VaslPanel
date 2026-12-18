import { parseHostPort } from '../outbound/dialer';
import { getEffectiveSanctionDomains } from '../shared/defaults';
import type { ChainProxyParsed, PanelSettings, WarpAccount } from '../shared/types';
import { parseChainProxyUri } from './chain-parser';
import {
  buildNodeEndpoints,
  DEFAULT_WS_USER_AGENT,
  getWsAlpn,
  type GeneratedNodeEndpoint,
} from './uri';

interface SingboxRuleSet {
  tag: string;
  type: 'remote';
  format: 'binary';
  url: string;
  download_detour: string;
}

const RULE_SET_URLS: Record<string, string> = {
  'geosite-ir': 'https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-ir.srs',
  'geoip-ir': 'https://raw.githubusercontent.com/SagerNet/sing-geoip/rule-set/geoip-ir.srs',
  'geosite-cn': 'https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-cn.srs',
  'geoip-cn': 'https://raw.githubusercontent.com/SagerNet/sing-geoip/rule-set/geoip-cn.srs',
  'geosite-ru': 'https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-ru.srs',
  'geoip-ru': 'https://raw.githubusercontent.com/SagerNet/sing-geoip/rule-set/geoip-ru.srs',
  'geosite-ads':
    'https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-category-ads-all.srs',
  'geosite-malware':
    'https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-malware.srs',
  'geosite-phishing':
    'https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-phishing.srs',
  'geosite-porn':
    'https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-category-porn.srs',
};

function buildSingboxDnsAndRoute(
  settings: PanelSettings,
  finalOutbound: string,
): { dns: Record<string, unknown>; route: Record<string, unknown> } {
  const r = settings.routing;
  const usedRuleSets = new Set<string>();
  const routeRules: Record<string, unknown>[] = [
    { protocol: 'dns', outbound: 'dns-out' },
  ];

  if (r.blockQuic) {
    routeRules.push({ protocol: 'quic', outbound: 'block' });
  }

  if (r.customBlockDomains.length > 0) {
    routeRules.push({ domain_suffix: r.customBlockDomains, outbound: 'block' });
  }
  if (r.customBlockIPs.length > 0) {
    routeRules.push({ ip_cidr: r.customBlockIPs, outbound: 'block' });
  }

  if (r.customBypassDomains.length > 0) {
    routeRules.push({ domain_suffix: r.customBypassDomains, outbound: 'direct' });
  }
  if (r.customBypassIPs.length > 0) {
    routeRules.push({ ip_cidr: r.customBypassIPs, outbound: 'direct' });
  }

  if (r.customProxyDomains.length > 0) {
    routeRules.push({ domain_suffix: r.customProxyDomains, outbound: finalOutbound });
  }
  if (r.customProxyIPs.length > 0) {
    routeRules.push({ ip_cidr: r.customProxyIPs, outbound: finalOutbound });
  }

  const sanctionDomains = getEffectiveSanctionDomains(settings);
  if (sanctionDomains.length > 0) {
    routeRules.push({
      domain_suffix: sanctionDomains,
      outbound: settings.antiSanction.mode === 'direct-dns' ? 'direct' : finalOutbound,
    });
  }

  const blockSets: string[] = [];
  if (r.blockAds) blockSets.push('geosite-ads');
  if (r.blockMalware) blockSets.push('geosite-malware');
  if (r.blockPhishing) blockSets.push('geosite-phishing');
  if (r.blockPorn) blockSets.push('geosite-porn');
  if (blockSets.length > 0) {
    blockSets.forEach((s) => usedRuleSets.add(s));
    routeRules.push({ rule_set: blockSets, outbound: 'block' });
  }

  if (r.bypassLan) {
    routeRules.push({ ip_is_private: true, outbound: 'direct' });
  }

  const directSets: string[] = [];
  if (r.bypassIran) directSets.push('geosite-ir', 'geoip-ir');
  if (r.bypassChina) directSets.push('geosite-cn', 'geoip-cn');
  if (r.bypassRussia) directSets.push('geosite-ru', 'geoip-ru');
  if (directSets.length > 0) {
    directSets.forEach((s) => usedRuleSets.add(s));
    routeRules.push({ rule_set: directSets, outbound: 'direct' });
  }

  const ruleSetList: SingboxRuleSet[] = Array.from(usedRuleSets).map((tag) => ({
    tag,
    type: 'remote',
    format: 'binary',
    url: RULE_SET_URLS[tag],
    download_detour: finalOutbound,
  }));

  const dnsServers: Record<string, unknown>[] = [
    {
      tag: 'remote-dns',
      address: settings.dns.remoteDns,
      detour: finalOutbound,
    },
    {
      tag: 'local-dns',
      address: settings.dns.localDns,
      detour: 'direct',
    },
  ];

  const dnsRules: Record<string, unknown>[] = [];

  if (
    settings.antiSanction.enabled &&
    settings.antiSanction.mode === 'direct-dns' &&
    sanctionDomains.length > 0 &&
    settings.antiSanction.dns.trim()
  ) {
    dnsServers.push({
      tag: 'anti-sanction-dns',
      address: settings.antiSanction.dns.trim(),
      detour: 'direct',
    });
    dnsRules.push({
      domain_suffix: sanctionDomains,
      server: 'anti-sanction-dns',
    });
  }

  dnsRules.push({ outbound: 'any', server: 'local-dns' });

  const directDnsSets = directSets.filter((s) => s.startsWith('geosite-'));
  if (directDnsSets.length > 0) {
    dnsRules.push({ rule_set: directDnsSets, server: 'local-dns' });
  }

  if (settings.dns.fakeDns) {
    dnsServers.push({
      tag: 'fake-dns',
      address: 'fakeip',
    });
    dnsRules.push({
      query_type: ['A', 'AAAA'],
      server: 'fake-dns',
    });
  }

  const dns: Record<string, unknown> = {
    servers: dnsServers,
    rules: dnsRules,
    final: 'remote-dns',
    strategy: 'prefer_ipv4',
  };

  if (settings.dns.fakeDns) {
    dns.fakeip = {
      enabled: true,
      inet4_range: '198.18.0.0/15',
      inet6_range: 'fc00::/18',
    };
  }

  const route: Record<string, unknown> = {
    auto_detect_interface: true,
    final: finalOutbound,
    rules: routeRules,
    ...(ruleSetList.length > 0 ? { rule_set: ruleSetList } : {}),
  };

  return { dns, route };
}

function buildSingboxProxyOutbound(
  node: GeneratedNodeEndpoint,
  settings: PanelSettings,
): Record<string, unknown> {
  const outbound: Record<string, unknown> = {
    type: node.protocol,
    tag: node.label,
    server: node.address,
    server_port: node.port,
    ...(node.protocol === 'vless'
      ? { uuid: settings.uuid, packet_encoding: '', network: 'tcp' }
      : { password: settings.trojanPassword, network: 'tcp' }),
    transport: {
      type: 'ws',
      path: node.wsPath,
      headers: {
        Host: node.host,
      },
      ...(settings.earlyData > 0
        ? {
            max_early_data: settings.earlyData,
            early_data_header_name: 'Sec-WebSocket-Protocol',
          }
        : {}),
    },
  };

  if (node.tls) {
    const tls: Record<string, unknown> = {
      enabled: true,
      server_name: node.sni,
      ...(settings.fragment.enabled ? { record_fragment: true } : {}),
      insecure: settings.allowInsecure,
      alpn: getWsAlpn(settings.alpn),
      utls: {
        enabled: true,
        fingerprint: settings.fingerprint,
      },
    };
    if (settings.echEnabled && settings.echConfig) {
      tls.ech = {
        enabled: true,
        pq_signature_schemes_enabled: false,
        dynamic_record_sizing_disabled: false,
        config: [settings.echConfig],
      };
    }
    outbound.tls = tls;
  }

  if (settings.mux.enabled) {
    outbound.multiplex = {
      enabled: true,
      protocol: 'h2mux',
      max_connections: settings.mux.concurrency,
    };
  }

  return outbound;
}

function buildSingboxChainOutbound(
  chain: ChainProxyParsed,
  detourTag: string,
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    type: chain.protocol,
    tag: 'chain',
    server: chain.address,
    server_port: chain.port,
    detour: detourTag,
  };

  if (chain.protocol === 'vless') {
    base.uuid = chain.uuid || '';
    if (chain.flow) base.flow = chain.flow;
  } else if (chain.protocol === 'trojan') {
    base.password = chain.password || '';
  } else if (chain.protocol === 'shadowsocks') {
    base.method = chain.method || 'aes-256-gcm';
    base.password = chain.password || '';
  } else if (chain.protocol === 'socks' || chain.protocol === 'http') {
    if (chain.username) base.username = chain.username;
    if (chain.password) base.password = chain.password;
  }

  if (chain.protocol === 'vless' || chain.protocol === 'trojan') {
    if (chain.network === 'ws') {
      base.transport = {
        type: 'ws',
        path: chain.path || '/',
        headers: chain.host ? { Host: chain.host } : undefined,
      };
    }
    if (chain.security === 'tls' || chain.security === 'reality') {
      base.tls = {
        enabled: true,
        server_name: chain.sni || chain.host || chain.address,
        utls: {
          enabled: true,
          fingerprint: chain.fingerprint || 'chrome',
        },
        ...(chain.alpn ? { alpn: chain.alpn } : {}),
        ...(chain.security === 'reality'
          ? {
              reality: {
                enabled: true,
                public_key: chain.publicKey || '',
                short_id: chain.shortId || '',
              },
            }
          : {}),
      };
    }
  }

  return base;
}

export function generateSingboxConfig(
  settings: PanelSettings,
  host: string,
): Record<string, unknown> {
  const endpoints = buildNodeEndpoints(settings, host);
  const proxyOutbounds = endpoints.map((n) => buildSingboxProxyOutbound(n, settings));
  const nodeTags = endpoints.map((n) => n.label);
  const chain = parseChainProxyUri(settings.chainProxyUri);

  const selectorMembers = chain ? ['chain', 'auto', ...nodeTags, 'direct'] : ['auto', ...nodeTags, 'direct'];
  const finalTag = 'proxy';

  const outbounds: Record<string, unknown>[] = [
    {
      type: 'selector',
      tag: 'proxy',
      outbounds: selectorMembers,
      default: chain ? 'chain' : 'auto',
    },
    {
      type: 'urltest',
      tag: 'auto',
      outbounds: nodeTags,
      url: 'https://www.gstatic.com/generate_204',
      interval: '3m',
      tolerance: 50,
    },
    ...proxyOutbounds,
  ];

  if (chain) {
    outbounds.push(buildSingboxChainOutbound(chain, 'auto'));
  }

  outbounds.push(
    { type: 'direct', tag: 'direct' },
    { type: 'block', tag: 'block' },
    { type: 'dns', tag: 'dns-out' },
  );

  const { dns, route } = buildSingboxDnsAndRoute(settings, finalTag);

  return {
    log: {
      level: 'warn',
      timestamp: true,
    },
    dns,
    inbounds: [
      {
        type: 'mixed',
        tag: 'mixed-in',
        listen: '127.0.0.1',
        listen_port: 2080,
        sniff: true,
      },
    ],
    outbounds,
    route,
  };
}

function buildSingboxWireGuardOutbound(
  tag: string,
  account: WarpAccount,
  endpoint: string,
  detour?: string,
): Record<string, unknown> {
  const { host, port } = parseHostPort(endpoint, 2408);
  const outbound: Record<string, unknown> = {
    type: 'wireguard',
    tag,
    server: host,
    server_port: port,
    local_address: [`${account.ipv4.replace(/\/\d+$/, '')}/32`, `${account.ipv6.replace(/\/\d+$/, '')}/128`],
    private_key: account.privateKey,
    peer_public_key: account.peerPublicKey,
    reserved: account.reserved,
    mtu: account.mtu,
  };
  if (detour) {
    outbound.detour = detour;
  }
  return outbound;
}

export function generateSingboxWarpConfig(settings: PanelSettings): Record<string, unknown> {
  const primary = settings.warp.primaryAccount;
  if (!primary) {
    throw new Error('WARP primary account is not configured. Generate a WARP account first.');
  }

  const endpoints =
    settings.warp.endpoints.length > 0 ? settings.warp.endpoints : ['162.159.192.1:2408'];

  const warpOutbounds: Record<string, unknown>[] = [];
  const warpTags: string[] = [];

  endpoints.forEach((ep, idx) => {
    const tag = `WARP-${idx + 1} (${ep})`;
    warpTags.push(tag);
    warpOutbounds.push(buildSingboxWireGuardOutbound(tag, primary, ep));
  });

  const hasWow = Boolean(settings.warp.wowEnabled && settings.warp.secondaryAccount);
  if (hasWow && settings.warp.secondaryAccount) {
    const secEp = endpoints[1] || endpoints[0];
    warpOutbounds.push(
      buildSingboxWireGuardOutbound(
        'WARP-WoW',
        settings.warp.secondaryAccount,
        secEp,
        'warp-auto',
      ),
    );
  }

  const selectorMembers = hasWow
    ? ['WARP-WoW', 'warp-auto', ...warpTags, 'direct']
    : ['warp-auto', ...warpTags, 'direct'];

  const outbounds: Record<string, unknown>[] = [
    {
      type: 'selector',
      tag: 'proxy',
      outbounds: selectorMembers,
      default: hasWow ? 'WARP-WoW' : 'warp-auto',
    },
    {
      type: 'urltest',
      tag: 'warp-auto',
      outbounds: warpTags,
      url: 'https://www.gstatic.com/generate_204',
      interval: '3m',
      tolerance: 50,
    },
    ...warpOutbounds,
    { type: 'direct', tag: 'direct' },
    { type: 'block', tag: 'block' },
    { type: 'dns', tag: 'dns-out' },
  ];

  const { dns, route } = buildSingboxDnsAndRoute(settings, 'proxy');

  return {
    log: {
      level: 'warn',
      timestamp: true,
    },
    dns,
    inbounds: [
      {
        type: 'mixed',
        tag: 'mixed-in',
        listen: '127.0.0.1',
        listen_port: 2080,
        sniff: true,
      },
    ],
    outbounds,
    route,
  };
}
