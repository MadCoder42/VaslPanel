import { base64UrlToBytes, constantTimeEqual } from '../auth/crypto';
import type { PanelSettings } from '../shared/types';
import { DnsUdpRelay, safeCloseWebSocket } from './dns-udp';
import {
  handleTCPOutBound,
  makeReadableWebSocketStream,
  safeCloseTcpSocket,
  type RemoteSocketWrapper,
} from './ws-stream';

const textDecoder = new TextDecoder();

export interface VlessParseResult {
  hasError: boolean;
  message?: string;
  addressRemote?: string;
  portRemote?: number;
  rawDataIndex?: number;
  vlessVersion?: Uint8Array;
  isUDP?: boolean;
}

function uuidBytesToString(bytes: Uint8Array): string {
  const hex: string[] = [];
  for (let i = 0; i < 16; i++) {
    hex.push(bytes[i].toString(16).padStart(2, '0'));
  }
  return (
    hex.slice(0, 4).join('') +
    '-' +
    hex.slice(4, 6).join('') +
    '-' +
    hex.slice(6, 8).join('') +
    '-' +
    hex.slice(8, 10).join('') +
    '-' +
    hex.slice(10, 16).join('')
  );
}

export function parseVlessHeader(buffer: ArrayBuffer, expectedUuid: string): VlessParseResult {
  if (buffer.byteLength < 24) {
    return { hasError: true, message: 'Invalid VLESS packet: too short.' };
  }

  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const version = bytes.slice(0, 1);
  const packetUuid = uuidBytesToString(bytes.subarray(1, 17)).toLowerCase();
  const normalizedExpected = expectedUuid.trim().toLowerCase();

  if (!constantTimeEqual(packetUuid, normalizedExpected)) {
    return { hasError: true, message: 'Invalid VLESS UUID.' };
  }

  const optLength = bytes[17];
  const commandIndex = 18 + optLength;
  if (commandIndex + 4 > bytes.length) {
    return { hasError: true, message: 'Invalid VLESS packet: truncated command/port.' };
  }

  const command = bytes[commandIndex];
  let isUDP = false;
  if (command === 1) {
    isUDP = false;
  } else if (command === 2) {
    isUDP = true;
  } else {
    return {
      hasError: true,
      message: `Unsupported VLESS command: ${command}. Only TCP (1) and UDP (2) are supported.`,
    };
  }

  const portRemote = view.getUint16(commandIndex + 1, false);
  const addressType = bytes[commandIndex + 3];
  const addressStart = commandIndex + 4;

  let addressRemote = '';
  let rawDataIndex = addressStart;

  if (addressType === 1) {
    if (addressStart + 4 > bytes.length) {
      return { hasError: true, message: 'Invalid VLESS packet: truncated IPv4 address.' };
    }
    addressRemote = `${bytes[addressStart]}.${bytes[addressStart + 1]}.${bytes[addressStart + 2]}.${bytes[addressStart + 3]}`;
    rawDataIndex = addressStart + 4;
  } else if (addressType === 2) {
    if (addressStart + 1 > bytes.length) {
      return { hasError: true, message: 'Invalid VLESS packet: missing domain length.' };
    }
    const domainLen = bytes[addressStart];
    if (addressStart + 1 + domainLen > bytes.length) {
      return { hasError: true, message: 'Invalid VLESS packet: truncated domain name.' };
    }
    addressRemote = textDecoder.decode(
      bytes.subarray(addressStart + 1, addressStart + 1 + domainLen),
    );
    rawDataIndex = addressStart + 1 + domainLen;
  } else if (addressType === 3) {
    if (addressStart + 16 > bytes.length) {
      return { hasError: true, message: 'Invalid VLESS packet: truncated IPv6 address.' };
    }
    const groups: string[] = [];
    for (let i = 0; i < 8; i++) {
      groups.push(view.getUint16(addressStart + i * 2, false).toString(16));
    }
    addressRemote = groups.join(':');
    rawDataIndex = addressStart + 16;
  } else {
    return { hasError: true, message: `Unsupported VLESS address type: ${addressType}.` };
  }

  return {
    hasError: false,
    addressRemote,
    portRemote,
    rawDataIndex,
    vlessVersion: version,
    isUDP,
  };
}

export function decodeEarlyDataHeader(header: string | null): Uint8Array | null {
  if (!header) return null;
  const trimmed = header.trim();
  if (!trimmed || trimmed.includes(',')) return null;
  try {
    const bytes = base64UrlToBytes(trimmed);
    return bytes.length > 0 ? bytes : null;
  } catch {
    return null;
  }
}

export function attachVlessWebSocketSession(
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

      const parsed = parseVlessHeader(chunk, settings.uuid);
      if (parsed.hasError || !parsed.addressRemote || !parsed.portRemote) {
        safeCloseWebSocket(server, 1008, parsed.message || 'VLESS parse error');
        throw new Error(parsed.message || 'VLESS parse error');
      }

      const vlessRespHeader = new Uint8Array([parsed.vlessVersion?.[0] ?? 0, 0]);
      const rawClientData = chunk.slice(parsed.rawDataIndex ?? chunk.byteLength);

      if (parsed.isUDP) {
        if (parsed.portRemote !== 53) {
          safeCloseWebSocket(server, 1008, 'Only UDP DNS (port 53) is supported');
          throw new Error('Only UDP DNS (port 53) is supported');
        }
        isDns = true;
        dnsRelay = new DnsUdpRelay(server, settings, vlessRespHeader);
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
        vlessRespHeader,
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

export function handleVlessWebSocket(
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
  attachVlessWebSocketSession(server, settings, dynamicProxyIp, null, earlyDataHeader);

  return new Response(null, {
    status: 101,
    webSocket: client,
  });
}
