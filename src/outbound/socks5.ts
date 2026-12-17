import { isValidIPv4, isValidIPv6 } from '../shared/validators';

const textEncoder = new TextEncoder();

export interface ProxyEndpointConfig {
  host: string;
  port: number;
  username?: string;
  password?: string;
}

export type SocketConnectFn = (address: { hostname: string; port: number }) => Socket;

export function parseSocks5ProxyUrl(raw: string): ProxyEndpointConfig | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const normalized = /^socks5?:\/\//i.test(trimmed) ? trimmed : `socks5://${trimmed}`;
  try {
    const url = new URL(normalized);
    if (!url.hostname) return null;
    const port = url.port ? Number(url.port) : 1080;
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

export function buildSocks5Greeting(hasAuth: boolean): Uint8Array {
  return hasAuth ? new Uint8Array([0x05, 0x02, 0x00, 0x02]) : new Uint8Array([0x05, 0x01, 0x00]);
}

export function buildSocks5Auth(username: string, password: string): Uint8Array {
  const userBytes = textEncoder.encode(username);
  const passBytes = textEncoder.encode(password);
  if (userBytes.length > 255 || passBytes.length > 255) {
    throw new Error('SOCKS5 username/password exceeds 255 bytes.');
  }

  const out = new Uint8Array(3 + userBytes.length + passBytes.length);
  out[0] = 0x01; // RFC 1929 subnegotiation version
  out[1] = userBytes.length;
  out.set(userBytes, 2);
  out[2 + userBytes.length] = passBytes.length;
  out.set(passBytes, 3 + userBytes.length);
  return out;
}

function ipv6ToBytes(ip: string): Uint8Array {
  const clean = ip.trim().replace(/^\[|\]$/g, '');
  const parts = clean.split('::');
  let groups: string[];
  if (parts.length === 2) {
    const left = parts[0] ? parts[0].split(':').filter(Boolean) : [];
    const right = parts[1] ? parts[1].split(':').filter(Boolean) : [];
    const missing = 8 - (left.length + right.length);
    groups = [...left, ...new Array<string>(Math.max(0, missing)).fill('0'), ...right];
  } else {
    groups = clean.split(':');
  }

  const bytes = new Uint8Array(16);
  for (let i = 0; i < 8; i++) {
    const val = parseInt(groups[i] || '0', 16);
    bytes[i * 2] = (val >> 8) & 0xff;
    bytes[i * 2 + 1] = val & 0xff;
  }
  return bytes;
}

export function buildSocks5ConnectRequest(targetHost: string, targetPort: number): Uint8Array {
  const cleanHost = targetHost.trim().replace(/^\[|\]$/g, '');
  const portHi = (targetPort >> 8) & 0xff;
  const portLo = targetPort & 0xff;

  if (isValidIPv4(cleanHost)) {
    const octets = cleanHost.split('.').map(Number);
    return new Uint8Array([
      0x05,
      0x01,
      0x00,
      0x01,
      octets[0],
      octets[1],
      octets[2],
      octets[3],
      portHi,
      portLo,
    ]);
  }

  if (isValidIPv6(cleanHost)) {
    const ipBytes = ipv6ToBytes(cleanHost);
    const out = new Uint8Array(4 + 16 + 2);
    out[0] = 0x05;
    out[1] = 0x01;
    out[2] = 0x00;
    out[3] = 0x04;
    out.set(ipBytes, 4);
    out[20] = portHi;
    out[21] = portLo;
    return out;
  }

  const domainBytes = textEncoder.encode(cleanHost);
  if (domainBytes.length > 255) {
    throw new Error('SOCKS5 target domain exceeds 255 bytes.');
  }

  const out = new Uint8Array(4 + 1 + domainBytes.length + 2);
  out[0] = 0x05;
  out[1] = 0x01;
  out[2] = 0x00;
  out[3] = 0x03;
  out[4] = domainBytes.length;
  out.set(domainBytes, 5);
  out[5 + domainBytes.length] = portHi;
  out[6 + domainBytes.length] = portLo;
  return out;
}

class ExactStreamReader {
  private buffer: Uint8Array = new Uint8Array(0);
  constructor(private readonly reader: ReadableStreamDefaultReader<Uint8Array>) {}

  async readExact(count: number): Promise<Uint8Array> {
    while (this.buffer.length < count) {
      const { value, done } = await this.reader.read();
      if (done || !value) {
        throw new Error('Unexpected EOF during SOCKS5 handshake.');
      }
      const next = new Uint8Array(this.buffer.length + value.length);
      next.set(this.buffer, 0);
      next.set(value, this.buffer.length);
      this.buffer = next;
    }

    const result = this.buffer.slice(0, count);
    this.buffer = this.buffer.slice(count);
    return result;
  }
}

export async function dialSocks5(
  proxyConfig: ProxyEndpointConfig | string,
  targetHost: string,
  targetPort: number,
  connectFn: SocketConnectFn,
): Promise<Socket> {
  const cfg = typeof proxyConfig === 'string' ? parseSocks5ProxyUrl(proxyConfig) : proxyConfig;
  if (!cfg) {
    throw new Error('Invalid SOCKS5 proxy configuration.');
  }

  const socket = connectFn({ hostname: cfg.host, port: cfg.port });
  await socket.opened;

  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();
  const exact = new ExactStreamReader(reader);

  try {
    const hasAuth = Boolean(cfg.username !== undefined && cfg.username.length > 0);
    await writer.write(buildSocks5Greeting(hasAuth));

    const greetingReply = await exact.readExact(2);
    if (greetingReply[0] !== 0x05) {
      throw new Error(`Unsupported SOCKS version from server: ${greetingReply[0]}`);
    }

    const chosenMethod = greetingReply[1];
    if (chosenMethod === 0x02) {
      if (!hasAuth) {
        throw new Error('SOCKS5 server requires username/password authentication.');
      }
      await writer.write(buildSocks5Auth(cfg.username || '', cfg.password || ''));
      const authReply = await exact.readExact(2);
      if (authReply[1] !== 0x00) {
        throw new Error('SOCKS5 authentication failed.');
      }
    } else if (chosenMethod !== 0x00) {
      throw new Error(`SOCKS5 server rejected authentication methods: 0x${chosenMethod.toString(16)}`);
    }

    await writer.write(buildSocks5ConnectRequest(targetHost, targetPort));

    const replyHeader = await exact.readExact(4);
    if (replyHeader[0] !== 0x05 || replyHeader[1] !== 0x00) {
      throw new Error(`SOCKS5 CONNECT failed with reply code 0x${replyHeader[1].toString(16)}`);
    }

    const atyp = replyHeader[3];
    if (atyp === 0x01) {
      await exact.readExact(4 + 2);
    } else if (atyp === 0x04) {
      await exact.readExact(16 + 2);
    } else if (atyp === 0x03) {
      const lenBuf = await exact.readExact(1);
      await exact.readExact(lenBuf[0] + 2);
    } else {
      throw new Error(`Unsupported SOCKS5 reply ATYP: 0x${atyp.toString(16)}`);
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
