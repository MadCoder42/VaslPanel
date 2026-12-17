import { base64UrlToBytes, constantTimeEqual } from '../auth/crypto';
import { connectOutbound } from '../outbound/dialer';
import type { PanelSettings } from '../shared/types';
import { DnsUdpRelay, safeCloseWebSocket } from './dns-udp';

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
    // IPv4
    if (addressStart + 4 > bytes.length) {
      return { hasError: true, message: 'Invalid VLESS packet: truncated IPv4 address.' };
    }
    addressRemote = `${bytes[addressStart]}.${bytes[addressStart + 1]}.${bytes[addressStart + 2]}.${bytes[addressStart + 3]}`;
    rawDataIndex = addressStart + 4;
  } else if (addressType === 2) {
    // Domain
    if (addressStart + 1 > bytes.length) {
      return { hasError: true, message: 'Invalid VLESS packet: missing domain length.' };
    }
    const domainLen = bytes[addressStart];
    if (addressStart + 1 + domainLen > bytes.length) {
      return { hasError: true, message: 'Invalid VLESS packet: truncated domain name.' };
    }
    addressRemote = textDecoder.decode(bytes.subarray(addressStart + 1, addressStart + 1 + domainLen));
    rawDataIndex = addressStart + 1 + domainLen;
  } else if (addressType === 3) {
    // IPv6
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
  if (!trimmed) return null;
  try {
    return base64UrlToBytes(trimmed);
  } catch {
    return null;
  }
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

export function attachVlessWebSocketSession(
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

  const pumpRemoteToWs = async (socket: Socket, vlessHeader: Uint8Array) => {
    let headerSent = false;
    const reader = socket.readable.getReader();
    try {
      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        if (server.readyState !== WebSocket.READY_STATE_OPEN) {
          break;
        }

        if (!headerSent) {
          const combined = new Uint8Array(vlessHeader.length + value.byteLength);
          combined.set(vlessHeader, 0);
          combined.set(value, vlessHeader.length);
          headerSent = true;
          server.send(combined);
        } else {
          server.send(value);
        }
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
      const parsed = parseVlessHeader(ab as ArrayBuffer, settings.uuid);
      if (parsed.hasError || !parsed.addressRemote || !parsed.portRemote) {
        safeCloseWebSocket(server, 1008, parsed.message || 'VLESS parse error');
        cleanup();
        return;
      }

      const vlessRespHeader = new Uint8Array([parsed.vlessVersion?.[0] ?? 0, 0]);
      const payload = chunk.subarray(parsed.rawDataIndex ?? chunk.length);

      if (parsed.isUDP) {
        if (parsed.portRemote !== 53) {
          safeCloseWebSocket(server, 1008, 'Only UDP DNS (port 53) is supported');
          cleanup();
          return;
        }
        dnsRelay = new DnsUdpRelay(server, settings, vlessRespHeader);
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

        void pumpRemoteToWs(remoteSocket, vlessRespHeader);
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

export function handleVlessWebSocket(
  request: Request,
  settings: PanelSettings,
  dynamicProxyIp?: string,
): Response {
  const pair = new WebSocketPair();
  const client = pair[0];
  const server = pair[1];
  server.accept();

  const earlyData = decodeEarlyDataHeader(request.headers.get('sec-websocket-protocol'));
  attachVlessWebSocketSession(server, settings, dynamicProxyIp, earlyData);

  return new Response(null, {
    status: 101,
    webSocket: client,
  });
}
