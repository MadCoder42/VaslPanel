import { parseHostPort } from '../outbound/dialer';
import type { ChainProxyParsed, PanelSettings, WarpAccount } from '../shared/types';
import { parseChainProxyUri } from './chain-parser';
import {
  buildNodeEndpoints,
  DEFAULT_WS_USER_AGENT,
  getWsAlpn,
  type GeneratedNodeEndpoint,
} from './uri';

function buildXrayDns(settings: PanelSettings): Record<string, unknown> {
  const servers: unknown[] = [];

  if (settings.dns.fakeDns) {
    servers.push('fakedns');
  }

  servers.push(settings.dns.remoteDns);

  const bypassDomains: string[] = [];
  if (settings.routing.bypassIran) bypassDomains.push('geosite:ir');
  if (settings.routing.bypassChina) bypassDomains.push('geosite:cn');
  if (settings.routing.bypassRussia) bypassDomains.push('geosite:ru');
  if (settings.routing.customBypassDomains.length > 0) {
    bypassDomains.push(...settings.routing.customBypassDomains);
  }

  if (bypassDomains.length > 0) {
    servers.push({
      address: settings.dns.localDns,
      domains: bypassDomains,
      expectIPs: settings.routing.bypassIran ? ['geoip:ir'] : undefined,
    });
  } else {
    servers.push(settings.dns.localDns);
  }

  return {
    servers,
    queryStrategy: 'UseIP',
  };
}

function buildXrayInbounds(settings: PanelSettings): unknown[] {
  const destOverride = settings.dns.fakeDns
    ? ['http', 'tls', 'quic', 'fakedns']
    : ['http', 'tls', 'quic'];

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
        routeOnly: true,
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
        routeOnly: true,
      },
    },
  ];
}

function buildXrayRoutingRules(
  settings: PanelSettings,
  proxyTarget: { outboundTag?: string; balancerTag?: string },
): unknown[] {
  const rules: unknown[] = [];
  const r = settings.routing;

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

  const blockGeosites: string[] = [];
  if (r.blockAds) blockGeosites.push('geosite:category-ads-all');
  if (r.blockMalware) blockGeosites.push('geosite:malware');
  if (r.blockPhishing) blockGeosites.push('geosite:phishing');
  if (r.blockPorn) blockGeosites.push('geosite:category-porn');
  if (blockGeosites.length > 0) {
    rules.push({ type: 'field', domain: blockGeosites, outboundTag: 'block' });
  }

  const directDomains: string[] = [];
  const directIPs: string[] = [];

  if (r.bypassLan) {
    directIPs.push('geoip:private');
  }
  if (r.bypassIran) {
    directDomains.push('geosite:ir');
    directIPs.push('geoip:ir');
  }
  if (r.bypassChina) {
    directDomains.push('geosite:cn');
    directIPs.push('geoip:cn');
  }
  if (r.bypassRussia) {
    directDomains.push('geosite:ru');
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
  dialerProxyTag?: string,
): Record<string, unknown> {
  const streamSettings: Record<string, unknown> = {
    network: 'ws',
    security: node.tls ? 'tls' : 'none',
    wsSettings: {
      path: node.wsPathWithEd,
      headers: {
        Host: node.host,
      },
    },
    sockopt: {
      tcpKeepAliveIdle: 100,
      tcpNoDelay: true,
      domainStrategy: 'UseIP',
      ...(dialerProxyTag ? { dialerProxy: dialerProxyTag } : {}),
    },
  };

  if (node.tls) {
    streamSettings.tlsSettings = {
      serverName: node.sni,
      allowInsecure: settings.allowInsecure,
      fingerprint: settings.fingerprint,
      alpn: getWsAlpn(settings.alpn),
    };
  }

  const outbound: Record<string, unknown> = {
    tag: node.id,
    protocol: node.protocol,
    settings:
      node.protocol === 'vless'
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
): Record<string, unknown> {
  const streamSettings: Record<string, unknown> = {
    network: chain.network || 'tcp',
    security: chain.security || 'none',
    sockopt: {
      dialerProxy: dialerProxyTag,
    },
  };

  if (chain.network === 'ws') {
    streamSettings.wsSettings = {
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
      settings: {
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
      settings: {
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
      settings: {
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
      settings: {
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
    settings: {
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

export function generateXrayConfigs(
  settings: PanelSettings,
  host: string,
  options?: { forceFragment?: boolean },
): Record<string, unknown> {
  const endpoints = buildNodeEndpoints(settings, host);
  const useFragment = Boolean(options?.forceFragment || settings.fragment.enabled);
  const useNoise = Boolean(settings.noise.enabled);
  const dialerTag = useFragment ? 'fragment' : useNoise ? 'noise' : undefined;

  const outbounds: Record<string, unknown>[] = [];
  const chain = parseChainProxyUri(settings.chainProxyUri);

  for (const node of endpoints) {
    outbounds.push(buildXrayProxyOutbound(node, settings, dialerTag));
  }

  if (chain && endpoints.length > 0) {
    outbounds.unshift(buildXrayChainOutbound(chain, endpoints[0].id));
  }

  if (useFragment) {
    outbounds.push({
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

  outbounds.push(
    {
      tag: 'direct',
      protocol: 'freedom',
      settings: { domainStrategy: 'UseIP' },
    },
    {
      tag: 'block',
      protocol: 'blackhole',
      settings: { response: { type: 'http' } },
    },
  );

  const defaultProxyTarget = chain
    ? { outboundTag: 'chain' }
    : endpoints.length > 1
      ? { balancerTag: 'best-ping' }
      : { outboundTag: endpoints[0]?.id || 'direct' };

  const config: Record<string, unknown> = {
    remarks: `${settings.profileTitle}${useFragment ? ' (Fragment)' : ''}`,
    log: { loglevel: 'warning' },
    dns: buildXrayDns(settings),
    inbounds: buildXrayInbounds(settings),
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
      rules: buildXrayRoutingRules(settings, defaultProxyTarget),
    },
    observatory: {
      subjectSelector: ['proxy-'],
      probeURL: 'https://www.gstatic.com/generate_204',
      probeInterval: '3m',
      enableConcurrency: true,
    },
  };

  if (settings.dns.fakeDns) {
    config.fakedns = [{ ipPool: '198.18.0.0/15', poolSize: 65535 }];
  }

  return config;
}

function buildXrayWireGuardOutbound(
  tag: string,
  account: WarpAccount,
  endpoint: string,
  dialerProxy?: string,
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
    },
  };

  if (dialerProxy) {
    outbound.streamSettings = {
      sockopt: { dialerProxy },
    };
  }

  return outbound;
}

export function generateXrayWarpConfigs(settings: PanelSettings): Record<string, unknown> {
  const primary = settings.warp.primaryAccount;
  if (!primary) {
    throw new Error('WARP primary account is not configured. Generate a WARP account first.');
  }

  const endpoints =
    settings.warp.endpoints.length > 0 ? settings.warp.endpoints : ['162.159.192.1:2408'];
  const outbounds: Record<string, unknown>[] = [];
  const dialerTag = settings.noise.enabled ? 'noise' : undefined;

  const primaryTags: string[] = [];
  endpoints.forEach((ep, index) => {
    const tag = `warp-primary-${index + 1}`;
    primaryTags.push(tag);
    outbounds.push(buildXrayWireGuardOutbound(tag, primary, ep, dialerTag));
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
      ),
    );
    activeTarget = { outboundTag: 'warp-wow' };
  }

  if (settings.noise.enabled) {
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

  outbounds.push(
    { tag: 'direct', protocol: 'freedom', settings: { domainStrategy: 'UseIP' } },
    { tag: 'block', protocol: 'blackhole', settings: { response: { type: 'http' } } },
  );

  return {
    remarks: `${settings.profileTitle} WARP${settings.warp.wowEnabled ? ' WoW' : ''}`,
    log: { loglevel: 'warning' },
    dns: buildXrayDns(settings),
    inbounds: buildXrayInbounds(settings),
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
      rules: buildXrayRoutingRules(settings, activeTarget),
    },
    observatory: {
      subjectSelector: ['warp-primary-'],
      probeURL: 'https://www.gstatic.com/generate_204',
      probeInterval: '3m',
      enableConcurrency: true,
    },
  };
}
