import { parseHostPort } from '../outbound/dialer';
import {
  PSIPHON_AETHER_PORT,
  PSIPHON_CDN_SETS,
  PSIPHON_MODES,
  PSIPHON_SECONDARY_SOCKS_PORT,
} from '../shared/constants';
import { getEffectiveSanctionDomains } from '../shared/defaults';
import type {
  ChainProxyParsed,
  PanelSettings,
  PsiphonChainDirection,
  PsiphonConfig,
  WarpAccount,
  XrayRoutingProfile,
} from '../shared/types';
import {
  isValidCipherSuites,
  isValidDomain,
  isValidIPv4,
  isValidIPv6,
  normalizeCipherSuites,
  parseFinalMaskJson,
} from '../shared/validators';
import { parseChainProxyUri } from './chain-parser';
import {
  buildNodeEndpoints,
  DEFAULT_WS_USER_AGENT,
  getWsAlpn,
  type GeneratedNodeEndpoint,
} from './uri';

interface XrayAntiDpiRuntime {
  remarkSuffix: string;
  useFragment: boolean;
  useNoise: boolean;
  fingerprint: string;
  cipherSuites?: string;
  finalmask?: Record<string, unknown>;
  dialMode?: string;
  psiphonDirection?: PsiphonChainDirection;
  aetherCommand?: string;
}

export function buildPattngPsiphonCommand(psiphon: PsiphonConfig): string {
  const mode = PSIPHON_MODES.includes(psiphon.mode) ? psiphon.mode : 'auto';
  const args: string[] = [
    'aether',
    '--bind',
    `127.0.0.1:${PSIPHON_AETHER_PORT}`,
    '--psiphon-only',
    '--psiphon-mode',
    mode,
  ];

  if (mode !== 'direct') {
    const rawIps = psiphon.cdnIps ?? '';
    const cleanIps = Array.from(
      new Set(
        rawIps
          .split(',')
          .map((ip) => ip.trim())
          .filter(
            (ip) =>
              Boolean(ip) &&
              !ip.startsWith('-') &&
              !/[\s"'`]/.test(ip) &&
              (isValidIPv4(ip) || isValidIPv6(ip)),
          ),
      ),
    );

    if (cleanIps.length > 0) {
      args.push('--psiphon-cdn-ips', cleanIps.join(','));

      const cleanSni = (psiphon.cdnSni ?? '').trim();
      if (
        cleanSni &&
        !cleanSni.startsWith('-') &&
        !/[\s"'`]/.test(cleanSni) &&
        isValidDomain(cleanSni)
      ) {
        args.push('--psiphon-cdn-sni', cleanSni);
      }
    }

    const selectedSets = new Set<string>(Array.isArray(psiphon.cdnSets) ? psiphon.cdnSets : []);
    const orderedCdnSets = PSIPHON_CDN_SETS.map((item) => item.id).filter((id) =>
      selectedSets.has(id),
    );
    if (orderedCdnSets.length > 0) {
      args.push('--psiphon-cdn-sets', orderedCdnSets.join(','));
    }
  }

  const region = (psiphon.region ?? '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(region)) {
    args.push('--psiphon-region', region);
  }

  if (psiphon.tactics === 'off') {
    args.push('--psiphon-tactics', '0');
  } else if (psiphon.tactics === 'on') {
    args.push('--psiphon-tactics', '1');
  }

  if (psiphon.useBundledList !== false) {
    args.push('--psiphon-server-entries', 'shipped-list');
  }

  const direction: PsiphonChainDirection =
    psiphon.chainDirection === 'psiphon-to-worker' ? 'psiphon-to-worker' : 'worker-to-psiphon';
  if (direction === 'worker-to-psiphon') {
    args.push('--upstream', `socks5://127.0.0.1:${PSIPHON_SECONDARY_SOCKS_PORT}`);
  }

  return args.join(' ');
}

function buildPsiphonOutbound(): Record<string, unknown> {
  return {
    tag: 'psiphon',
    protocol: 'socks',
    settings: {
      address: '127.0.0.1',
      port: PSIPHON_AETHER_PORT,
    },
  };
}

const DOH_BOOTSTRAP_HOSTS: Record<string, string[]> = {
  'dns.google': ['8.8.8.8', '8.8.4.4'],
  'cloudflare-dns.com': ['1.1.1.1', '1.0.0.1'],
  '1dot1dot1dot1.cloudflare-dns.com': ['1.1.1.1', '1.0.0.1'],
  'dns.quad9.net': ['9.9.9.9', '149.112.112.112'],
};

function extractDnsServerHost(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withoutScheme = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  const authority = withoutScheme.split(/[/?#]/)[0]?.trim() || '';
  if (!authority) return null;
  if (authority.startsWith('[')) {
    const closeIdx = authority.indexOf(']');
    return closeIdx > 1 ? authority.slice(1, closeIdx) : null;
  }
  const firstColon = authority.indexOf(':');
  const lastColon = authority.lastIndexOf(':');
  if (firstColon !== -1 && firstColon !== lastColon) {
    return authority;
  }
  return firstColon !== -1 ? authority.slice(0, firstColon) : authority;
}

function isIpLiteral(host: string): boolean {
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(':');
}

const PATTNG_POLICY = {
  levels: {
    '0': {
      uplinkOnly: 0,
      downlinkOnly: 0,
    },
    '12': {
      connIdle: 12,
      uplinkOnly: 0,
      downlinkOnly: 0,
    },
  },
};

function buildPattngFragmentFinalMask(settings: PanelSettings): Record<string, unknown> {
  return {
    tcp: [
      {
        type: 'fragment',
        settings: {
          packets: settings.fragment.packets,
          length: settings.fragment.length,
          delay: settings.fragment.interval,
        },
      },
    ],
  };
}

function buildPattngNoiseFinalMask(settings: PanelSettings): Record<string, unknown> {
  const randVal =
    settings.noise.type === 'rand' && /^\d+(?:-\d+)?$/.test(settings.noise.packet.trim())
      ? settings.noise.packet.trim()
      : '10-20';
  return {
    udp: [
      {
        type: 'noise',
        settings: {
          reset: 0,
          noise: [{ rand: randVal, delay: settings.noise.delay }],
        },
      },
    ],
  };
}

function buildXrayDns(
  settings: PanelSettings,
  profile: XrayRoutingProfile = 'standard',
): { dns: Record<string, unknown>; hasDomesticDns: boolean } {
  const servers: unknown[] = [];
  let hasDomesticDns = false;

  if (settings.dns.fakeDns) {
    servers.push('fakedns');
  }

  if (profile === 'standard') {
    servers.push(settings.dns.remoteDns);
  }

  const sanctionDomains = getEffectiveSanctionDomains(settings);
  if (
    settings.antiSanction.enabled &&
    settings.antiSanction.mode === 'direct-dns' &&
    sanctionDomains.length > 0 &&
    settings.antiSanction.dns.trim()
  ) {
    if (profile === 'pattng') {
      servers.push({
        address: settings.antiSanction.dns.trim(),
        domains: sanctionDomains.map((d) => `domain:${d}`),
        tag: 'domestic-dns',
        skipFallback: true,
        finalQuery: true,
      });
      hasDomesticDns = true;
    } else {
      servers.push({
        address: settings.antiSanction.dns.trim(),
        domains: sanctionDomains.map((d) => `domain:${d}`),
        skipFallback: true,
      });
    }
  }

  const bypassDomains: string[] = [];
  if (profile === 'pattng' && settings.routing.bypassLan) {
    bypassDomains.push('geosite:private');
  }
  if (settings.routing.bypassIran) {
    bypassDomains.push('domain:ir');
    if (profile === 'pattng') {
      bypassDomains.push('geosite:category-ir');
    }
  }
  if (settings.routing.bypassChina) bypassDomains.push('geosite:cn');
  if (settings.routing.bypassRussia) {
    bypassDomains.push(profile === 'pattng' ? 'geosite:category-ru' : 'geosite:ru');
  }
  if (settings.routing.customBypassDomains.length > 0) {
    bypassDomains.push(...settings.routing.customBypassDomains);
  }

  if (bypassDomains.length > 0) {
    if (profile === 'pattng') {
      servers.push({
        address: settings.dns.localDns,
        domains: bypassDomains,
        tag: 'domestic-dns',
        skipFallback: true,
        finalQuery: true,
      });
      hasDomesticDns = true;
    } else {
      servers.push({
        address: settings.dns.localDns,
        domains: bypassDomains,
      });
    }
  } else {
    servers.push(settings.dns.localDns);
  }

  if (profile === 'pattng') {
    // Place catch-all remote DNS last so domain-scoped domestic-dns entries match first
    // when disableFallbackIfMatch is enabled (matching PattNG's CoreConfigManager.configureDns).
    servers.push(settings.dns.remoteDns);
    return {
      dns: {
        tag: 'dns-module',
        hosts: DOH_BOOTSTRAP_HOSTS,
        servers,
        queryStrategy: 'UseIP',
        disableFallbackIfMatch: true,
      },
      hasDomesticDns,
    };
  }

  return {
    dns: {
      tag: 'dns-module',
      hosts: DOH_BOOTSTRAP_HOSTS,
      servers,
      queryStrategy: 'UseIP',
    },
    hasDomesticDns: false,
  };
}

function buildXrayInbounds(
  settings: PanelSettings,
  profile: XrayRoutingProfile = 'standard',
  psiphonDirection?: PsiphonChainDirection,
): unknown[] {
  const destOverride = settings.dns.fakeDns
    ? ['http', 'tls', 'quic', 'fakedns']
    : ['http', 'tls', 'quic'];

  if (profile === 'pattng') {
    const inbounds: unknown[] = [
      {
        tag: 'socks',
        port: 10808,
        listen: '127.0.0.1',
        protocol: 'socks',
        settings: { auth: 'noauth', udp: true },
        sniffing: {
          enabled: true,
          destOverride,
          routeOnly: false,
        },
      },
    ];

    if (psiphonDirection === 'worker-to-psiphon') {
      inbounds.push({
        tag: 'secondary-socks',
        port: PSIPHON_SECONDARY_SOCKS_PORT,
        listen: '127.0.0.1',
        protocol: 'mixed',
        settings: { udp: true },
      });
    }

    return inbounds;
  }

  return [
    {
      tag: 'socks-in',
      port: 10808,
      listen: '127.0.0.1',
      protocol: 'socks',
      settings: { udp: true },
      sniffing: {
        enabled: true,
        destOverride,
        routeOnly: false,
      },
    },
    {
      tag: 'http-in',
      port: 10809,
      listen: '127.0.0.1',
      protocol: 'http',
      sniffing: {
        enabled: true,
        destOverride,
        routeOnly: false,
      },
    },
  ];
}

function buildXrayRoutingRules(
  settings: PanelSettings,
  proxyTarget: { outboundTag?: string; balancerTag?: string },
  profile: XrayRoutingProfile = 'standard',
  hasDomesticDns = false,
  options?: {
    dnsTarget?: { outboundTag?: string; balancerTag?: string };
    secondarySocksTarget?: { outboundTag?: string; balancerTag?: string };
  },
): unknown[] {
  const rules: unknown[] = [];
  const r = settings.routing;
  const dnsTarget = options?.dnsTarget ?? proxyTarget;

  const sanctionDomains = getEffectiveSanctionDomains(settings);

  if (profile === 'pattng') {
    if (options?.secondarySocksTarget) {
      rules.push({
        type: 'field',
        inboundTag: ['secondary-socks'],
        ...options.secondarySocksTarget,
      });
    }
    rules.push({
      type: 'field',
      inboundTag: ['tun', 'socks'],
      port: '53',
      outboundTag: 'dns-out',
    });
    if (hasDomesticDns) {
      rules.push({
        type: 'field',
        inboundTag: ['domestic-dns'],
        outboundTag: 'direct',
      });
    }
    rules.push({
      type: 'field',
      inboundTag: ['dns-module'],
      ...dnsTarget,
    });
    rules.push({
      type: 'field',
      protocol: ['bittorrent'],
      outboundTag: 'direct',
    });
  } else {
    rules.push({
      type: 'field',
      inboundTag: ['tun', 'socks-in'],
      port: '53',
      outboundTag: 'dns-out',
    });
    if (
      settings.antiSanction.enabled &&
      settings.antiSanction.mode === 'direct-dns' &&
      sanctionDomains.length > 0 &&
      settings.antiSanction.dns.trim()
    ) {
      const antiSanctionHost = extractDnsServerHost(settings.antiSanction.dns);
      if (antiSanctionHost) {
        rules.push({
          type: 'field',
          inboundTag: ['dns-module'],
          ...(isIpLiteral(antiSanctionHost)
            ? { ip: [antiSanctionHost] }
            : { domain: [`full:${antiSanctionHost}`] }),
          outboundTag: 'direct',
        });
      }
    }
    rules.push({
      type: 'field',
      inboundTag: ['dns-module'],
      ...proxyTarget,
    });
  }

  if (r.blockQuic) {
    rules.push({
      type: 'field',
      network: 'udp',
      port: '443',
      outboundTag: 'block',
    });
  }

  if (r.customBlockDomains.length > 0) {
    rules.push({ type: 'field', domain: r.customBlockDomains, outboundTag: 'block' });
  }
  if (r.customBlockIPs.length > 0) {
    rules.push({ type: 'field', ip: r.customBlockIPs, outboundTag: 'block' });
  }

  if (r.customBypassDomains.length > 0) {
    rules.push({ type: 'field', domain: r.customBypassDomains, outboundTag: 'direct' });
  }
  if (r.customBypassIPs.length > 0) {
    rules.push({ type: 'field', ip: r.customBypassIPs, outboundTag: 'direct' });
  }

  if (r.customProxyDomains.length > 0) {
    rules.push({ type: 'field', domain: r.customProxyDomains, ...proxyTarget });
  }
  if (r.customProxyIPs.length > 0) {
    rules.push({ type: 'field', ip: r.customProxyIPs, ...proxyTarget });
  }

  if (sanctionDomains.length > 0) {
    rules.push({
      type: 'field',
      domain: sanctionDomains.map((d) => `domain:${d}`),
      ...(settings.antiSanction.mode === 'direct-dns'
        ? { outboundTag: 'direct' }
        : proxyTarget),
    });
  }

  // Only include tags present in standard v2fly geosite.dat so clients never fail routing init
  if (r.blockAds) {
    rules.push({
      type: 'field',
      domain: [
        'domain:googlevideo.com',
        'domain:youtubei.googleapis.com',
        'domain:jnn-pa.googleapis.com',
        'domain:ytimg.com',
      ],
      ...proxyTarget,
    });
  }
  const blockGeosites: string[] = [];
  if (r.blockAds) blockGeosites.push('geosite:category-ads-all');
  if (r.blockPorn) blockGeosites.push('geosite:category-porn');
  if (blockGeosites.length > 0) {
    rules.push({ type: 'field', domain: blockGeosites, outboundTag: 'block' });
  }

  const directDomains: string[] = [];
  const directIPs: string[] = [];

  if (r.bypassLan) {
    if (profile === 'pattng') {
      directDomains.push('geosite:private');
    }
    directIPs.push('geoip:private');
  }
  if (r.bypassIran) {
    // Standard v2fly geosite.dat does not contain code "IR" (causes EOF error in v2rayNG);
    // use native domain:ir + standard geoip:ir instead (plus geosite:category-ir for PattNG).
    directDomains.push('domain:ir');
    if (profile === 'pattng') {
      directDomains.push('geosite:category-ir');
    }
    directIPs.push('geoip:ir');
  }
  if (r.bypassChina) {
    directDomains.push('geosite:cn');
    directIPs.push('geoip:cn');
  }
  if (r.bypassRussia) {
    directDomains.push(profile === 'pattng' ? 'geosite:category-ru' : 'geosite:ru');
    directIPs.push('geoip:ru');
  }

  if (directDomains.length > 0) {
    rules.push({ type: 'field', domain: directDomains, outboundTag: 'direct' });
  }
  if (directIPs.length > 0) {
    rules.push({ type: 'field', ip: directIPs, outboundTag: 'direct' });
  }

  rules.push({
    type: 'field',
    network: 'tcp,udp',
    ...proxyTarget,
  });

  return rules;
}

function buildXrayProxyOutbound(
  node: GeneratedNodeEndpoint,
  settings: PanelSettings,
  tag: string,
  runtime: XrayAntiDpiRuntime,
  dialerProxyTag?: string,
  profile: XrayRoutingProfile = 'standard',
): Record<string, unknown> {
  const isPattng = profile === 'pattng';
  const streamSettings: Record<string, unknown> = {
    network: 'ws',
    security: node.tls ? 'tls' : 'none',
    wsSettings: isPattng
      ? {
          host: node.host,
          path: node.wsPathWithEd,
          headers: {
            'User-Agent': DEFAULT_WS_USER_AGENT,
          },
        }
      : {
          path: node.wsPathWithEd,
          headers: {
            Host: node.host,
            'User-Agent': DEFAULT_WS_USER_AGENT,
          },
        },
    ...(runtime.finalmask ? { finalmask: runtime.finalmask } : {}),
    sockopt: {
      tcpKeepAliveIdle: 100,
      tcpNoDelay: true,
      domainStrategy: 'UseIP',
      ...(runtime.dialMode ? { dialMode: runtime.dialMode } : {}),
      ...(dialerProxyTag ? { dialerProxy: dialerProxyTag } : {}),
    },
  };

  if (node.tls) {
    streamSettings.tlsSettings = isPattng
      ? {
          serverName: node.sni,
          fingerprint: runtime.fingerprint,
          ...(runtime.cipherSuites ? { cipherSuites: runtime.cipherSuites } : {}),
          alpn: getWsAlpn(settings.alpn),
        }
      : {
          serverName: node.sni,
          allowInsecure: settings.allowInsecure,
          fingerprint: runtime.fingerprint,
          ...(runtime.cipherSuites ? { cipherSuites: runtime.cipherSuites } : {}),
          alpn: getWsAlpn(settings.alpn),
        };
  }

  const outbound: Record<string, unknown> = {
    tag,
    protocol: node.protocol,
    settings: isPattng
      ? node.protocol === 'vless'
        ? {
            address: node.address,
            port: node.port,
            id: settings.uuid,
            encryption: 'none',
          }
        : {
            address: node.address,
            port: node.port,
            password: settings.trojanPassword,
          }
      : node.protocol === 'vless'
        ? {
            vnext: [
              {
                address: node.address,
                port: node.port,
                users: [
                  {
                    id: settings.uuid,
                    encryption: 'none',
                  },
                ],
              },
            ],
          }
        : {
            servers: [
              {
                address: node.address,
                port: node.port,
                password: settings.trojanPassword,
              },
            ],
          },
    streamSettings,
  };

  if (settings.mux.enabled) {
    outbound.mux = {
      enabled: true,
      concurrency: settings.mux.concurrency,
      xudpConcurrency: settings.mux.concurrency,
      xudpProxyUDP443: 'reject',
    };
  }

  return outbound;
}

function buildXrayChainOutbound(
  chain: ChainProxyParsed,
  dialerProxyTag: string,
  profile: XrayRoutingProfile = 'standard',
): Record<string, unknown> {
  const isPattng = profile === 'pattng';
  const streamSettings: Record<string, unknown> = {
    network: chain.network || 'tcp',
    security: chain.security || 'none',
    sockopt: {
      dialerProxy: dialerProxyTag,
    },
  };

  if (chain.network === 'ws') {
    streamSettings.wsSettings = isPattng
      ? {
          path: chain.path || '/',
          ...(chain.host ? { host: chain.host } : {}),
        }
      : {
          path: chain.path || '/',
          headers: chain.host ? { Host: chain.host } : undefined,
        };
  }

  if (chain.security === 'tls') {
    streamSettings.tlsSettings = {
      serverName: chain.sni || chain.host || chain.address,
      fingerprint: chain.fingerprint || 'chrome',
      alpn: chain.alpn,
    };
  } else if (chain.security === 'reality') {
    streamSettings.realitySettings = {
      serverName: chain.sni || chain.address,
      fingerprint: chain.fingerprint || 'chrome',
      publicKey: chain.publicKey || '',
      shortId: chain.shortId || '',
    };
  }

  if (chain.protocol === 'vless') {
    return {
      tag: 'chain',
      protocol: 'vless',
      settings: isPattng
        ? {
            address: chain.address,
            port: chain.port,
            id: chain.uuid || '',
            encryption: 'none',
            ...(chain.flow ? { flow: chain.flow } : {}),
          }
        : {
            vnext: [
              {
                address: chain.address,
                port: chain.port,
                users: [
                  {
                    id: chain.uuid || '',
                    encryption: 'none',
                    flow: chain.flow || '',
                  },
                ],
              },
            ],
          },
      streamSettings,
    };
  }

  if (chain.protocol === 'trojan') {
    return {
      tag: 'chain',
      protocol: 'trojan',
      settings: isPattng
        ? {
            address: chain.address,
            port: chain.port,
            password: chain.password || '',
          }
        : {
            servers: [
              {
                address: chain.address,
                port: chain.port,
                password: chain.password || '',
              },
            ],
          },
      streamSettings,
    };
  }

  if (chain.protocol === 'shadowsocks') {
    return {
      tag: 'chain',
      protocol: 'shadowsocks',
      settings: isPattng
        ? {
            address: chain.address,
            port: chain.port,
            method: chain.method || 'aes-256-gcm',
            password: chain.password || '',
          }
        : {
            servers: [
              {
                address: chain.address,
                port: chain.port,
                method: chain.method || 'aes-256-gcm',
                password: chain.password || '',
              },
            ],
          },
      streamSettings: {
        sockopt: { dialerProxy: dialerProxyTag },
      },
    };
  }

  if (chain.protocol === 'socks') {
    return {
      tag: 'chain',
      protocol: 'socks',
      settings: isPattng
        ? {
            address: chain.address,
            port: chain.port,
            ...(chain.username ? { user: chain.username, pass: chain.password || '' } : {}),
          }
        : {
            servers: [
              {
                address: chain.address,
                port: chain.port,
                users: chain.username
                  ? [{ user: chain.username, pass: chain.password || '' }]
                  : undefined,
              },
            ],
          },
      streamSettings: {
        sockopt: { dialerProxy: dialerProxyTag },
      },
    };
  }

  return {
    tag: 'chain',
    protocol: 'http',
    settings: isPattng
      ? {
          address: chain.address,
          port: chain.port,
          ...(chain.username ? { user: chain.username, pass: chain.password || '' } : {}),
        }
      : {
          servers: [
            {
              address: chain.address,
              port: chain.port,
              users: chain.username
                ? [{ user: chain.username, pass: chain.password || '' }]
                : undefined,
            },
          ],
        },
    streamSettings: {
      sockopt: { dialerProxy: dialerProxyTag },
    },
  };
}

function buildAuxiliaryOutbounds(
  settings: PanelSettings,
  useFragment: boolean,
  useNoise: boolean,
  profile: XrayRoutingProfile = 'standard',
): Record<string, unknown>[] {
  if (profile === 'pattng') {
    return [
      { tag: 'direct', protocol: 'freedom' },
      { tag: 'block', protocol: 'blackhole' },
      { tag: 'dns-out', protocol: 'dns', settings: { userLevel: 12 } },
    ];
  }

  const aux: Record<string, unknown>[] = [];

  if (useFragment) {
    aux.push({
      tag: 'fragment',
      protocol: 'freedom',
      settings: {
        domainStrategy: 'UseIP',
        fragment: {
          packets: settings.fragment.packets,
          length: settings.fragment.length,
          interval: settings.fragment.interval,
        },
      },
      streamSettings: {
        sockopt: {
          tcpKeepAliveIdle: 100,
          tcpNoDelay: true,
        },
      },
    });
  }

  if (useNoise) {
    aux.push({
      tag: 'noise',
      protocol: 'freedom',
      settings: {
        domainStrategy: 'UseIP',
        noises: [
          {
            type: settings.noise.type,
            packet: settings.noise.packet,
            delay: settings.noise.delay,
            applyTo: settings.noise.applyTo,
          },
        ],
      },
    });
  }

  aux.push(
    {
      tag: 'direct',
      protocol: 'freedom',
      settings: { domainStrategy: 'UseIP' },
    },
    {
      tag: 'block',
      protocol: 'blackhole',
    },
    {
      tag: 'dns-out',
      protocol: 'dns',
    },
  );

  return aux;
}

function buildSingleNodeXrayConfig(
  node: GeneratedNodeEndpoint,
  settings: PanelSettings,
  chain: ChainProxyParsed | null,
  runtime: XrayAntiDpiRuntime,
  profile: XrayRoutingProfile = 'standard',
): Record<string, unknown> {
  const psiphonDirection = profile === 'pattng' ? runtime.psiphonDirection : undefined;
  const dialerTag =
    profile === 'pattng'
      ? psiphonDirection === 'psiphon-to-worker'
        ? 'psiphon'
        : undefined
      : runtime.useFragment
        ? 'fragment'
        : runtime.useNoise
          ? 'noise'
          : undefined;
  const outbounds: Record<string, unknown>[] = [];

  if (psiphonDirection === 'worker-to-psiphon') {
    outbounds.push(buildPsiphonOutbound());
    outbounds.push(buildXrayProxyOutbound(node, settings, 'proxy', runtime, dialerTag, profile));
  } else if (psiphonDirection === 'psiphon-to-worker') {
    outbounds.push(buildXrayProxyOutbound(node, settings, 'proxy', runtime, dialerTag, profile));
    outbounds.push(buildPsiphonOutbound());
  } else {
    if (chain) {
      outbounds.push(buildXrayChainOutbound(chain, 'proxy', profile));
    }
    outbounds.push(buildXrayProxyOutbound(node, settings, 'proxy', runtime, dialerTag, profile));
  }
  outbounds.push(
    ...buildAuxiliaryOutbounds(settings, runtime.useFragment, runtime.useNoise, profile),
  );

  const workerTarget = { outboundTag: 'proxy' };
  const proxyTarget =
    psiphonDirection === 'worker-to-psiphon'
      ? { outboundTag: 'psiphon' }
      : chain
        ? { outboundTag: 'chain' }
        : workerTarget;
  const routingOptions =
    psiphonDirection === 'worker-to-psiphon'
      ? { dnsTarget: workerTarget, secondarySocksTarget: workerTarget }
      : undefined;
  const { dns, hasDomesticDns } = buildXrayDns(settings, profile);

  const config: Record<string, unknown> = {
    remarks: `${node.label}${runtime.remarkSuffix}`,
    log: { loglevel: 'warning' },
    ...(profile === 'pattng' ? { policy: PATTNG_POLICY } : {}),
    ...(runtime.aetherCommand ? { aetherCommand: runtime.aetherCommand } : {}),
    dns,
    inbounds: buildXrayInbounds(settings, profile, psiphonDirection),
    outbounds,
    routing: {
      domainStrategy: 'IPIfNonMatch',
      rules: buildXrayRoutingRules(settings, proxyTarget, profile, hasDomesticDns, routingOptions),
    },
  };

  if (profile === 'standard' && settings.dns.fakeDns) {
    config.fakedns = [{ ipPool: '198.18.0.0/15', poolSize: 65535 }];
  }

  return config;
}

function buildBestPingXrayConfig(
  endpoints: GeneratedNodeEndpoint[],
  settings: PanelSettings,
  runtime: XrayAntiDpiRuntime,
  profile: XrayRoutingProfile = 'standard',
): Record<string, unknown> {
  const psiphonDirection = profile === 'pattng' ? runtime.psiphonDirection : undefined;
  const dialerTag =
    profile === 'pattng'
      ? psiphonDirection === 'psiphon-to-worker'
        ? 'psiphon'
        : undefined
      : runtime.useFragment
        ? 'fragment'
        : runtime.useNoise
          ? 'noise'
          : undefined;
  const workerOutbounds: Record<string, unknown>[] = endpoints.map((node) =>
    buildXrayProxyOutbound(node, settings, node.id, runtime, dialerTag, profile),
  );
  const outbounds: Record<string, unknown>[] = [];
  if (psiphonDirection === 'worker-to-psiphon') {
    outbounds.push(buildPsiphonOutbound(), ...workerOutbounds);
  } else if (psiphonDirection === 'psiphon-to-worker') {
    outbounds.push(...workerOutbounds, buildPsiphonOutbound());
  } else {
    outbounds.push(...workerOutbounds);
  }
  outbounds.push(
    ...buildAuxiliaryOutbounds(settings, runtime.useFragment, runtime.useNoise, profile),
  );

  const workerTarget = { balancerTag: 'best-ping' };
  const proxyTarget =
    psiphonDirection === 'worker-to-psiphon' ? { outboundTag: 'psiphon' } : workerTarget;
  const routingOptions =
    psiphonDirection === 'worker-to-psiphon'
      ? { dnsTarget: workerTarget, secondarySocksTarget: workerTarget }
      : undefined;

  const { dns, hasDomesticDns } = buildXrayDns(settings, profile);

  const config: Record<string, unknown> = {
    remarks: `${settings.profileTitle} | Best Ping${runtime.remarkSuffix}`,
    log: { loglevel: 'warning' },
    ...(profile === 'pattng' ? { policy: PATTNG_POLICY } : {}),
    ...(runtime.aetherCommand ? { aetherCommand: runtime.aetherCommand } : {}),
    dns,
    inbounds: buildXrayInbounds(settings, profile, psiphonDirection),
    outbounds,
    routing: {
      domainStrategy: 'IPIfNonMatch',
      balancers: [
        {
          tag: 'best-ping',
          selector: ['proxy-'],
          strategy: { type: 'leastPing' },
        },
      ],
      rules: buildXrayRoutingRules(settings, proxyTarget, profile, hasDomesticDns, routingOptions),
    },
    observatory: {
      subjectSelector: ['proxy-'],
      probeURL: 'https://www.gstatic.com/generate_24',
      probeInterval: '3m',
      enableConcurrency: true,
    },
  };

  if (profile === 'standard' && settings.dns.fakeDns) {
    config.fakedns = [{ ipPool: '198.18.0.0/15', poolSize: 65535 }];
  }

  return config;
}

export function generateXrayConfigs(
  settings: PanelSettings,
  host: string,
  options?: {
    antiDpi?: boolean;
    sniSpoof?: boolean;
    profile?: XrayRoutingProfile;
    psiphon?: boolean;
  },
): Record<string, unknown>[] {
  const allEndpoints = buildNodeEndpoints(settings, host);
  const isAntiDpi = Boolean(options?.antiDpi);
  const isSniSpoof = Boolean(options?.sniSpoof);
  const profile: XrayRoutingProfile = options?.profile === 'pattng' ? 'pattng' : 'standard';
  const isPsiphon = profile === 'pattng' && Boolean(options?.psiphon);
  const psiphonDirection: PsiphonChainDirection | undefined = isPsiphon
    ? settings.psiphon.chainDirection === 'psiphon-to-worker'
      ? 'psiphon-to-worker'
      : 'worker-to-psiphon'
    : undefined;
  const aetherCommand = isPsiphon ? buildPattngPsiphonCommand(settings.psiphon) : undefined;
  const explicitFinalmask =
    isAntiDpi && settings.finalMask.enabled
      ? (parseFinalMaskJson(settings.finalMask.rawJson) ?? undefined)
      : undefined;
  const finalmask =
    profile === 'pattng'
      ? (explicitFinalmask ??
        (isAntiDpi && settings.fragment.enabled
          ? buildPattngFragmentFinalMask(settings)
          : undefined))
      : explicitFinalmask;
  const useFragment =
    profile === 'pattng'
      ? false
      : isAntiDpi
        ? !finalmask && Boolean(settings.fragment.enabled)
        : false;
  const useNoise = profile === 'pattng' ? false : Boolean(settings.noise.enabled);
  const fingerprint =
    isAntiDpi && settings.antiDpiTls.fingerprint
      ? settings.antiDpiTls.fingerprint
      : settings.fingerprint;
  const cipherSuites =
    isAntiDpi &&
    settings.antiDpiTls.cipherSuitesEnabled &&
    fingerprint === 'unsafe' &&
    isValidCipherSuites(settings.antiDpiTls.cipherSuites)
      ? normalizeCipherSuites(settings.antiDpiTls.cipherSuites)
      : undefined;
  const dialMode =
    isSniSpoof &&
    settings.dialMode.enabled &&
    settings.dialMode.mode.trim() &&
    !/[\r\n]/.test(settings.dialMode.mode)
      ? settings.dialMode.mode
      : undefined;
  const remarkSuffix =
    profile === 'pattng'
      ? isPsiphon
        ? isSniSpoof
          ? ' (PattNG Psiphon SNI-Spoof)'
          : isAntiDpi
            ? ' (PattNG Psiphon Anti-DPI)'
            : ' (PattNG Psiphon)'
        : isSniSpoof
          ? ' (PattNG SNI-Spoof)'
          : isAntiDpi
            ? ' (PattNG Anti-DPI)'
            : ' (PattNG)'
      : isSniSpoof
        ? ' (SNI-Spoof)'
        : isAntiDpi
          ? ' (Anti-DPI)'
          : '';

  const runtime: XrayAntiDpiRuntime = {
    remarkSuffix,
    useFragment,
    useNoise,
    fingerprint,
    cipherSuites,
    finalmask,
    dialMode,
    psiphonDirection,
    aetherCommand,
  };

  const requiresTls =
    useFragment ||
    isSniSpoof ||
    (isAntiDpi && (Boolean(finalmask) || Boolean(cipherSuites) || fingerprint === 'unsafe'));
  const tlsEndpoints = requiresTls ? allEndpoints.filter((node) => node.tls) : allEndpoints;
  const endpoints = tlsEndpoints.length > 0 ? tlsEndpoints : allEndpoints;

  const chain = isPsiphon ? null : parseChainProxyUri(settings.chainProxyUri);
  const configs: Record<string, unknown>[] = endpoints.map((node) =>
    buildSingleNodeXrayConfig(node, settings, chain, runtime, profile),
  );

  // Append a Best Ping auto-balancer profile when multiple nodes exist (BPB-style)
  if (endpoints.length > 1 && !chain) {
    configs.push(buildBestPingXrayConfig(endpoints, settings, runtime, profile));
  }

  return configs;
}

function buildXrayWireGuardOutbound(
  tag: string,
  account: WarpAccount,
  endpoint: string,
  dialerProxy?: string,
  profile: XrayRoutingProfile = 'standard',
  finalmask?: Record<string, unknown>,
): Record<string, unknown> {
  const { host, port } = parseHostPort(endpoint, 2408);
  const formattedEndpoint = host.includes(':') ? `[${host}]:${port}` : `${host}:${port}`;

  const outbound: Record<string, unknown> = {
    tag,
    protocol: 'wireguard',
    settings: {
      secretKey: account.privateKey,
      address: [`${account.ipv4.replace(/\/\d+$/, '')}/32`, `${account.ipv6.replace(/\/\d+$/, '')}/128`],
      peers: [
        {
          publicKey: account.peerPublicKey,
          allowedIPs: ['0.0.0.0/0', '::/0'],
          endpoint: formattedEndpoint,
          keepAlive: 25,
        },
      ],
      reserved: account.reserved,
      mtu: account.mtu,
      ...(profile === 'pattng' ? { remoteDNS: ['1.1.1.1', '8.8.8.8'] } : {}),
    },
  };

  if (dialerProxy || finalmask) {
    const streamSettings: Record<string, unknown> = {};
    if (finalmask) {
      streamSettings.finalmask = finalmask;
    }
    if (dialerProxy) {
      streamSettings.sockopt = { dialerProxy };
    }
    outbound.streamSettings = streamSettings;
  }

  return outbound;
}

export function generateXrayWarpConfigs(
  settings: PanelSettings,
  profile: XrayRoutingProfile = 'standard',
): Record<string, unknown> {
  const primary = settings.warp.primaryAccount;
  if (!primary) {
    throw new Error('WARP primary account is not configured. Generate a WARP account first.');
  }

  const isPattng = profile === 'pattng';
  const endpoints =
    settings.warp.endpoints.length > 0 ? settings.warp.endpoints : ['162.159.192.1:2408'];
  const outbounds: Record<string, unknown>[] = [];
  const dialerTag = !isPattng && settings.noise.enabled ? 'noise' : undefined;
  const noiseFinalmask =
    isPattng && settings.noise.enabled ? buildPattngNoiseFinalMask(settings) : undefined;

  const primaryTags: string[] = [];
  endpoints.forEach((ep, index) => {
    const tag = `warp-primary-${index + 1}`;
    primaryTags.push(tag);
    outbounds.push(
      buildXrayWireGuardOutbound(tag, primary, ep, dialerTag, profile, noiseFinalmask),
    );
  });

  let activeTarget: { outboundTag?: string; balancerTag?: string } =
    primaryTags.length > 1
      ? { balancerTag: 'warp-best' }
      : { outboundTag: primaryTags[0] };

  if (settings.warp.wowEnabled && settings.warp.secondaryAccount) {
    const secEndpoint = endpoints[1] || endpoints[0];
    outbounds.unshift(
      buildXrayWireGuardOutbound(
        'warp-wow',
        settings.warp.secondaryAccount,
        secEndpoint,
        primaryTags[0],
        profile,
      ),
    );
    activeTarget = { outboundTag: 'warp-wow' };
  }

  if (!isPattng && settings.noise.enabled) {
    outbounds.push({
      tag: 'noise',
      protocol: 'freedom',
      settings: {
        domainStrategy: 'UseIP',
        noises: [
          {
            type: settings.noise.type,
            packet: settings.noise.packet,
            delay: settings.noise.delay,
            applyTo: settings.noise.applyTo,
          },
        ],
      },
    });
  }

  if (isPattng) {
    outbounds.push(
      { tag: 'direct', protocol: 'freedom' },
      { tag: 'block', protocol: 'blackhole' },
      { tag: 'dns-out', protocol: 'dns', settings: { userLevel: 12 } },
    );
  } else {
    outbounds.push(
      { tag: 'direct', protocol: 'freedom', settings: { domainStrategy: 'UseIP' } },
      { tag: 'block', protocol: 'blackhole' },
      { tag: 'dns-out', protocol: 'dns' },
    );
  }

  const { dns, hasDomesticDns } = buildXrayDns(settings, profile);

  return {
    remarks: `${settings.profileTitle} WARP${settings.warp.wowEnabled ? ' WoW' : ''}${isPattng ? ' (PattNG)' : ''}`,
    log: { loglevel: 'warning' },
    ...(isPattng ? { policy: PATTNG_POLICY } : {}),
    dns,
    inbounds: buildXrayInbounds(settings, profile),
    outbounds,
    routing: {
      domainStrategy: 'IPIfNonMatch',
      balancers: [
        {
          tag: 'warp-best',
          selector: ['warp-primary-'],
          strategy: { type: 'leastPing' },
        },
      ],
      rules: buildXrayRoutingRules(settings, activeTarget, profile, hasDomesticDns),
    },
    observatory: {
      subjectSelector: ['warp-primary-'],
      probeURL: 'https://www.gstatic.com/generate_204',
      probeInterval: '3m',
      enableConcurrency: true,
    },
  };
}
