import { constantTimeEqual } from '../auth/crypto';
import { connectOutbound } from '../outbound/dialer';
import type { PanelSettings } from '../shared/types';
import { DnsUdpRelay, safeCloseWebSocket } from './dns-udp';
import { decodeEarlyDataHeader } from './vless';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

// FIPS 180-4 SHA-224 / SHA-256 round constants
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha224Hex(input: string): string {
  const msg = textEncoder.encode(input);
  const bitLenHi = Math.floor((msg.length * 8) / 0x100000000);
  const bitLenLo = (msg.length * 8) >>> 0;

  // Pad to multiple of 64 bytes with 0x80 and 8-byte length
  const paddedLen = Math.ceil((msg.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(msg, 0);
  padded[msg.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  // FIPS 180-4 SHA-224 initial hash values
  let h0 = 0xc1059ed8;
  let h1 = 0x367cd507;
  let h2 = 0x3070dd17;
  let h3 = 0xf70e5939;
  let h4 = 0xffc00b31;
  let h5 = 0x68581511;
  let h6 = 0x64f98fa7;
  let h7 = 0xbefa4fa4;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6]
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

export interface TrojanParseResult {
  hasError: boolean;
  message?: string;
  addressRemote?: string;
  portRemote?: number;
  rawDataIndex?: number;
  isUDP?: boolean;
}

export function parseTrojanHeader(
  buffer: ArrayBuffer,
  expectedPassword: string,
): TrojanParseResult {
  // Minimum: 56 (hash) + 2 (CRLF) + 1 (CMD) + 1 (ATYP) + 4 (IPv4) + 2 (PORT) + 2 (CRLF) = 68 bytes
  if (buffer.byteLength < 64) {
    return { hasError: true, message: 'Invalid Trojan packet: too short.' };
  }

  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const receivedHash = textDecoder.decode(bytes.subarray(0, 56)).toLowerCase();
  const expectedHash = sha224Hex(expectedPassword);

  if (!constantTimeEqual(receivedHash, expectedHash)) {
    return { hasError: true, message: 'Invalid Trojan password hash.' };
  }

  if (bytes[56] !== 0x0d || bytes[57] !== 0x0a) {
    return { hasError: true, message: 'Invalid Trojan header: missing CRLF after hash.' };
  }

  const cmd = bytes[58];
  let isUDP = false;
  if (cmd === 0x01) {
    isUDP = false;
  } else if (cmd === 0x03) {
    isUDP = true;
  } else {
    return { hasError: true, message: `Unsupported Trojan command: 0x${cmd.toString(16)}` };
  }

  const atyp = bytes[59];
  const addrStart = 60;
  let addressRemote = '';
  let portOffset = addrStart;

  if (atyp === 0x01) {
    // IPv4
    if (addrStart + 4 + 4 > bytes.length) {
      return { hasError: true, message: 'Invalid Trojan packet: truncated IPv4 address.' };
    }
    addressRemote = `${bytes[addrStart]}.${bytes[addrStart + 1]}.${bytes[addrStart + 2]}.${bytes[addrStart + 3]}`;
    portOffset = addrStart + 4;
  } else if (atyp === 0x03) {
    // Domain
    if (addrStart + 1 > bytes.length) {
      return { hasError: true, message: 'Invalid Trojan packet: missing domain length.' };
    }
    const domainLen = bytes[addrStart];
    if (addrStart + 1 + domainLen + 4 > bytes.length) {
      return { hasError: true, message: 'Invalid Trojan packet: truncated domain address.' };
    }
    addressRemote = textDecoder.decode(bytes.subarray(addrStart + 1, addrStart + 1 + domainLen));
    portOffset = addrStart + 1 + domainLen;
  } else if (atyp === 0x04) {
    // IPv6
    if (addrStart + 16 + 4 > bytes.length) {
      return { hasError: true, message: 'Invalid Trojan packet: truncated IPv6 address.' };
    }
    const groups: string[] = [];
    for (let i = 0; i < 8; i++) {
      groups.push(view.getUint16(addrStart + i * 2, false).toString(16));
    }
    addressRemote = groups.join(':');
    portOffset = addrStart + 16;
  } else {
    return { hasError: true, message: `Unsupported Trojan ATYP: 0x${atyp.toString(16)}` };
  }

  const portRemote = view.getUint16(portOffset, false);
  const crlfOffset = portOffset + 2;
  if (bytes[crlfOffset] !== 0x0d || bytes[crlfOffset + 1] !== 0x0a) {
    return { hasError: true, message: 'Invalid Trojan header: missing trailing CRLF.' };
  }

  return {
    hasError: false,
    addressRemote,
    portRemote,
    rawDataIndex: crlfOffset + 2,
    isUDP,
  };
}

function toUint8Array(data: string | ArrayBuffer | ArrayBufferView): Uint8Array | null {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return null;
}

export function attachTrojanWebSocketSession(
  server: WebSocket,
  settings: PanelSettings,
  dynamicProxyIp?: string,
  initialData?: Uint8Array | null,
): void {
  let initialized = false;
  let closed = false;
  let remoteSocket: Socket | null = null;
  let remoteWriter: WritableStreamDefaultWriter<Uint8Array> | null = null;
  let dnsRelay: DnsUdpRelay | null = null;
  let pendingChunks: Uint8Array[] = [];
  let connecting = false;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    pendingChunks = [];
    if (remoteWriter) {
      try {
        remoteWriter.releaseLock();
      } catch {
        // ignore
      }
      remoteWriter = null;
    }
    if (remoteSocket) {
      void remoteSocket.close().catch(() => {});
      remoteSocket = null;
    }
    safeCloseWebSocket(server);
  };

  const pumpRemoteToWs = async (socket: Socket) => {
    const reader = socket.readable.getReader();
    try {
      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        if (server.readyState !== WebSocket.READY_STATE_OPEN) {
          break;
        }
        server.send(value);
      }
    } catch {
      // Socket closed or errored
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore
      }
      cleanup();
    }
  };

  const handleChunk = async (chunk: Uint8Array) => {
    if (closed) return;

    if (!initialized) {
      initialized = true;
      const ab = chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength);
      const parsed = parseTrojanHeader(ab as ArrayBuffer, settings.trojanPassword);
      if (parsed.hasError || !parsed.addressRemote || !parsed.portRemote) {
        safeCloseWebSocket(server, 1008, parsed.message || 'Trojan parse error');
        cleanup();
        return;
      }

      const payload = chunk.subarray(parsed.rawDataIndex ?? chunk.length);

      if (parsed.isUDP) {
        if (parsed.portRemote !== 53) {
          safeCloseWebSocket(server, 1008, 'Only UDP DNS (port 53) is supported');
          cleanup();
          return;
        }
        dnsRelay = new DnsUdpRelay(server, settings);
        if (payload.length > 0) {
          dnsRelay.push(payload);
        }
        return;
      }

      connecting = true;
      if (payload.length > 0) {
        pendingChunks.push(payload);
      }

      try {
        remoteSocket = await connectOutbound(
          parsed.addressRemote,
          parsed.portRemote,
          settings,
          dynamicProxyIp,
        );
        if (closed) {
          await remoteSocket.close().catch(() => {});
          return;
        }

        remoteWriter = remoteSocket.writable.getWriter();
        connecting = false;

        for (const queued of pendingChunks) {
          await remoteWriter.write(queued);
        }
        pendingChunks = [];

        void pumpRemoteToWs(remoteSocket);
      } catch {
        cleanup();
      }
      return;
    }

    if (dnsRelay) {
      dnsRelay.push(chunk);
      return;
    }

    if (connecting) {
      pendingChunks.push(chunk);
      return;
    }

    if (remoteWriter) {
      try {
        await remoteWriter.write(chunk);
      } catch {
        cleanup();
      }
    }
  };

  server.addEventListener('message', (event) => {
    const bytes = toUint8Array(event.data);
    if (bytes) {
      void handleChunk(bytes);
    }
  });

  server.addEventListener('close', cleanup);
  server.addEventListener('error', cleanup);

  if (initialData && initialData.length > 0) {
    void handleChunk(initialData);
  }
}

export function handleTrojanWebSocket(
  request: Request,
  settings: PanelSettings,
  dynamicProxyIp?: string,
): Response {
  const pair = new WebSocketPair();
  const client = pair[0];
  const server = pair[1];
  server.accept();

  const earlyData = decodeEarlyDataHeader(request.headers.get('sec-websocket-protocol'));
  attachTrojanWebSocketSession(server, settings, dynamicProxyIp, earlyData);

  return new Response(null, {
    status: 101,
    webSocket: client,
  });
}
