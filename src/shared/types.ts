// Shared contracts for Vasl Panel across Backend (Cloudflare Workers/Pages), Frontend (Preact SPA), Tests, and Docs.

export type OutboundMode = 'direct' | 'proxyip' | 'nat64' | 'socks5' | 'http';

export type FingerprintType =
  | 'chrome'
  | 'firefox'
  | 'safari'
  | 'ios'
  | 'android'
  | 'edge'
  | 'randomized';

export type NoiseType = 'rand' | 'base64' | 'str';
export type NoiseApplyTo = 'ip' | 'ipv4' | 'ipv6';
export type CamouflageMode = 'template' | 'reverse-proxy';
export type CamouflageTemplate = 'blog' | 'maintenance' | 'nginx';
export type SubscriptionCore = 'normal' | 'xray' | 'singbox' | 'clash' | 'anti-dpi' | 'sni-spoof' | 'warp';
export type XrayRoutingProfile = 'standard' | 'pattng';
export type WarpOutputCore = 'xray' | 'singbox' | 'clash' | 'wg' | 'amnezia';
export type AntiSanctionMode = 'direct-dns' | 'proxy';
export type PsiphonChainDirection = 'worker-to-psiphon' | 'psiphon-to-worker';
export type PsiphonMode = 'auto' | 'cdn' | 'direct';
export type PsiphonTactics = 'auto' | 'off' | 'on';
export type PsiphonCdnSet =
  | 'cloudflare'
  | 'fastly'
  | 'cloudfront'
  | 'psiphon-akamai'
  | 'psiphon-bunny'
  | 'vercel'
  | 'github'
  | 'curated-fronting'
  | 'legacy-android-overrides';

export interface PsiphonConfig {
  chainDirection: PsiphonChainDirection;
  region: string;
  mode: PsiphonMode;
  cdnSets: PsiphonCdnSet[];
  cdnIps: string;
  cdnSni: string;
  tactics: PsiphonTactics;
  useBundledList: boolean;
}

export interface Env {
  PANEL_KV?: KVNamespace;
  ASSETS?: Fetcher;
  UUID?: string;
  TROJAN_PASSWORD?: string;
  ADMIN_PASSWORD?: string;
  PANEL_PATH?: string;
  SUB_PATH?: string;
  PROXY_IP?: string;
  FALLBACK_URL?: string;
  TG_BOT_TOKEN?: string;
  TG_CHAT_ID?: string;
  TG_WEBHOOK_SECRET?: string;
  SESSION_SECRET?: string;
}

export interface WarpAccount {
  id: string;
  privateKey: string;
  publicKey: string;
  peerPublicKey: string;
  ipv4: string;
  ipv6: string;
  reserved: [number, number, number];
  clientId: string;
  mtu: number;
  createdAt: string;
}

export interface WarpProConfig {
  enabled: boolean;
  jc: number;
  jmin: number;
  jmax: number;
  s1: number;
  s2: number;
  h1: number;
  h2: number;
  h3: number;
  h4: number;
}

export interface WarpConfig {
  enabled: boolean;
  endpoints: string[];
  primaryAccount: WarpAccount | null;
  secondaryAccount: WarpAccount | null;
  wowEnabled: boolean;
  pro: WarpProConfig;
}

export type AntiDpiFingerprintType = '' | 'unsafe' | FingerprintType;

export interface AntiDpiTlsConfig {
  fingerprint: AntiDpiFingerprintType;
  cipherSuitesEnabled: boolean;
  cipherSuites: string;
}

export interface FinalMaskConfig {
  enabled: boolean;
  rawJson: string;
}

export interface DialModeConfig {
  enabled: boolean;
  mode: string;
}

export interface FragmentConfig {
  enabled: boolean;
  packets: string;
  length: string;
  interval: string;
}

export interface NoiseConfig {
  enabled: boolean;
  type: NoiseType;
  packet: string;
  delay: string;
  applyTo: NoiseApplyTo;
}

export interface MuxConfig {
  enabled: boolean;
  concurrency: number;
}

export interface RoutingConfig {
  bypassLan: boolean;
  bypassIran: boolean;
  bypassChina: boolean;
  bypassRussia: boolean;
  blockAds: boolean;
  blockMalware: boolean;
  blockPhishing: boolean;
  blockPorn: boolean;
  blockQuic: boolean;
  customBypassDomains: string[];
  customBypassIPs: string[];
  customBlockDomains: string[];
  customBlockIPs: string[];
  customProxyDomains: string[];
  customProxyIPs: string[];
}

export interface DnsConfig {
  remoteDns: string;
  localDns: string;
  fakeDns: boolean;
  dohUpstream: string;
}

export interface AntiSanctionConfig {
  enabled: boolean;
  mode: AntiSanctionMode;
  dns: string;
  useBuiltInDomains: boolean;
  customDomains: string[];
}

export interface CamouflageConfig {
  mode: CamouflageMode;
  templateName: CamouflageTemplate;
  fallbackUrl: string;
}

export interface PanelSettings {
  version: number;
  // Security & secret routes
  panelPath: string;
  subPath: string;
  subToken: string;
  // Core proxy protocols
  vlessEnabled: boolean;
  trojanEnabled: boolean;
  uuid: string;
  trojanPassword: string;
  wsPath: string;
  earlyData: number;
  // Clean IPs & TLS tuning
  cleanIPs: string[];
  cleanDomains: string[];
  tlsPorts: number[];
  nonTlsPorts: number[];
  enableNonTls: boolean;
  fingerprint: FingerprintType;
  alpn: string[];
  randomizeSni: boolean;
  allowInsecure: boolean;
  echEnabled: boolean;
  echConfig: string;
  // Worker-side outbound engine
  outboundMode: OutboundMode;
  proxyIPs: string[];
  nat64Prefix: string;
  socks5Proxy: string;
  httpProxy: string;
  // Client-side chain proxy
  chainProxyUri: string;
  // Anti-DPI
  antiDpiTls: AntiDpiTlsConfig;
  finalMask: FinalMaskConfig;
  dialMode: DialModeConfig;
  psiphon: PsiphonConfig;
  fragment: FragmentConfig;
  noise: NoiseConfig;
  mux: MuxConfig;
  // WARP & WARP Pro
  warp: WarpConfig;
  // Routing & DNS
  routing: RoutingConfig;
  dns: DnsConfig;
  antiSanction: AntiSanctionConfig;
  // Camouflage & Profile Metadata
  camouflage: CamouflageConfig;
  profileTitle: string;
  updateIntervalHours: number;
}

export interface AuthState {
  passwordHash: string;
  salt: string;
  sessionSecret: string;
  updatedAt: string;
}

export type TelegramConfigSource = 'kv' | 'env' | 'none';

export interface TelegramStoredConfig {
  enabled: boolean;
  botToken: string;
  allowedChatIds: string[];
  webhookSecret: string;
  updatedAt: string;
}

export interface TelegramPublicConfig {
  enabled: boolean;
  source: TelegramConfigSource;
  hasBotToken: boolean;
  maskedBotToken: string;
  hasWebhookSecret: boolean;
  allowedChatIds: string[];
  webhookUrl: string;
  updatedAt: string | null;
  ready: boolean;
}

export interface TelegramConfigUpdatePayload {
  enabled?: boolean;
  botToken?: string;
  clearBotToken?: boolean;
  allowedChatIds?: string[];
}

export interface TelegramWebhookInfo {
  url: string;
  hasCustomCertificate: boolean;
  pendingUpdateCount: number;
  lastErrorDate: number | null;
  lastErrorMessage: string | null;
  maxConnections: number | null;
  allowedUpdates: string[];
  matchesCurrentHost: boolean;
}

export interface ChainProxyParsed {
  protocol: 'vless' | 'trojan' | 'shadowsocks' | 'socks' | 'http';
  address: string;
  port: number;
  uuid?: string;
  password?: string;
  username?: string;
  method?: string;
  network?: string;
  security?: string;
  sni?: string;
  host?: string;
  path?: string;
  fingerprint?: string;
  alpn?: string[];
  publicKey?: string;
  shortId?: string;
  flow?: string;
  remark?: string;
}

export interface PanelStatusResponse {
  appName: string;
  version: string;
  isInitialized: boolean;
  authenticated: boolean;
  kvBound: boolean;
  colo: string;
  hostname: string;
  panelPath: string;
  telegramEnabled: boolean;
  protocols: {
    vless: boolean;
    trojan: boolean;
    warp: boolean;
    doh: boolean;
  };
}

export interface SubscriptionUrls {
  auto: string;
  normal: string;
  xray: string;
  singbox: string;
  clash: string;
  antiDpi: string;
  sniSpoof: string;
  pattngXray: string;
  pattngAntiDpi: string;
  pattngSniSpoof: string;
  pattngPsiphonXray: string;
  pattngPsiphonAntiDpi: string;
  pattngPsiphonSniSpoof: string;
  pattngWarp: string;
  warpXray: string;
  warpSingbox: string;
  warpClash: string;
  warpWireguard: string;
  warpAmnezia: string;
  doh: string;
}

export interface ProxyCheckResult {
  target: string;
  ok: boolean;
  latencyMs: number;
  error?: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  details?: Record<string, string>;
}
