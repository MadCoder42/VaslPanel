import { connect } from 'cloudflare:sockets';
import type { PanelSettings, ProxyCheckResult } from '../shared/types';
import { dialHttpProxy, parseHttpProxyUrl } from './http-proxy';
import { resolveHostToNat64 } from './nat64';
import { dialSocks5, parseSocks5ProxyUrl, type SocketConnectFn } from './socks5';

export function parseHostPort(
  entry: string,
  defaultPort: number = 443,
): { host: string; port: number } {
  const trimmed = entry.trim();
  if (!trimmed) {
    throw new Error('Empty host:port entry.');
  }

  // Bracketed IPv6: [2606:...]:443 or [2606:...]
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    if (closeIdx === -1) {
      throw new Error(`Invalid bracketed IPv6 entry: ${entry}`);
    }
    const host = trimmed.slice(1, closeIdx);
    const rest = trimmed.slice(closeIdx + 1);
    if (!rest) {
      return { host, port: defaultPort };
    }
    if (!rest.startsWith(':')) {
      throw new Error(`Invalid port separator in entry: ${entry}`);
    }
    const port = Number(rest.slice(1));
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`Invalid port in entry: ${entry}`);
    }
    return { host, port };
  }

  // Raw IPv6 without brackets (contains multiple colons)
  const firstColon = trimmed.indexOf(':');
  const lastColon = trimmed.lastIndexOf(':');
  if (firstColon !== -1 && firstColon !== lastColon) {
    return { host: trimmed, port: defaultPort };
  }

  // IPv4 or domain with optional :port
  if (firstColon !== -1) {
    const host = trimmed.slice(0, firstColon);
    const port = Number(trimmed.slice(firstColon + 1));
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`Invalid host:port entry: ${entry}`);
    }
    return { host, port };
  }

  return { host: trimmed, port: defaultPort };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function openTcpSocket(
  hostname: string,
  port: number,
  connectFn: SocketConnectFn,
  timeoutMs = 5000,
  waitForOpened = false,
): Promise<Socket> {
  const cleanHost = hostname.trim().replace(/^\[|\]$/g, '');
  const socket = connectFn({ hostname: cleanHost, port });
  // Prevent unhandled rejection noise if socket closes or rejects asynchronously
  socket.opened.catch(() => {});

  if (!waitForOpened) {
    return socket;
  }

  try {
    await withTimeout(socket.opened, timeoutMs, `Connection to ${cleanHost}:${port} timed out`);
    return socket;
  } catch (err) {
    try {
      await socket.close();
    } catch {
      // ignore
    }
    throw err;
  }
}

export type OutboundStep = () => Promise<Socket>;

function buildProxyIpSteps(
  proxyIPs: string[],
  targetPort: number,
  connectFn: SocketConnectFn,
): OutboundStep[] {
  if (proxyIPs.length === 0) return [];
  const start = Math.floor(Math.random() * proxyIPs.length);
  const count = Math.min(proxyIPs.length, 3);
  const steps: OutboundStep[] = [];

  for (let i = 0; i < count; i++) {
    const entry = proxyIPs[(start + i) % proxyIPs.length];
    steps.push(async () => {
      const { host, port } = parseHostPort(entry, targetPort);
      return openTcpSocket(host, port, connectFn);
    });
  }
  return steps;
}

export function buildOutboundSteps(
  targetHost: string,
  targetPort: number,
  settings: PanelSettings,
  dynamicProxyIp?: string,
  connectFn: SocketConnectFn = (addr) => connect(addr),
): OutboundStep[] {
  const steps: OutboundStep[] = [];

  if (dynamicProxyIp && dynamicProxyIp.trim()) {
    const dyn = dynamicProxyIp.trim();
    steps.push(async () => {
      const { host, port } = parseHostPort(dyn, targetPort);
      return openTcpSocket(host, port, connectFn);
    });
  }

  const directStep: OutboundStep = () => openTcpSocket(targetHost, targetPort, connectFn);
  const proxyIpSteps = buildProxyIpSteps(settings.proxyIPs, targetPort, connectFn);

  const nat64Step: OutboundStep | null = settings.nat64Prefix.trim()
    ? async () => {
        const nat64Host = await resolveHostToNat64(
          targetHost,
          settings.nat64Prefix,
          settings.dns.dohUpstream,
        );
        if (!nat64Host) {
          throw new Error(`NAT64 resolution failed for ${targetHost}`);
        }
        return openTcpSocket(nat64Host, targetPort, connectFn);
      }
    : null;

  const socks5Cfg = parseSocks5ProxyUrl(settings.socks5Proxy);
  const socks5Step: OutboundStep | null = socks5Cfg
    ? () => dialSocks5(socks5Cfg, targetHost, targetPort, connectFn)
    : null;

  const httpCfg = parseHttpProxyUrl(settings.httpProxy);
  const httpStep: OutboundStep | null = httpCfg
    ? () => dialHttpProxy(httpCfg, targetHost, targetPort, connectFn)
    : null;

  const mode = settings.outboundMode;

  if (mode === 'direct' || mode === 'proxyip') {
    // Always dial Direct first for full-speed non-Cloudflare traffic (Telegram, Google, etc.);
    // ProxyIP & NAT64 act as automatic instant fallbacks when Direct fails or returns 0 bytes (CF-to-CF).
    steps.push(directStep, ...proxyIpSteps);
    if (nat64Step) steps.push(nat64Step);
    if (socks5Step) steps.push(socks5Step);
    if (httpStep) steps.push(httpStep);
  } else if (mode === 'nat64') {
    if (nat64Step) steps.push(nat64Step);
    steps.push(directStep, ...proxyIpSteps);
    if (socks5Step) steps.push(socks5Step);
    if (httpStep) steps.push(httpStep);
  } else if (mode === 'socks5') {
    if (socks5Step) steps.push(socks5Step);
    steps.push(directStep, ...proxyIpSteps);
    if (nat64Step) steps.push(nat64Step);
    if (httpStep) steps.push(httpStep);
  } else if (mode === 'http') {
    if (httpStep) steps.push(httpStep);
    steps.push(directStep, ...proxyIpSteps);
    if (nat64Step) steps.push(nat64Step);
    if (socks5Step) steps.push(socks5Step);
  }

  return steps;
}

export async function connectOutbound(
  targetHost: string,
  targetPort: number,
  settings: PanelSettings,
  dynamicProxyIp?: string,
  connectFn: SocketConnectFn = (addr) => connect(addr),
): Promise<Socket> {
  const steps = buildOutboundSteps(targetHost, targetPort, settings, dynamicProxyIp, connectFn);

  let lastError: unknown = new Error('No outbound strategy available.');
  for (const step of steps) {
    try {
      const socket = await step();
      await withTimeout(socket.opened, 5000, `Connection to ${targetHost}:${targetPort} timed out`);
      return socket;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function checkProxyIpConnectivity(
  targets: string[],
  connectFn: SocketConnectFn = (addr) => connect(addr),
  timeoutMs: number = 3000,
): Promise<ProxyCheckResult[]> {
  return Promise.all(
    targets.map(async (rawTarget): Promise<ProxyCheckResult> => {
      const target = rawTarget.trim();
      const start = Date.now();
      try {
        const { host, port } = parseHostPort(target, 443);
        const socket = await openTcpSocket(host, port, connectFn, timeoutMs, true);
        const latencyMs = Date.now() - start;
        try {
          await socket.close();
        } catch {
          // ignore close error
        }
        return { target, ok: true, latencyMs };
      } catch (err) {
        return {
          target,
          ok: false,
          latencyMs: Date.now() - start,
          error: err instanceof Error ? err.message : 'Connection failed',
        };
      }
    }),
  );
}
