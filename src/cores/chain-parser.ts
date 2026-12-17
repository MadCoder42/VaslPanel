import { base64UrlToBytes } from '../auth/crypto';
import type { ChainProxyParsed } from '../shared/types';

const textDecoder = new TextDecoder();

function safeDecode(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

function decodeBase64String(input: string): string | null {
  try {
    const cleaned = input.trim();
    if (!cleaned) return null;
    const bytes = base64UrlToBytes(cleaned);
    return textDecoder.decode(bytes);
  } catch {
    return null;
  }
}

function stripBrackets(host: string): string {
  return host.replace(/^\[|\]$/g, '');
}

function parseAlpnParam(alpn: string | null): string[] | undefined {
  if (!alpn) return undefined;
  const list = alpn
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}

function parseVlessOrTrojan(
  protocol: 'vless' | 'trojan',
  rawUri: string,
): ChainProxyParsed | null {
  try {
    const url = new URL(rawUri);
    const address = stripBrackets(url.hostname);
    const port = url.port ? Number(url.port) : 443;
    if (!address || !Number.isInteger(port) || port < 1 || port > 65535) {
      return null;
    }

    const params = url.searchParams;
    const credential = safeDecode(url.username);
    if (!credential) return null;

    const remark = url.hash ? safeDecode(url.hash.slice(1)) : undefined;

    return {
      protocol,
      address,
      port,
      ...(protocol === 'vless' ? { uuid: credential } : { password: credential }),
      network: params.get('type') || 'tcp',
      security: params.get('security') || (protocol === 'trojan' ? 'tls' : 'none'),
      sni: params.get('sni') || params.get('peer') || undefined,
      host: params.get('host') || undefined,
      path: params.get('path') ? safeDecode(params.get('path')!) : undefined,
      fingerprint: params.get('fp') || undefined,
      alpn: parseAlpnParam(params.get('alpn')),
      publicKey: params.get('pbk') || undefined,
      shortId: params.get('sid') || undefined,
      flow: params.get('flow') || undefined,
      remark,
    };
  } catch {
    return null;
  }
}

function parseShadowsocks(rawUri: string): ChainProxyParsed | null {
  try {
    const withoutScheme = rawUri.slice(5); // remove "ss://"
    const hashIdx = withoutScheme.indexOf('#');
    const remark = hashIdx !== -1 ? safeDecode(withoutScheme.slice(hashIdx + 1)) : undefined;
    const mainPart = hashIdx !== -1 ? withoutScheme.slice(0, hashIdx) : withoutScheme;

    const queryIdx = mainPart.indexOf('?');
    const authorityPart = queryIdx !== -1 ? mainPart.slice(0, queryIdx) : mainPart;

    let method = '';
    let password = '';
    let hostPort = '';

    if (authorityPart.includes('@')) {
      // SIP002: base64(method:password)@host:port OR method:password@host:port
      const atIdx = authorityPart.lastIndexOf('@');
      const userInfoRaw = safeDecode(authorityPart.slice(0, atIdx));
      hostPort = authorityPart.slice(atIdx + 1);

      let decodedUserInfo = userInfoRaw;
      if (!userInfoRaw.includes(':')) {
        const b64 = decodeBase64String(userInfoRaw);
        if (!b64 || !b64.includes(':')) return null;
        decodedUserInfo = b64;
      }

      const colonIdx = decodedUserInfo.indexOf(':');
      if (colonIdx === -1) return null;
      method = decodedUserInfo.slice(0, colonIdx);
      password = decodedUserInfo.slice(colonIdx + 1);
    } else {
      // Legacy: ss://base64(method:password@host:port)
      const decoded = decodeBase64String(authorityPart);
      if (!decoded || !decoded.includes('@')) return null;
      const atIdx = decoded.lastIndexOf('@');
      const userInfo = decoded.slice(0, atIdx);
      hostPort = decoded.slice(atIdx + 1);
      const colonIdx = userInfo.indexOf(':');
      if (colonIdx === -1) return null;
      method = userInfo.slice(0, colonIdx);
      password = userInfo.slice(colonIdx + 1);
    }

    const parsedHostUrl = new URL(`http://${hostPort}`);
    const address = stripBrackets(parsedHostUrl.hostname);
    const port = parsedHostUrl.port ? Number(parsedHostUrl.port) : 8388;
    if (!address || !Number.isInteger(port) || port < 1 || port > 65535) {
      return null;
    }

    return {
      protocol: 'shadowsocks',
      address,
      port,
      method,
      password,
      remark,
    };
  } catch {
    return null;
  }
}

function parseSocksOrHttp(
  protocol: 'socks' | 'http',
  rawUri: string,
): ChainProxyParsed | null {
  try {
    const normalized = rawUri.replace(/^socks5?:\/\//i, 'http://');
    const url = new URL(normalized);
    const address = stripBrackets(url.hostname);
    const defaultPort =
      protocol === 'socks' ? 1080 : /^https:\/\//i.test(rawUri) ? 443 : 8080;
    const port = url.port ? Number(url.port) : defaultPort;
    if (!address || !Number.isInteger(port) || port < 1 || port > 65535) {
      return null;
    }

    let username = url.username ? safeDecode(url.username) : undefined;
    let password = url.password ? safeDecode(url.password) : undefined;

    // Support base64-encoded userinfo in socks://base64(user:pass)@host:port
    if (protocol === 'socks' && username && !password) {
      const decoded = decodeBase64String(username);
      if (decoded && decoded.includes(':')) {
        const idx = decoded.indexOf(':');
        username = decoded.slice(0, idx);
        password = decoded.slice(idx + 1);
      }
    }

    const remark = url.hash ? safeDecode(url.hash.slice(1)) : undefined;

    return {
      protocol,
      address,
      port,
      username,
      password,
      security: /^https:\/\//i.test(rawUri) ? 'tls' : 'none',
      remark,
    };
  } catch {
    return null;
  }
}

export function parseChainProxyUri(uri: string): ChainProxyParsed | null {
  const trimmed = uri.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('vless://')) {
    return parseVlessOrTrojan('vless', trimmed);
  }
  if (lower.startsWith('trojan://')) {
    return parseVlessOrTrojan('trojan', trimmed);
  }
  if (lower.startsWith('ss://')) {
    return parseShadowsocks(trimmed);
  }
  if (lower.startsWith('socks://') || lower.startsWith('socks5://')) {
    return parseSocksOrHttp('socks', trimmed);
  }
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    return parseSocksOrHttp('http', trimmed);
  }

  return null;
}
