import { constantTimeEqual } from '../auth/crypto';
import type { PanelSettings } from '../shared/types';
import { DnsUdpRelay, safeCloseWebSocket } from './dns-udp';
import {
  handleTCPOutBound,
  makeReadableWebSocketStream,
  safeCloseTcpSocket,
  type RemoteSocketWrapper,
} from './ws-stream';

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

  const paddedLen = Math.ceil((msg.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(msg, 0);
  padded[msg.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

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
    if (addrStart + 4 + 4 > bytes.length) {
      return { hasError: true, message: 'Invalid Trojan packet: truncated IPv4 address.' };
    }
    addressRemote = `${bytes[addrStart]}.${bytes[addrStart + 1]}.${bytes[addrStart + 2]}.${bytes[addrStart + 3]}`;
    portOffset = addrStart + 4;
  } else if (atyp === 0x03) {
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

export function attachTrojanWebSocketSession(
  server: WebSocket,
  settings: PanelSettings,
  dynamicProxyIp?: string,
  initialData?: Uint8Array | null,
  earlyDataHeader: string = '',
): void {
  const readableWebSocketStream = makeReadableWebSocketStream(
    server,
    earlyDataHeader,
    initialData ?? null,
  );

  const remoteSocketWrapper: RemoteSocketWrapper = { value: null };
  let dnsRelay: DnsUdpRelay | null = null;
  let isDns = false;

  const writableStream = new WritableStream<ArrayBuffer>({
    async write(chunk) {
      if (isDns && dnsRelay) {
        dnsRelay.push(new Uint8Array(chunk));
        return;
      }

      if (remoteSocketWrapper.value) {
        const writer = remoteSocketWrapper.value.writable.getWriter();
        await writer.write(new Uint8Array(chunk));
        writer.releaseLock();
        return;
      }

      const parsed = parseTrojanHeader(chunk, settings.trojanPassword);
      if (parsed.hasError || !parsed.addressRemote || !parsed.portRemote) {
        safeCloseWebSocket(server, 1008, parsed.message || 'Trojan parse error');
        throw new Error(parsed.message || 'Trojan parse error');
      }

      const rawClientData = chunk.slice(parsed.rawDataIndex ?? chunk.byteLength);

      if (parsed.isUDP) {
        if (parsed.portRemote !== 53) {
          safeCloseWebSocket(server, 1008, 'Only UDP DNS (port 53) is supported');
          throw new Error('Only UDP DNS (port 53) is supported');
        }
        isDns = true;
        dnsRelay = new DnsUdpRelay(server, settings);
        if (rawClientData.byteLength > 0) {
          dnsRelay.push(new Uint8Array(rawClientData));
        }
        return;
      }

      await handleTCPOutBound(
        remoteSocketWrapper,
        parsed.addressRemote,
        parsed.portRemote,
        rawClientData,
        server,
        null,
        settings,
        dynamicProxyIp,
      );
    },
    close() {
      safeCloseTcpSocket(remoteSocketWrapper.value);
    },
    abort() {
      safeCloseTcpSocket(remoteSocketWrapper.value);
    },
  });

  readableWebSocketStream.pipeTo(writableStream).catch(() => {
    safeCloseTcpSocket(remoteSocketWrapper.value);
  });
}

export function handleTrojanWebSocket(
  request: Request,
  settings: PanelSettings,
  dynamicProxyIp?: string,
): Response {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  try {
    (server as WebSocket & { binaryType?: string }).binaryType = 'arraybuffer';
  } catch {
    // ignore in mocks without setter
  }

  const earlyDataHeader = request.headers.get('sec-websocket-protocol') || '';
  attachTrojanWebSocketSession(server, settings, dynamicProxyIp, null, earlyDataHeader);

  return new Response(null, {
    status: 101,
    webSocket: client,
  });
}
