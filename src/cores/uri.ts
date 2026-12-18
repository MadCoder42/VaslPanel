import { bytesToBase64 } from '../auth/crypto';
import type { PanelSettings } from '../shared/types';

const textEncoder = new TextEncoder();

export interface GeneratedNodeEndpoint {
  id: string;
  protocol: 'vless' | 'trojan';
  address: string;
  port: number;
  tls: boolean;
  host: string;
  sni: string;
  wsPath: string;
  wsPathWithEd: string;
  label: string;
}

export const DEFAULT_WS_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function randomizeHostnameCase(hostname: string): string {
  const clean = hostname.trim();
  const letterIndices: number[] = [];
  const chars = Array.from(clean);

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      letterIndices.push(i);
    }
  }

  if (letterIndices.length === 0) return clean;

  let upperCount = 0;
  let lowerCount = 0;

  for (const idx of letterIndices) {
    const toUpper = Math.random() >= 0.5;
    chars[idx] = toUpper ? chars[idx].toUpperCase() : chars[idx].toLowerCase();
    if (toUpper) upperCount++;
    else lowerCount++;
  }

  // Guarantee mixed case whenever at least 2 ASCII letters exist (BPB-style SNI anti-DPI)
  if (letterIndices.length >= 2) {
    if (upperCount === 0) {
      const idx = letterIndices[Math.floor(Math.random() * letterIndices.length)];
      chars[idx] = chars[idx].toUpperCase();
    } else if (lowerCount === 0) {
      const idx = letterIndices[Math.floor(Math.random() * letterIndices.length)];
      chars[idx] = chars[idx].toLowerCase();
    }
  }

  return chars.join('');
}

export function getWsAlpn(alpn: string[]): string[] {
  // WebSocket (RFC 6455 HTTP/1.1 Upgrade) fails with EOF if Cloudflare negotiates h2/h3 ALPN.
  const filtered = alpn.filter((a) => a === 'http/1.1');
  return filtered.length > 0 ? filtered : ['http/1.1'];
}

const SESSION_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function generateRandomSessionSegment(length = 6): string {
  let out = 's';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      out += SESSION_ALPHABET[bytes[i] % SESSION_ALPHABET.length];
    }
    return out;
  }
  for (let i = 0; i < length; i++) {
    out += SESSION_ALPHABET[Math.floor(Math.random() * SESSION_ALPHABET.length)];
  }
  return out;
}

export function appendRandomWsSession(wsPath: string): string {
  const normalized = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  const qIndex = normalized.indexOf('?');
  const rawPath = qIndex >= 0 ? normalized.slice(0, qIndex) : normalized;
  const query = qIndex >= 0 ? normalized.slice(qIndex) : '';
  const cleanBase = rawPath.replace(/\/+$/, '');
  const segment = generateRandomSessionSegment(6);
  return `${cleanBase}/${segment}${query}`;
}

export function formatEffectiveWsPath(wsPath: string, earlyData: number): string {
  const base = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  if (earlyData > 0) {
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}ed=${earlyData}`;
  }
  return base;
}

export function formatUriHost(address: string): string {
  const clean = address.trim().replace(/^\[|\]$/g, '');
  return clean.includes(':') ? `[${clean}]` : clean;
}

export function buildNodeEndpoints(
  settings: PanelSettings,
  workerHost: string,
): GeneratedNodeEndpoint[] {
  const rawTargets: string[] = [];
  for (const ip of settings.cleanIPs) {
    const t = ip.trim();
    if (t && !rawTargets.includes(t)) rawTargets.push(t);
  }
  for (const domain of settings.cleanDomains) {
    const t = domain.trim();
    if (t && !rawTargets.includes(t)) rawTargets.push(t);
  }
  if (rawTargets.length === 0) {
    rawTargets.push(workerHost);
  }

  const protocols: Array<'vless' | 'trojan'> = [];
  if (settings.vlessEnabled) protocols.push('vless');
  if (settings.trojanEnabled) protocols.push('trojan');
  if (protocols.length === 0) protocols.push('vless');

  const ports: Array<{ port: number; tls: boolean }> = [];
  for (const port of settings.tlsPorts) {
    ports.push({ port, tls: true });
  }
  if (settings.enableNonTls) {
    for (const port of settings.nonTlsPorts) {
      ports.push({ port, tls: false });
    }
  }
  if (ports.length === 0) {
    ports.push({ port: 443, tls: true });
  }

  const endpoints: GeneratedNodeEndpoint[] = [];
  let idx = 1;

  for (const protocol of protocols) {
    for (const target of rawTargets) {
      const cleanAddress = target.replace(/^\[|\]$/g, '');
      for (const { port, tls } of ports) {
        const protoLabel = protocol.toUpperCase();
        const modeLabel = tls ? 'TLS' : 'WS';
        const label = `${settings.profileTitle} | ${protoLabel} ${cleanAddress}:${port} ${modeLabel}`;
        const effectiveSni = settings.randomizeSni
          ? randomizeHostnameCase(workerHost)
          : workerHost;
        const wsPath = appendRandomWsSession(settings.wsPath);
        const wsPathWithEd = formatEffectiveWsPath(wsPath, settings.earlyData);
        endpoints.push({
          id: `proxy-${idx++}`,
          protocol,
          address: cleanAddress,
          port,
          tls,
          host: workerHost,
          sni: effectiveSni,
          wsPath,
          wsPathWithEd,
          label,
        });
      }
    }
  }

  return endpoints;
}

export function generateNormalUris(settings: PanelSettings, host: string): string[] {
  const endpoints = buildNodeEndpoints(settings, host);
  const uris: string[] = [];

  for (const node of endpoints) {
    const uriHost = formatUriHost(node.address);
    const params = new URLSearchParams();
    params.set('type', 'ws');
    params.set('host', node.host);
    params.set('path', node.wsPathWithEd);

    if (node.protocol === 'vless') {
      params.set('encryption', 'none');
    }

    if (node.tls) {
      params.set('security', 'tls');
      params.set('sni', node.sni);
      params.set('fp', settings.fingerprint);
      const wsAlpn = getWsAlpn(settings.alpn);
      if (wsAlpn.length > 0) {
        params.set('alpn', wsAlpn.join(','));
      }
      if (settings.allowInsecure) {
        params.set('allowInsecure', '1');
      }
    } else {
      params.set('security', 'none');
    }

    const credential =
      node.protocol === 'vless'
        ? encodeURIComponent(settings.uuid)
        : encodeURIComponent(settings.trojanPassword);

    const remark = encodeURIComponent(node.label);
    uris.push(`${node.protocol}://${credential}@${uriHost}:${node.port}?${params.toString()}#${remark}`);
  }

  return uris;
}

export function generateNormalBase64(settings: PanelSettings, host: string): string {
  const uris = generateNormalUris(settings, host);
  return bytesToBase64(textEncoder.encode(uris.join('\n')));
}
