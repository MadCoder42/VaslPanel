import { parseHostPort } from '../outbound/dialer';
import { getEffectiveSanctionDomains } from '../shared/defaults';
import type { ChainProxyParsed, PanelSettings, WarpAccount } from '../shared/types';
import { parseChainProxyUri } from './chain-parser';
import { buildNodeEndpoints, DEFAULT_WS_USER_AGENT, getWsAlpn } from './uri';

const YAML_NEEDS_QUOTE =
  /^(?:true|false|yes|no|on|off|null|~|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|0x[0-9a-fA-F]+)$|^[\s\-?:,\[\]{}#&*!|>'"%@`]|[:#\s]$|[\r\n\t]|:\s/;

function yamlScalar(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
  const str = String(value);
  if (str === '' || YAML_NEEDS_QUOTE.test(str) || str.includes('"') || str.includes("'")) {
    return JSON.stringify(str);
  }
  return str;
}

function toYaml(value: unknown, indent = 0): string {
  const pad = ' '.repeat(indent);

  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string'
  ) {
    return yamlScalar(value);
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    // Compact inline array for short primitive lists (e.g., reserved bytes)
    if (
      value.every((v) => typeof v === 'number') &&
      value.length <= 6
    ) {
      return `[${value.join(', ')}]`;
    }
    return value
      .map((item) => {
        if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
          const entries = Object.entries(item as Record<string, unknown>).filter(
            ([, v]) => v !== undefined,
          );
          if (entries.length === 0) return `${pad}- {}`;
          const [firstKey, firstVal] = entries[0];
          const firstLine = formatKeyValue(firstKey, firstVal, indent + 2);
          const restLines = entries
            .slice(1)
            .map(([k, v]) => `${' '.repeat(indent + 2)}${formatKeyValue(k, v, indent + 2)}`);
          return [`${pad}- ${firstLine}`, ...restLines].join('\n');
        }
        return `${pad}- ${toYaml(item, indent + 2)}`;
      })
      .join('\n');
  }

  const entries = Object.entries(value as Record<string, unknown>).filter(
    ([, v]) => v !== undefined,
  );
  if (entries.length === 0) return '{}';

  return entries
    .map(([k, v]) => `${pad}${formatKeyValue(k, v, indent)}`)
    .join('\n');
}

function formatKeyValue(key: string, value: unknown, indent: number): string {
  const safeKey = /^[a-zA-Z0-9_-]+$/.test(key) ? key : JSON.stringify(key);

  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string'
  ) {
    return `${safeKey}: ${yamlScalar(value)}`;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return `${safeKey}: []`;
    if (value.every((v) => typeof v === 'number') && value.length <= 6) {
      return `${safeKey}: [${value.join(', ')}]`;
    }
    return `${safeKey}:\n${toYaml(value, indent + 2)}`;
  }

  const entries = Object.entries(value as Record<string, unknown>).filter(
    ([, v]) => v !== undefined,
  );
  if (entries.length === 0) return `${safeKey}: {}`;
  return `${safeKey}:\n${toYaml(value, indent + 2)}`;
}

function makeUniqueName(base: string, used: Set<string>): string {
  let candidate = base;
  let counter = 2;
  while (used.has(candidate)) {
    candidate = `${base} #${counter++}`;
  }
  used.add(candidate);
  return candidate;
}

function buildClashDns(settings: PanelSettings): Record<string, unknown> {
  const dns: Record<string, unknown> = {
    enable: true,
    ipv6: true,
    'enhanced-mode': settings.dns.fakeDns ? 'fake-ip' : 'redir-host',
    'fake-ip-range': '198.18.0.1/16',
    'default-nameserver': [settings.dns.localDns, '1.1.1.1'],
    nameserver: [settings.dns.remoteDns, settings.dns.localDns],
    fallback: [settings.dns.remoteDns, 'https://1.1.1.1/dns-query'],
  };

  const sanctionDomains = getEffectiveSanctionDomains(settings);
  if (
    settings.antiSanction.enabled &&
    settings.antiSanction.mode === 'direct-dns' &&
    sanctionDomains.length > 0 &&
    settings.antiSanction.dns.trim()
  ) {
    const policy: Record<string, string[]> = {};
    const server = settings.antiSanction.dns.trim();
    for (const domain of sanctionDomains) {
      policy[`+.${domain}`] = [server];
    }
    dns['nameserver-policy'] = policy;
  }

  return dns;
}

function buildClashRules(settings: PanelSettings, proxyGroupName: string): string[] {
  const r = settings.routing;
  const rules: string[] = [];

  if (r.blockQuic) {
    rules.push('AND,((NETWORK,UDP),(DST-PORT,443)),REJECT');
  }

  for (const d of r.customBlockDomains) {
    rules.push(`DOMAIN-SUFFIX,${d},REJECT`);
  }
  for (const ip of r.customBlockIPs) {
    rules.push(`IP-CIDR,${ip.includes('/') ? ip : `${ip}/32`},REJECT,no-resolve`);
  }

  for (const d of r.customBypassDomains) {
    rules.push(`DOMAIN-SUFFIX,${d},DIRECT`);
  }
  for (const ip of r.customBypassIPs) {
    rules.push(`IP-CIDR,${ip.includes('/') ? ip : `${ip}/32`},DIRECT,no-resolve`);
  }

  for (const d of r.customProxyDomains) {
    rules.push(`DOMAIN-SUFFIX,${d},${proxyGroupName}`);
  }
  for (const ip of r.customProxyIPs) {
    rules.push(`IP-CIDR,${ip.includes('/') ? ip : `${ip}/32`},${proxyGroupName},no-resolve`);
  }

  const sanctionDomains = getEffectiveSanctionDomains(settings);
  if (sanctionDomains.length > 0) {
    const target = settings.antiSanction.mode === 'direct-dns' ? 'DIRECT' : proxyGroupName;
    for (const domain of sanctionDomains) {
      rules.push(`DOMAIN-SUFFIX,${domain},${target}`);
    }
  }

  if (r.blockAds) rules.push('GEOSITE,category-ads-all,REJECT');
  if (r.blockMalware) rules.push('GEOSITE,malware,REJECT');
  if (r.blockPhishing) rules.push('GEOSITE,phishing,REJECT');
  if (r.blockPorn) rules.push('GEOSITE,category-porn,REJECT');

  if (r.bypassLan) rules.push('GEOIP,PRIVATE,DIRECT,no-resolve');
  if (r.bypassIran) {
    rules.push('GEOSITE,ir,DIRECT');
    rules.push('GEOIP,IR,DIRECT,no-resolve');
  }
  if (r.bypassChina) {
    rules.push('GEOSITE,cn,DIRECT');
    rules.push('GEOIP,CN,DIRECT,no-resolve');
  }
  if (r.bypassRussia) {
    rules.push('GEOSITE,ru,DIRECT');
    rules.push('GEOIP,RU,DIRECT,no-resolve');
  }

  rules.push(`MATCH,${proxyGroupName}`);
  return rules;
}

function buildClashChainProxy(
  chain: ChainProxyParsed,
  name: string,
  dialerProxy: string,
): Record<string, unknown> {
  if (chain.protocol === 'vless') {
    return {
      name,
      type: 'vless',
      server: chain.address,
      port: chain.port,
      uuid: chain.uuid || '',
      udp: true,
      tls: chain.security === 'tls' || chain.security === 'reality',
      servername: chain.sni || chain.host || chain.address,
      'client-fingerprint': chain.fingerprint || 'chrome',
      network: chain.network || 'tcp',
      ...(chain.flow ? { flow: chain.flow } : {}),
      ...(chain.network === 'ws'
        ? {
            'ws-opts': {
              path: chain.path || '/',
              headers: chain.host ? { Host: chain.host } : undefined,
            },
          }
        : {}),
      ...(chain.security === 'reality'
        ? {
            'reality-opts': {
              'public-key': chain.publicKey || '',
              'short-id': chain.shortId || '',
            },
          }
        : {}),
      'dialer-proxy': dialerProxy,
    };
  }

  if (chain.protocol === 'trojan') {
    return {
      name,
      type: 'trojan',
      server: chain.address,
      port: chain.port,
      password: chain.password || '',
      udp: true,
      sni: chain.sni || chain.host || chain.address,
      'client-fingerprint': chain.fingerprint || 'chrome',
      network: chain.network || 'tcp',
      ...(chain.network === 'ws'
        ? {
            'ws-opts': {
              path: chain.path || '/',
              headers: chain.host ? { Host: chain.host } : undefined,
            },
          }
        : {}),
      'dialer-proxy': dialerProxy,
    };
  }

  if (chain.protocol === 'shadowsocks') {
    return {
      name,
      type: 'ss',
      server: chain.address,
      port: chain.port,
      cipher: chain.method || 'aes-256-gcm',
      password: chain.password || '',
      udp: true,
      'dialer-proxy': dialerProxy,
    };
  }

  return {
    name,
    type: chain.protocol === 'socks' ? 'socks5' : 'http',
    server: chain.address,
    port: chain.port,
    ...(chain.username ? { username: chain.username } : {}),
    ...(chain.password ? { password: chain.password } : {}),
    udp: true,
    'dialer-proxy': dialerProxy,
  };
}

export function generateClashYaml(settings: PanelSettings, host: string): string {
  const endpoints = buildNodeEndpoints(settings, host);
  const usedNames = new Set<string>(['Select', 'Auto', 'DIRECT', 'REJECT']);
  const proxies: Record<string, unknown>[] = [];
  const proxyNames: string[] = [];

  for (const node of endpoints) {
    const name = makeUniqueName(node.label, usedNames);
    proxyNames.push(name);

    const wsOpts: Record<string, unknown> = {
      path: node.wsPath,
      headers: {
        Host: node.host,
      },
    };
    if (settings.earlyData > 0) {
      wsOpts['max-early-data'] = settings.earlyData;
      wsOpts['early-data-header-name'] = 'Sec-WebSocket-Protocol';
    }

    if (node.protocol === 'vless') {
      proxies.push({
        name,
        type: 'vless',
        server: node.address,
        port: node.port,
        uuid: settings.uuid,
        udp: true,
        tls: node.tls,
        servername: node.sni,
        'skip-cert-verify': settings.allowInsecure,
        'client-fingerprint': settings.fingerprint,
        alpn: getWsAlpn(settings.alpn),
        network: 'ws',
        'ws-opts': wsOpts,
      });
    } else {
      proxies.push({
        name,
        type: 'trojan',
        server: node.address,
        port: node.port,
        password: settings.trojanPassword,
        udp: true,
        sni: node.sni,
        'skip-cert-verify': settings.allowInsecure,
        'client-fingerprint': settings.fingerprint,
        alpn: getWsAlpn(settings.alpn),
        network: 'ws',
        'ws-opts': wsOpts,
      });
    }
  }

  const chain = parseChainProxyUri(settings.chainProxyUri);
  let chainName: string | null = null;
  if (chain) {
    chainName = makeUniqueName(chain.remark || 'Chain Proxy', usedNames);
    proxies.push(buildClashChainProxy(chain, chainName, 'Auto'));
  }

  const selectProxies = chainName
    ? [chainName, 'Auto', ...proxyNames, 'DIRECT']
    : ['Auto', ...proxyNames, 'DIRECT'];

  const doc: Record<string, unknown> = {
    'mixed-port': 7890,
    'allow-lan': false,
    mode: 'rule',
    'log-level': 'warning',
    ipv6: true,
    dns: buildClashDns(settings),
    proxies,
    'proxy-groups': [
      {
        name: 'Select',
        type: 'select',
        proxies: selectProxies,
      },
      {
        name: 'Auto',
        type: 'url-test',
        proxies: proxyNames,
        url: 'https://www.gstatic.com/generate_204',
        interval: 300,
        tolerance: 50,
      },
    ],
    rules: buildClashRules(settings, 'Select'),
  };

  return `${toYaml(doc)}\n`;
}

function buildClashWireGuardProxy(
  name: string,
  account: WarpAccount,
  endpoint: string,
  settings: PanelSettings,
  dialerProxy?: string,
): Record<string, unknown> {
  const { host, port } = parseHostPort(endpoint, 2408);
  const proxy: Record<string, unknown> = {
    name,
    type: 'wireguard',
    server: host,
    port,
    ip: account.ipv4.replace(/\/\d+$/, ''),
    ipv6: account.ipv6.replace(/\/\d+$/, ''),
    'private-key': account.privateKey,
    'public-key': account.peerPublicKey,
    reserved: account.reserved,
    mtu: account.mtu,
    udp: true,
    'remote-dns-resolve': true,
    dns: ['1.1.1.1', '8.8.8.8'],
  };

  if (settings.warp.pro.enabled) {
    proxy['amnezia-wg-option'] = {
      jc: settings.warp.pro.jc,
      jmin: settings.warp.pro.jmin,
      jmax: settings.warp.pro.jmax,
      s1: settings.warp.pro.s1,
      s2: settings.warp.pro.s2,
      h1: settings.warp.pro.h1,
      h2: settings.warp.pro.h2,
      h3: settings.warp.pro.h3,
      h4: settings.warp.pro.h4,
    };
  }

  if (dialerProxy) {
    proxy['dialer-proxy'] = dialerProxy;
  }

  return proxy;
}

export function generateClashWarpYaml(settings: PanelSettings): string {
  const primary = settings.warp.primaryAccount;
  if (!primary) {
    throw new Error('WARP primary account is not configured. Generate a WARP account first.');
  }

  const endpoints =
    settings.warp.endpoints.length > 0 ? settings.warp.endpoints : ['162.159.192.1:2408'];
  const usedNames = new Set<string>(['Select', 'Auto', 'DIRECT', 'REJECT']);
  const proxies: Record<string, unknown>[] = [];
  const warpNames: string[] = [];

  for (let i = 0; i < endpoints.length; i++) {
    const ep = endpoints[i];
    const name = makeUniqueName(`WARP ${i + 1} (${ep})`, usedNames);
    warpNames.push(name);
    proxies.push(buildClashWireGuardProxy(name, primary, ep, settings));
  }

  let wowName: string | null = null;
  if (settings.warp.wowEnabled && settings.warp.secondaryAccount) {
    wowName = makeUniqueName('WARP-on-WARP', usedNames);
    const secEp = endpoints[1] || endpoints[0];
    proxies.push(
      buildClashWireGuardProxy(wowName, settings.warp.secondaryAccount, secEp, settings, 'Auto'),
    );
  }

  const selectProxies = wowName
    ? [wowName, 'Auto', ...warpNames, 'DIRECT']
    : ['Auto', ...warpNames, 'DIRECT'];

  const doc: Record<string, unknown> = {
    'mixed-port': 7890,
    'allow-lan': false,
    mode: 'rule',
    'log-level': 'warning',
    ipv6: true,
    dns: buildClashDns(settings),
    proxies,
    'proxy-groups': [
      {
        name: 'Select',
        type: 'select',
        proxies: selectProxies,
      },
      {
        name: 'Auto',
        type: 'url-test',
        proxies: warpNames,
        url: 'https://www.gstatic.com/generate_204',
        interval: 300,
        tolerance: 50,
      },
    ],
    rules: buildClashRules(settings, 'Select'),
  };

  return `${toYaml(doc)}\n`;
}
