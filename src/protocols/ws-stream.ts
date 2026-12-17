import { buildOutboundSteps, type OutboundStep } from '../outbound/dialer';
import type { PanelSettings } from '../shared/types';
import { WS_READY_STATE_CLOSING, WS_READY_STATE_OPEN } from './dns-udp';

export interface RemoteSocketWrapper {
  value: Socket | null;
}

export function safeCloseTcpSocket(socket: Socket | null): void {
  if (!socket) return;
  try {
    void socket.close().catch(() => {});
  } catch {
    // ignore
  }
}

export function safeCloseWs(ws: WebSocket, code?: number, reason?: string): void {
  try {
    if (ws.readyState === WS_READY_STATE_OPEN || ws.readyState === WS_READY_STATE_CLOSING) {
      if (code !== undefined) {
        ws.close(code, reason);
      } else {
        ws.close();
      }
    }
  } catch {
    // ignore
  }
}

function base64ToArrayBuffer(base64Str: string): { earlyData: ArrayBuffer | null; error: unknown } {
  if (!base64Str) {
    return { earlyData: null, error: null };
  }
  const trimmed = base64Str.trim();
  if (!trimmed || trimmed.includes(',')) {
    return { earlyData: null, error: null };
  }
  try {
    const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const decoded = atob(normalized + '='.repeat(padLen));
    const arr = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) {
      arr[i] = decoded.charCodeAt(i);
    }
    // Ignore short non-early-data subprotocol tokens (e.g. "binary")
    if (arr.byteLength < 24) {
      return { earlyData: null, error: null };
    }
    return { earlyData: arr.buffer, error: null };
  } catch {
    return { earlyData: null, error: null };
  }
}

/**
 * Exact BPB-Worker-Panel / EDtunnel pattern:
 * Converts incoming WebSocket messages (+ optional 0-RTT early data) into a native
 * ReadableStream so workerd manages backpressure and ordering natively via pipeTo().
 */
export function makeReadableWebSocketStream(
  webSocketServer: WebSocket,
  earlyDataHeader: string,
  initialChunk?: ArrayBuffer | Uint8Array | null,
): ReadableStream<ArrayBuffer> {
  let readableStreamCancel = false;

  return new ReadableStream<ArrayBuffer>({
    start(controller) {
      webSocketServer.addEventListener('message', (event) => {
        if (readableStreamCancel) return;
        const data = event.data;
        if (data instanceof ArrayBuffer) {
          controller.enqueue(data);
        } else if (ArrayBuffer.isView(data)) {
          controller.enqueue(
            data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer,
          );
        }
      });

      webSocketServer.addEventListener('close', () => {
        safeCloseWs(webSocketServer);
        if (readableStreamCancel) return;
        try {
          controller.close();
        } catch {
          // already closed
        }
      });

      webSocketServer.addEventListener('error', (err) => {
        if (readableStreamCancel) return;
        try {
          controller.error(err);
        } catch {
          // already errored
        }
      });

      if (initialChunk) {
        const ab =
          initialChunk instanceof ArrayBuffer
            ? initialChunk
            : (initialChunk.buffer.slice(
                initialChunk.byteOffset,
                initialChunk.byteOffset + initialChunk.byteLength,
              ) as ArrayBuffer);
        if (ab.byteLength > 0) {
          controller.enqueue(ab);
        }
      } else if (earlyDataHeader) {
        const { earlyData } = base64ToArrayBuffer(earlyDataHeader);
        if (earlyData && earlyData.byteLength > 0) {
          controller.enqueue(earlyData);
        }
      }
    },
    pull() {
      // Push-based WebSocket source
    },
    cancel() {
      if (readableStreamCancel) return;
      readableStreamCancel = true;
      safeCloseWs(webSocketServer);
    },
  });
}

/**
 * Exact BPB-Worker-Panel native pipeTo remote TCP -> WebSocket pump.
 * Zero manual reader.read() loop, zero per-chunk copies, zero timer overhead.
 */
async function remoteSocketToWS(
  remoteSocket: Socket,
  webSocket: WebSocket,
  responseHeader: Uint8Array | null,
  retry: (() => Promise<void>) | null,
): Promise<void> {
  let header = responseHeader;
  let hasIncomingData = false;

  const writableStream = new WritableStream<Uint8Array>({
    async write(chunk, controller) {
      hasIncomingData = true;
      if (webSocket.readyState !== WS_READY_STATE_OPEN) {
        controller.error('webSocket.readyState is not open');
        return;
      }

      if (header) {
        const combined = new Uint8Array(header.byteLength + chunk.byteLength);
        combined.set(header, 0);
        combined.set(chunk, header.byteLength);
        header = null;
        webSocket.send(combined.buffer);
      } else {
        webSocket.send(chunk);
      }
    },
    close() {
      // Handled after pipeTo resolves
    },
    abort() {
      safeCloseTcpSocket(remoteSocket);
    },
  });

  try {
    await remoteSocket.readable.pipeTo(writableStream);
  } catch {
    safeCloseTcpSocket(remoteSocket);
    if (hasIncomingData || !retry) {
      safeCloseWs(webSocket);
    }
  }

  if (hasIncomingData === false && retry) {
    await retry();
  } else if (hasIncomingData || !retry) {
    safeCloseWs(webSocket);
  }
}

/**
 * Exact BPB-Worker-Panel TCP outbound handler with multi-step fallback
 * (Direct -> ProxyIP -> NAT64 -> SOCKS5 -> HTTP) triggered seamlessly on 0-byte close or connect error.
 */
export async function handleTCPOutBound(
  remoteSocketWrapper: RemoteSocketWrapper,
  addressRemote: string,
  portRemote: number,
  rawClientData: ArrayBuffer | Uint8Array | undefined,
  webSocket: WebSocket,
  responseHeader: Uint8Array | null,
  settings: PanelSettings,
  dynamicProxyIp?: string,
): Promise<void> {
  const steps: OutboundStep[] = buildOutboundSteps(
    addressRemote,
    portRemote,
    settings,
    dynamicProxyIp,
  );

  if (steps.length === 0) {
    safeCloseWs(webSocket, 1011, 'No outbound route available');
    return;
  }

  const initialPayload =
    rawClientData && rawClientData.byteLength > 0
      ? rawClientData instanceof Uint8Array
        ? rawClientData
        : new Uint8Array(rawClientData)
      : null;

  async function dialAndWrite(stepIndex: number): Promise<{ socket: Socket; index: number } | null> {
    let idx = stepIndex;
    while (idx < steps.length) {
      try {
        const tcpSocket = await steps[idx]();
        remoteSocketWrapper.value = tcpSocket;
        if (initialPayload && initialPayload.byteLength > 0) {
          const writer = tcpSocket.writable.getWriter();
          await writer.write(initialPayload);
          writer.releaseLock();
        }
        return { socket: tcpSocket, index: idx };
      } catch {
        safeCloseTcpSocket(remoteSocketWrapper.value);
        remoteSocketWrapper.value = null;
        idx++;
      }
    }
    safeCloseWs(webSocket, 1011, 'All outbound routes failed');
    return null;
  }

  async function pumpFromStep(socket: Socket, index: number): Promise<void> {
    const nextRetry =
      index + 1 < steps.length
        ? async () => {
            safeCloseTcpSocket(socket);
            remoteSocketWrapper.value = null;
            const next = await dialAndWrite(index + 1);
            if (next) {
              await pumpFromStep(next.socket, next.index);
            }
          }
        : null;

    if (!nextRetry) {
      socket.closed
        .catch(() => {})
        .finally(() => safeCloseWs(webSocket));
    }

    await remoteSocketToWS(socket, webSocket, responseHeader, nextRetry);
  }

  // Await only initial connect + initialPayload write so subsequent WS chunks
  // always see remoteSocketWrapper.value set in strict order via pipeTo().
  const first = await dialAndWrite(0);
  if (first) {
    void pumpFromStep(first.socket, first.index);
  }
}
