import {
  APP_NAME,
  CIPHER_SUITES_PRESETS,
  DEFAULT_DOH_UPSTREAM,
  DEFAULT_NAT64_PREFIX,
  DEFAULT_SANCTIONED_DOMAINS,
  DEFAULT_WARP_ENDPOINTS,
  DIAL_MODE_PRESETS,
  FINAL_MASK_PRESETS,
  SETTINGS_SCHEMA_VERSION,
} from './constants';
import type { Env, PanelSettings } from './types';

export function generateRandomUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function generateRandomToken(length = 16): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export const DEFAULT_STATELESS_UUID = 'd342d11e-d424-4583-b36e-524ab1f0afa4';
export const DEFAULT_STATELESS_TROJAN_PASSWORD = 'vasl-default-trojan-pass';
export const DEFAULT_STATELESS_SUB_TOKEN = 'VaslDefaultSub16';

export function createDefaultSettings(
  env?: Partial<Env>,
  options?: { randomCredentials?: boolean },
): PanelSettings {
  const proxyIPs = env?.PROXY_IP
    ? env.PROXY_IP.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const useRandom = Boolean(options?.randomCredentials);

  return {
    version: SETTINGS_SCHEMA_VERSION,
    panelPath: (env?.PANEL_PATH || 'panel').replace(/^\/+|\/+$/g, ''),
    subPath: (env?.SUB_PATH || 'sub').replace(/^\/+|\/+$/g, ''),
    subToken: useRandom ? generateRandomToken(16) : DEFAULT_STATELESS_SUB_TOKEN,
    vlessEnabled: true,
    trojanEnabled: true,
    uuid: env?.UUID?.trim() || (useRandom ? generateRandomUuid() : DEFAULT_STATELESS_UUID),
    trojanPassword:
      env?.TROJAN_PASSWORD?.trim() ||
      (useRandom ? generateRandomToken(20) : DEFAULT_STATELESS_TROJAN_PASSWORD),
    wsPath: '/api/v1/sync',
    earlyData: 2048,
    cleanIPs: [],
    cleanDomains: [],
    tlsPorts: [443, 8443, 2053, 2083],
    nonTlsPorts: [80, 8080, 8880],
    enableNonTls: false,
    fingerprint: 'chrome',
    alpn: ['http/1.1'],
    randomizeSni: true,
    allowInsecure: false,
    echEnabled: false,
    echConfig: 'cloudflare-ech.com',
    outboundMode: proxyIPs.length > 0 ? 'proxyip' : 'direct',
    proxyIPs,
    nat64Prefix: DEFAULT_NAT64_PREFIX,
    socks5Proxy: '',
    httpProxy: '',
    chainProxyUri: '',
    antiDpiTls: {
      fingerprint: '',
      cipherSuitesEnabled: false,
      cipherSuites: CIPHER_SUITES_PRESETS[0].value,
    },
    finalMask: {
      enabled: false,
      rawJson: FINAL_MASK_PRESETS[0].value,
    },
    dialMode: {
      enabled: true,
      mode: 'Decoy222.auto.chatgpt.com',
    },
    psiphon: {
      chainDirection: 'worker-to-psiphon',
      region: '',
      mode: 'auto',
      cdnSets: [],
      cdnIps: '',
      cdnSni: '',
      tactics: 'auto',
      useBundledList: true,
    },
    fragment: {
      enabled: true,
      packets: 'tlshello',
      length: '100-200',
      interval: '10-20',
    },
    noise: {
      enabled: false,
      type: 'rand',
      packet: '10-20',
      delay: '10-16',
      applyTo: 'ip',
    },
    mux: {
      enabled: false,
      concurrency: 8,
    },
    warp: {
      enabled: true,
      endpoints: [...DEFAULT_WARP_ENDPOINTS],
      primaryAccount: null,
      secondaryAccount: null,
      wowEnabled: false,
      pro: {
        enabled: true,
        jc: 4,
        jmin: 40,
        jmax: 70,
        s1: 0,
        s2: 0,
        h1: 1,
        h2: 2,
        h3: 3,
        h4: 4,
      },
    },
    routing: {
      bypassLan: true,
      bypassIran: true,
      bypassChina: false,
      bypassRussia: false,
      blockAds: true,
      blockMalware: true,
      blockPhishing: true,
      blockPorn: false,
      blockQuic: true,
      customBypassDomains: [],
      customBypassIPs: [],
      customBlockDomains: [],
      customBlockIPs: [],
      customProxyDomains: [],
      customProxyIPs: [],
    },
    dns: {
      remoteDns: 'https://8.8.8.8/dns-query',
      localDns: '8.8.8.8',
      fakeDns: false,
      dohUpstream: DEFAULT_DOH_UPSTREAM,
    },
    antiSanction: {
      enabled: false,
      mode: 'direct-dns',
      dns: 'https://free.shecan.ir/dns-query',
      useBuiltInDomains: true,
      customDomains: [],
    },
    camouflage: {
      mode: env?.FALLBACK_URL ? 'reverse-proxy' : 'template',
      templateName: 'blog',
      fallbackUrl: env?.FALLBACK_URL?.trim() || '',
    },
    profileTitle: APP_NAME,
    updateIntervalHours: 12,
  };
}

export function mergeSettings(
  base: PanelSettings,
  patch: Partial<PanelSettings>,
): PanelSettings {
  return {
    ...base,
    ...patch,
    subToken:
      typeof patch.subToken === 'string' ? patch.subToken.trim() : base.subToken,
    antiDpiTls: {
      ...base.antiDpiTls,
      ...(patch.antiDpiTls ?? {}),
    },
    finalMask: {
      ...base.finalMask,
      ...(patch.finalMask ?? {}),
    },
    dialMode: {
      ...base.dialMode,
      ...(patch.dialMode ?? {}),
    },
    psiphon: {
      ...base.psiphon,
      ...(patch.psiphon ?? {}),
      cdnSets: Array.isArray(patch.psiphon?.cdnSets)
        ? [...patch.psiphon.cdnSets]
        : [...(base.psiphon?.cdnSets ?? [])],
    },
    fragment: {
      ...base.fragment,
      ...(patch.fragment ?? {}),
    },
    noise: {
      ...base.noise,
      ...(patch.noise ?? {}),
    },
    mux: {
      ...base.mux,
      ...(patch.mux ?? {}),
    },
    warp: {
      ...base.warp,
      ...(patch.warp ?? {}),
      pro: {
        ...base.warp.pro,
        ...(patch.warp?.pro ?? {}),
      },
    },
    routing: {
      ...base.routing,
      ...(patch.routing ?? {}),
    },
    dns: {
      ...base.dns,
      ...(patch.dns ?? {}),
    },
    antiSanction: {
      ...base.antiSanction,
      ...(patch.antiSanction ?? {}),
    },
    camouflage: {
      ...base.camouflage,
      ...(patch.camouflage ?? {}),
    },
  };
}

export function getEffectiveSanctionDomains(settings: PanelSettings): string[] {
  if (!settings.antiSanction?.enabled) {
    return [];
  }

  const domains = new Set<string>();
  if (settings.antiSanction.useBuiltInDomains) {
    for (const domain of DEFAULT_SANCTIONED_DOMAINS) {
      const normalized = domain.trim().toLowerCase();
      if (normalized) domains.add(normalized);
    }
  }

  for (const domain of settings.antiSanction.customDomains ?? []) {
    const normalized = domain.trim().toLowerCase();
    if (normalized) domains.add(normalized);
  }

  return Array.from(domains);
}
