import {
  ANTI_DPI_FINGERPRINTS,
  FINGERPRINTS,
  NON_TLS_PORTS,
  PSIPHON_CDN_SETS,
  PSIPHON_CHAIN_DIRECTIONS,
  PSIPHON_MODES,
  PSIPHON_TACTICS,
  TLS_PORTS,
} from './constants';
import type { PanelSettings } from './types';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const IPV4_REGEX =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

const IPV6_REGEX = /^\[?[0-9a-fA-F:]+\]?$/;

const DOMAIN_REGEX =
  /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

const PATH_SEGMENT_REGEX = /^[a-zA-Z0-9_-]{2,64}$/;
const SUB_TOKEN_REGEX = /^[A-Za-z0-9]{16}$/;

const RANGE_REGEX = /^\d+(?:-\d+)?$/;

export function isValidSubToken(value: string): boolean {
  return SUB_TOKEN_REGEX.test(value.trim());
}

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function isValidIPv4(value: string): boolean {
  return IPV4_REGEX.test(value.trim());
}

export function isValidIPv6(value: string): boolean {
  const clean = value.trim().replace(/^\[|\]$/g, '');
  if (!clean.includes(':') || !IPV6_REGEX.test(clean)) return false;
  const parts = clean.split(':');
  return parts.length >= 3 && parts.length <= 8;
}

export function isValidDomain(value: string): boolean {
  return DOMAIN_REGEX.test(value.trim());
}

export function isValidIpOrDomain(value: string): boolean {
  const v = value.trim();
  return isValidIPv4(v) || isValidIPv6(v) || isValidDomain(v);
}

export function isValidHostPort(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;

  // Bracketed IPv6 with optional port: [2606:...]:443
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    if (closeIdx === -1) return false;
    const ip = trimmed.slice(1, closeIdx);
    if (!isValidIPv6(ip)) return false;
    const rest = trimmed.slice(closeIdx + 1);
    if (!rest) return true;
    if (!rest.startsWith(':')) return false;
    const port = Number(rest.slice(1));
    return Number.isInteger(port) && port >= 1 && port <= 65535;
  }

  // Raw IPv6 without port
  const colonCount = (trimmed.match(/:/g) || []).length;
  if (colonCount > 1) {
    return isValidIPv6(trimmed);
  }

  // IPv4 or domain with optional :port
  const [host, portStr] = trimmed.split(':');
  if (!isValidIPv4(host) && !isValidDomain(host)) return false;
  if (portStr === undefined) return true;
  const port = Number(portStr);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export function isValidChainProxyUri(uri: string): boolean {
  const trimmed = uri.trim();
  if (!trimmed) return true;
  return /^(vless|trojan|ss|socks|socks5|http|https):\/\//i.test(trimmed);
}

export function isValidDnsServer(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (isValidIPv4(trimmed) || isValidIPv6(trimmed)) return true;

  if (!/^(https|tls|tcp|udp):\/\//i.test(trimmed)) {
    return false;
  }

  try {
    const normalized = trimmed.replace(/^(tls|tcp|udp):\/\//i, 'https://');
    const url = new URL(normalized);
    return Boolean(url.hostname) && isValidIpOrDomain(url.hostname);
  } catch {
    return false;
  }
}

export function sanitizePathSegment(path: string): string {
  return path.trim().replace(/^\/+|\/+$/g, '');
}

export function parseFinalMaskJson(raw: string): Record<string, unknown> | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function normalizeCipherSuites(raw: string): string {
  return raw
    .split(':')
    .map((token) => token.trim())
    .filter(Boolean)
    .join(':');
}

export function isValidCipherSuites(raw: string): boolean {
  const tokens = raw
    .split(':')
    .map((token) => token.trim())
    .filter(Boolean);
  return tokens.length >= 1 && tokens.every((token) => /^[A-Za-z0-9_]+$/.test(token));
}

export function validateSettings(settings: PanelSettings): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!PATH_SEGMENT_REGEX.test(sanitizePathSegment(settings.panelPath))) {
    errors.panelPath = 'Panel path must be 2-64 alphanumeric, dash, or underscore characters.';
  }

  if (!PATH_SEGMENT_REGEX.test(sanitizePathSegment(settings.subPath))) {
    errors.subPath = 'Subscription path must be 2-64 alphanumeric, dash, or underscore characters.';
  }

  if (sanitizePathSegment(settings.panelPath) === sanitizePathSegment(settings.subPath)) {
    errors.subPath = 'Subscription path must be different from panel path.';
  }

  if (!isValidSubToken(settings.subToken || '')) {
    errors.subToken = 'Subscription token must be exactly 16 alphanumeric characters.';
  }

  if (!isValidUuid(settings.uuid)) {
    errors.uuid = 'UUID must be a valid RFC 4122 UUID.';
  }

  if (settings.trojanEnabled && settings.trojanPassword.trim().length < 6) {
    errors.trojanPassword = 'Trojan password must be at least 6 characters.';
  }

  if (!settings.wsPath.startsWith('/')) {
    errors.wsPath = 'WebSocket path must start with "/".';
  }

  if (settings.earlyData < 0 || settings.earlyData > 8192) {
    errors.earlyData = 'Early data must be between 0 and 8192 bytes.';
  }

  if (!FINGERPRINTS.includes(settings.fingerprint)) {
    errors.fingerprint = 'Unsupported uTLS fingerprint.';
  }

  const validTls = new Set<number>(TLS_PORTS);
  if (settings.tlsPorts.length === 0 || settings.tlsPorts.some((p) => !validTls.has(p))) {
    errors.tlsPorts = 'Select at least one valid Cloudflare TLS port.';
  }

  const validNonTls = new Set<number>(NON_TLS_PORTS);
  if (settings.enableNonTls && settings.nonTlsPorts.some((p) => !validNonTls.has(p))) {
    errors.nonTlsPorts = 'Invalid Cloudflare Non-TLS port selected.';
  }

  for (const ip of settings.cleanIPs) {
    if (!isValidIpOrDomain(ip)) {
      errors.cleanIPs = `Invalid clean IP or domain: ${ip}`;
      break;
    }
  }

  for (const domain of settings.cleanDomains) {
    if (!isValidDomain(domain)) {
      errors.cleanDomains = `Invalid clean domain: ${domain}`;
      break;
    }
  }

  for (const pip of settings.proxyIPs) {
    if (!isValidHostPort(pip)) {
      errors.proxyIPs = `Invalid ProxyIP entry: ${pip}`;
      break;
    }
  }

  if (settings.outboundMode === 'nat64' && !settings.nat64Prefix.includes(':')) {
    errors.nat64Prefix = 'NAT64 prefix must be a valid IPv6 prefix (e.g., 2602:fc59:b0:64::).';
  }

  if (!isValidChainProxyUri(settings.chainProxyUri)) {
    errors.chainProxyUri =
      'Chain proxy URI must start with vless://, trojan://, ss://, socks://, or http://.';
  }

  if (!ANTI_DPI_FINGERPRINTS.includes(settings.antiDpiTls.fingerprint)) {
    errors.antiDpiFingerprint = 'Unsupported Anti-DPI TLS fingerprint.';
  }

  if (settings.antiDpiTls.cipherSuitesEnabled) {
    if (settings.antiDpiTls.fingerprint !== 'unsafe') {
      errors.antiDpiFingerprint =
        'Cipher Suites only apply with the "unsafe" fingerprint in Xray.';
    }
    if (!isValidCipherSuites(settings.antiDpiTls.cipherSuites)) {
      errors.antiDpiCipherSuites =
        'Cipher Suites must be a colon-separated list of valid TLS cipher suite names.';
    }
  }

  if (settings.finalMask.enabled) {
    if (!parseFinalMaskJson(settings.finalMask.rawJson)) {
      errors.finalMaskJson = 'finalMask must be a valid JSON object (e.g., {"tcp": [...]}).';
    }
  }

  if (settings.dialMode.enabled) {
    if (!settings.dialMode.mode.trim() || /[\r\n]/.test(settings.dialMode.mode)) {
      errors.dialMode = 'dialMode must be a non-empty single-line value (e.g., oob.0, ttl.10).';
    }
  }

  const psiphon = settings.psiphon;
  if (!PSIPHON_CHAIN_DIRECTIONS.includes(psiphon.chainDirection)) {
    errors.psiphonChainDirection =
      'Psiphon chain direction must be worker-to-psiphon or psiphon-to-worker.';
  }

  if (!PSIPHON_MODES.includes(psiphon.mode)) {
    errors.psiphonMode = 'Psiphon mode must be auto, cdn, or direct.';
  }

  if (!PSIPHON_TACTICS.includes(psiphon.tactics)) {
    errors.psiphonTactics = 'Psiphon tactics must be auto, off, or on.';
  }

  const trimmedRegion = (psiphon.region ?? '').trim();
  if (trimmedRegion && !/^[A-Za-z]{2}$/.test(trimmedRegion)) {
    errors.psiphonRegion = 'Psiphon region must be empty or a 2-letter ISO country code.';
  }

  const validCdnSets = new Set<string>(PSIPHON_CDN_SETS.map((item) => item.id));
  if (
    !Array.isArray(psiphon.cdnSets) ||
    psiphon.cdnSets.some((item) => typeof item !== 'string' || !validCdnSets.has(item))
  ) {
    errors.psiphonCdnSets = 'Invalid Psiphon CDN set selected.';
  }

  const rawCdnIps = psiphon.cdnIps ?? '';
  if (psiphon.mode !== 'direct' && rawCdnIps.trim()) {
    if (/[\r\n"'`]/.test(rawCdnIps)) {
      errors.psiphonCdnIps =
        'Psiphon CDN IPs must be a comma-separated list of valid IPv4/IPv6 addresses without quotes or newlines.';
    } else {
      const entries = rawCdnIps
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean);
      if (entries.length === 0) {
        errors.psiphonCdnIps =
          'Psiphon CDN IPs must be a comma-separated list of valid IPv4/IPv6 addresses.';
      } else {
        for (const entry of entries) {
          if (
            entry.startsWith('-') ||
            /[\s"'`]/.test(entry) ||
            (!isValidIPv4(entry) && !isValidIPv6(entry))
          ) {
            errors.psiphonCdnIps = `Invalid Psiphon CDN IP entry: ${entry}`;
            break;
          }
        }
      }
    }
  }

  const rawCdnSni = psiphon.cdnSni ?? '';
  const trimmedCdnSni = rawCdnSni.trim();
  if (psiphon.mode !== 'direct' && trimmedCdnSni) {
    if (
      /[\r\n"'`]/.test(rawCdnSni) ||
      trimmedCdnSni.startsWith('-') ||
      /[\s"'`]/.test(trimmedCdnSni) ||
      !isValidDomain(trimmedCdnSni)
    ) {
      errors.psiphonCdnSni =
        'Psiphon CDN SNI must be a valid domain name without spaces, quotes, or leading "-".';
    }
  }

  if (settings.fragment.enabled) {
    if (!RANGE_REGEX.test(settings.fragment.length)) {
      errors.fragmentLength = 'Fragment length must be a number or min-max range (e.g., 100-200).';
    }
    if (!RANGE_REGEX.test(settings.fragment.interval)) {
      errors.fragmentInterval = 'Fragment interval must be a number or min-max range (e.g., 10-20).';
    }
  }

  if (settings.camouflage.mode === 'reverse-proxy') {
    try {
      const url = new URL(settings.camouflage.fallbackUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        errors.fallbackUrl = 'Fallback URL must use http:// or https://.';
      }
    } catch {
      errors.fallbackUrl = 'Fallback URL must be a valid URL when Reverse Proxy mode is enabled.';
    }
  }

  if (settings.antiSanction.enabled && settings.antiSanction.mode === 'direct-dns') {
    if (!isValidDnsServer(settings.antiSanction.dns)) {
      errors.antiSanctionDns =
        'Anti-Sanction DNS must be a valid IPv4/IPv6 address or https://, tls://, tcp://, udp:// URL.';
    }
  }

  for (const domain of settings.antiSanction.customDomains) {
    if (!isValidDomain(domain)) {
      errors.antiSanctionDomains = `Invalid Anti-Sanction domain: ${domain}`;
      break;
    }
  }

  if (settings.updateIntervalHours < 1 || settings.updateIntervalHours > 168) {
    errors.updateIntervalHours = 'Update interval must be between 1 and 168 hours.';
  }

  return errors;
}

const TELEGRAM_BOT_TOKEN_REGEX = /^\d{5,20}:[A-Za-z0-9_-]{20,100}$/;
const TELEGRAM_CHAT_ID_REGEX = /^-?\d{1,20}$/;
const TELEGRAM_WEBHOOK_SECRET_REGEX = /^[A-Za-z0-9_-]{16,256}$/;

export function isValidTelegramBotToken(token: string): boolean {
  return TELEGRAM_BOT_TOKEN_REGEX.test(token.trim());
}

export function isValidTelegramChatId(chatId: string): boolean {
  return TELEGRAM_CHAT_ID_REGEX.test(chatId.trim());
}

export function isValidTelegramWebhookSecret(secret: string): boolean {
  return TELEGRAM_WEBHOOK_SECRET_REGEX.test(secret.trim());
}

export function parseTelegramChatIds(raw: string | readonly string[] | undefined | null): string[] {
  if (!raw) return [];
  const items = typeof raw === 'string' ? raw.split(/[\s,]+/) : raw;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const cleaned = String(item).trim();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

export function maskTelegramBotToken(token: string): string {
  const trimmed = token.trim();
  if (!trimmed) return '';
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx === -1) {
    return trimmed.length <= 4 ? '••••' : `••••${trimmed.slice(-4)}`;
  }
  const botId = trimmed.slice(0, colonIdx);
  const secretPart = trimmed.slice(colonIdx + 1);
  const suffix = secretPart.length > 4 ? secretPart.slice(-4) : '';
  return `${botId}:••••${suffix}`;
}
