import { bytesToBase64 } from '../auth/crypto';
import type { ProxyEndpointConfig, SocketConnectFn } from './socks5';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function parseHttpProxyUrl(raw: string): ProxyEndpointConfig | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const url = new URL(normalized);
    if (!url.hostname) return null;
    const defaultPort = url.protocol === 'https:' ? 443 : 8080;
    const port = url.port ? Number(url.port) : defaultPort;
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

    const host = url.hostname.replace(/^\[|\]$/g, '');
    return {
      host,
      port,
      username: url.username ? decodeURIComponent(url.username) : undefined,
      password: url.password ? decodeURIComponent(url.password) : undefined,
    };
  } catch {
    return null;
  }
}

export function buildHttpConnectRequest(
  targetHost: string,
  targetPort: number,
  username?: string,
  password?: string,
): Uint8Array {
  const cleanHost = targetHost.trim().replace(/^\[|\]$/g, '');
  const formattedHost = cleanHost.includes(':') ? `[${cleanHost}]` : cleanHost;
  const authority = `${formattedHost}:${targetPort}`;

  const lines = [
    `CONNECT ${authority} HTTP/1.1`,
    `Host: ${authority}`,
    'Proxy-Connection: Keep-Alive',
  ];

  if (username !== undefined && username.length > 0) {
    const creds = bytesToBase64(textEncoder.encode(`${username}:${password ?? ''}`));
    lines.push(`Proxy-Authorization: Basic ${creds}`);
  }

  lines.push('', '');
  return textEncoder.encode(lines.join('\r\n'));
}

function findHeaderEnd(buf: Uint8Array): number {
  for (let i = 0; i <= buf.length - 4; i++) {
    if (
      buf[i] === 0x0d &&
      buf[i + 1] === 0x0a &&
      buf[i + 2] === 0x0d &&
      buf[i + 3] === 0x0a
    ) {
      return i + 4;
    }
  }
  return -1;
}

export async function dialHttpProxy(
  proxyConfig: ProxyEndpointConfig | string,
  targetHost: string,
  targetPort: number,
  connectFn: SocketConnectFn,
): Promise<Socket> {
  const cfg = typeof proxyConfig === 'string' ? parseHttpProxyUrl(proxyConfig) : proxyConfig;
  if (!cfg) {
    throw new Error('Invalid HTTP proxy configuration.');
  }

  const socket = connectFn({ hostname: cfg.host, port: cfg.port });
  await socket.opened;

  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();

  try {
    const reqBytes = buildHttpConnectRequest(
      targetHost,
      targetPort,
      cfg.username,
      cfg.password,
    );
    await writer.write(reqBytes);

    let accumulated = new Uint8Array(0);
    let headerEnd = -1;
    const maxHeaderBytes = 8192;

    while (headerEnd === -1) {
      const { value, done } = await reader.read();
      if (done || !value) {
        throw new Error('Unexpected EOF reading HTTP proxy CONNECT response.');
      }
      const next = new Uint8Array(accumulated.length + value.length);
      next.set(accumulated, 0);
      next.set(value, accumulated.length);
      accumulated = next;

      headerEnd = findHeaderEnd(accumulated);
      if (accumulated.length > maxHeaderBytes && headerEnd === -1) {
        throw new Error('HTTP proxy response headers exceeded limit.');
      }
    }

    const headerText = textDecoder.decode(accumulated.subarray(0, headerEnd));
    const statusLine = headerText.split('\r\n')[0] || '';
    if (!/^HTTP\/1\.[01]\s+200\b/i.test(statusLine)) {
      throw new Error(`HTTP proxy CONNECT rejected: ${statusLine}`);
    }

    writer.releaseLock();
    reader.releaseLock();
    return socket;
  } catch (err) {
    try {
      writer.releaseLock();
    } catch {
      // ignore
    }
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
    try {
      await socket.close();
    } catch {
      // ignore
    }
    throw err;
  }
}
