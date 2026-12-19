import type {
  AntiDpiFingerprintType,
  FingerprintType,
  PsiphonCdnSet,
  PsiphonChainDirection,
  PsiphonMode,
  PsiphonTactics,
} from './types';

declare const __VASL_APP_VERSION__: string | undefined;

export const APP_NAME = 'Vasl Panel';
export const APP_VERSION =
  typeof __VASL_APP_VERSION__ === 'string' && __VASL_APP_VERSION__.trim()
    ? __VASL_APP_VERSION__.trim()
    : '1.0.0';
export const SETTINGS_SCHEMA_VERSION = 1;

export const KV_KEYS = {
  SETTINGS: 'vasl:settings',
  AUTH: 'vasl:auth',
  TELEGRAM: 'vasl:telegram',
  RATE_LIMIT_PREFIX: 'vasl:rl:',
} as const;

export const API_ROUTES = {
  STATUS: '/api/status',
  AUTH_SETUP: '/api/auth/setup',
  AUTH_LOGIN: '/api/auth/login',
  AUTH_LOGOUT: '/api/auth/logout',
  AUTH_PASSWORD: '/api/auth/password',
  SETTINGS: '/api/settings',
  SETTINGS_RESET: '/api/settings/reset',
  SETTINGS_EXPORT: '/api/settings/export',
  SETTINGS_IMPORT: '/api/settings/import',
  WARP_GENERATE: '/api/warp/generate',
  TOOLS_CHECK_PROXYIP: '/api/tools/check-proxyip',
  SUBSCRIPTIONS_INFO: '/api/subscriptions/info',
  TELEGRAM_WEBHOOK: '/api/telegram/webhook',
  TELEGRAM_CONFIG: '/api/telegram/config',
  TELEGRAM_WEBHOOK_REGISTER: '/api/telegram/webhook/register',
  TELEGRAM_WEBHOOK_INFO: '/api/telegram/webhook/info',
  TELEGRAM_WEBHOOK_DELETE: '/api/telegram/webhook/delete',
  TELEGRAM_WEBHOOK_ROTATE_SECRET: '/api/telegram/webhook/rotate-secret',
  TELEGRAM_TEST: '/api/telegram/test',
} as const;

export const TELEGRAM_MAX_WEBHOOK_BYTES = 65_536;
export const TELEGRAM_MAX_ALLOWED_CHAT_IDS = 20;

export const TLS_PORTS = [443, 8443, 2053, 2083, 2087, 2096] as const;
export const NON_TLS_PORTS = [80, 8080, 8880, 2052, 2082, 2086, 2095] as const;

export const FINGERPRINTS: FingerprintType[] = [
  'chrome',
  'firefox',
  'safari',
  'ios',
  'android',
  'edge',
  'randomized',
];

export const ANTI_DPI_FINGERPRINTS: readonly AntiDpiFingerprintType[] = [
  '',
  'unsafe',
  ...FINGERPRINTS,
];

export const CIPHER_SUITES_PRESETS: readonly {
  id: string;
  label: string;
  value: string;
}[] = [
  {
    id: 'semi-python',
    label: 'semi-python-cipherSuites',
    value:
      'TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384:TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384:TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256:TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256:TLS_ECDHE_ECDSA_WITH_CHACHA20_POLY1305_SHA256:TLS_ECDHE_RSA_WITH_CHACHA20_POLY1305_SHA256:TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA:TLS_ECDHE_RSA_WITH_AES_256_CBC_SHA:TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA256:TLS_ECDHE_RSA_WITH_AES_128_CBC_SHA256',
  },
  {
    id: 'real-firefox',
    label: 'real-firefox-cipherSuites',
    value:
      'TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256:TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256:TLS_ECDHE_ECDSA_WITH_CHACHA20_POLY1305_SHA256:TLS_ECDHE_RSA_WITH_CHACHA20_POLY1305_SHA256:TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384:TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384:TLS_ECDHE_RSA_WITH_AES_128_CBC_SHA:TLS_ECDHE_RSA_WITH_AES_256_CBC_SHA:TLS_RSA_WITH_AES_128_GCM_SHA256:TLS_RSA_WITH_AES_256_GCM_SHA384:TLS_RSA_WITH_AES_128_CBC_SHA:TLS_RSA_WITH_AES_256_CBC_SHA',
  },
] as const;

export const FINAL_MASK_PRESETS: readonly {
  id: string;
  label: string;
  value: string;
}[] = [
  {
    id: 'tlshello-0-len',
    label: 'tlshello-0-len (0-104-1-0-0-114-1-1-11)',
    value: JSON.stringify(
      {
        tcp: [
          {
            type: 'fragment',
            settings: {
              packets: 'tlshello',
              lengths: ['0', '104', '1'],
              delays: ['0'],
              maxSplit: '0',
            },
          },
          {
            type: 'fragment',
            settings: {
              packets: '1-1',
              lengths: ['114', '1'],
              delays: ['1'],
              maxSplit: '11',
            },
          },
        ],
      },
      null,
      2,
    ),
  },
  {
    id: 'tlshello',
    label: 'tlshello (6-98-1-0-0-114-1-1-11)',
    value: JSON.stringify(
      {
        tcp: [
          {
            type: 'fragment',
            settings: {
              packets: 'tlshello',
              lengths: ['6', '98', '1'],
              delays: ['0'],
              maxSplit: '0',
            },
          },
          {
            type: 'fragment',
            settings: {
              packets: '1-1',
              lengths: ['114', '1'],
              delays: ['1'],
              maxSplit: '11',
            },
          },
        ],
      },
      null,
      2,
    ),
  },
  {
    id: 'udp-noise',
    label: 'udp-noise (rnd-24-1200-1230)',
    value: JSON.stringify(
      {
        udp: [
          {
            type: 'noise',
            settings: {
              reset: '28',
              noise: Array.from({ length: 24 }, () => ({
                rand: '1200-1230',
                delay: '10',
              })),
            },
          },
        ],
      },
      null,
      2,
    ),
  },
  {
    id: 'merge',
    label: 'merge',
    value: JSON.stringify(
      {
        tcp: [
          {
            type: 'merge',
            settings: {
              times: 100,
              delayMs: 30,
              maxBytes: 16384,
            },
          },
        ],
      },
      null,
      2,
    ),
  },
] as const;

export const DIAL_MODE_PRESETS: readonly {
  id: string;
  label: string;
  value: string;
}[] = [
  { id: 'oob-0', label: 'oob.0', value: 'oob.0' },
  { id: 'oob-0-0', label: 'oob.0,0', value: 'oob.0,0' },
  { id: 'ttl-10', label: 'ttl.10', value: 'ttl.10' },
  {
    id: 'decoy-chatgpt',
    label: 'Decoy222.auto.chatgpt.com',
    value: 'Decoy222.auto.chatgpt.com',
  },
] as const;

export const PSIPHON_AETHER_PORT = 10819;
export const PSIPHON_SECONDARY_SOCKS_PORT = 10822;

export const PSIPHON_CHAIN_DIRECTIONS: readonly PsiphonChainDirection[] = [
  'worker-to-psiphon',
  'psiphon-to-worker',
] as const;

export const PSIPHON_MODES: readonly PsiphonMode[] = ['auto', 'cdn', 'direct'] as const;

export const PSIPHON_TACTICS: readonly PsiphonTactics[] = ['auto', 'off', 'on'] as const;

export const PSIPHON_CDN_SETS: readonly { id: PsiphonCdnSet; label: string }[] = [
  { id: 'cloudflare', label: 'Cloudflare' },
  { id: 'fastly', label: 'Fastly' },
  { id: 'cloudfront', label: 'CloudFront' },
  { id: 'psiphon-akamai', label: 'Psiphon Akamai' },
  { id: 'psiphon-bunny', label: 'Psiphon Bunny' },
  { id: 'vercel', label: 'Vercel' },
  { id: 'github', label: 'GitHub' },
  { id: 'curated-fronting', label: 'Curated Fronting' },
  { id: 'legacy-android-overrides', label: 'Legacy Android Overrides' },
] as const;

export const PSIPHON_REGION_PRESETS: readonly { code: string; label: string }[] = [
  { code: '', label: 'Auto (Best)' },
  { code: 'DE', label: 'Germany (DE)' },
  { code: 'NL', label: 'Netherlands (NL)' },
  { code: 'US', label: 'United States (US)' },
  { code: 'GB', label: 'United Kingdom (GB)' },
  { code: 'FR', label: 'France (FR)' },
  { code: 'CA', label: 'Canada (CA)' },
  { code: 'CH', label: 'Switzerland (CH)' },
  { code: 'AT', label: 'Austria (AT)' },
  { code: 'SE', label: 'Sweden (SE)' },
  { code: 'FI', label: 'Finland (FI)' },
  { code: 'NO', label: 'Norway (NO)' },
  { code: 'DK', label: 'Denmark (DK)' },
  { code: 'PL', label: 'Poland (PL)' },
  { code: 'CZ', label: 'Czechia (CZ)' },
  { code: 'IT', label: 'Italy (IT)' },
  { code: 'ES', label: 'Spain (ES)' },
  { code: 'BE', label: 'Belgium (BE)' },
  { code: 'IE', label: 'Ireland (IE)' },
  { code: 'RO', label: 'Romania (RO)' },
  { code: 'BG', label: 'Bulgaria (BG)' },
  { code: 'HU', label: 'Hungary (HU)' },
  { code: 'EE', label: 'Estonia (EE)' },
  { code: 'JP', label: 'Japan (JP)' },
  { code: 'SG', label: 'Singapore (SG)' },
  { code: 'AU', label: 'Australia (AU)' },
  { code: 'IN', label: 'India (IN)' },
] as const;

export const DEFAULT_WARP_ENDPOINTS = [
  '162.159.192.1:2408',
  '162.159.193.10:2408',
  '162.159.195.1:2408',
  '188.114.96.3:2408',
  '188.114.97.3:2408',
  '[2606:4700:d0::a29f:c001]:2408',
];

export const DEFAULT_WARP_PEER_PUBLIC_KEY =
  'bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wPfgyo=';

export const DEFAULT_DOH_UPSTREAM = 'https://cloudflare-dns.com/dns-query';

export const ANTI_SANCTION_DNS_PRESETS: readonly {
  id: string;
  label: string;
  dns: string;
}[] = [
  { id: 'shecan-doh', label: 'Shecan (DoH)', dns: 'https://free.shecan.ir/dns-query' },
  { id: 'shecan-udp', label: 'Shecan (UDP)', dns: '178.22.122.100' },
  { id: '403-doh', label: '403.online (DoH)', dns: 'https://dns.403.online/dns-query' },
  { id: '403-udp', label: '403.online (UDP)', dns: '10.202.10.202' },
  { id: 'begzar-udp', label: 'Begzar (UDP)', dns: '185.55.226.26' },
  { id: 'electro-udp', label: 'Electro (UDP)', dns: '78.157.42.100' },
  { id: 'radar-udp', label: 'Radar Game (UDP)', dns: '10.202.10.10' },
] as const;

export const DEFAULT_SANCTIONED_DOMAINS: readonly string[] = [
  'docker.io',
  'docker.com',
  'gitlab.com',
  'npmjs.org',
  'pypi.org',
  'android.com',
  'firebase.google.com',
  'dl.google.com',
  'gcr.io',
  'quay.io',
  'gradle.org',
  'maven.org',
  'jetbrains.com',
  'nvidia.com',
  'amd.com',
  'intel.com',
  'oracle.com',
  'unity3d.com',
  'unrealengine.com',
  'epicgames.com',
  'ea.com',
  'ubisoft.com',
  'xboxlive.com',
  'playstation.net',
  'coursera.org',
  'udemy.com',
  'kaggle.com',
  'huggingface.co',
  'openai.com',
  'claude.ai',
  'gemini.google.com',
  'spotify.com',
  'adobe.com',
  'figma.com',
  'zoom.us',
  'slack.com',
  'atlassian.com',
  'bitbucket.org',
  'vercel.com',
  'digitalocean.com',
] as const;

export const DEFAULT_NAT64_PREFIX = '2602:fc59:b0:64::';

export const SESSION_COOKIE_NAME = 'vasl_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const RATE_LIMIT_MAX_ATTEMPTS = 8;
export const RATE_LIMIT_WINDOW_SECONDS = 300; // 5 minutes
