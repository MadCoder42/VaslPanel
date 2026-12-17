import { DEFAULT_DOH_UPSTREAM } from '../shared/constants';
import type { PanelSettings } from '../shared/types';

export const WS_READY_STATE_OPEN = 1;
export const WS_READY_STATE_CLOSING = 2;

export function safeCloseWebSocket(ws: WebSocket, code = 1000, reason = ''): void {
  try {
    if (ws.readyState === WS_READY_STATE_OPEN || ws.readyState === WS_READY_STATE_CLOSING) {
      ws.close(code, reason);
    }
  } catch {
    // Ignore close errors
  }
}

export class DnsUdpRelay {
  private buffer: Uint8Array = new Uint8Array(0);
  private headerSent: boolean;
  private readonly dohUpstream: string;

  constructor(
    private readonly webSocket: WebSocket,
    settings: PanelSettings,
    private readonly responseHeader?: Uint8Array,
  ) {
    this.dohUpstream = settings.dns.dohUpstream || DEFAULT_DOH_UPSTREAM;
    this.headerSent = !responseHeader || responseHeader.length === 0;
  }

  public push(chunk: Uint8Array): void {
    if (chunk.length === 0) return;

    const merged = new Uint8Array(this.buffer.length + chunk.length);
    merged.set(this.buffer, 0);
    merged.set(chunk, this.buffer.length);
    this.buffer = merged;

    this.drainFrames();
  }

  private drainFrames(): void {
    while (this.buffer.length >= 2) {
      const frameLen = (this.buffer[0] << 8) | this.buffer[1];
      if (this.buffer.length < 2 + frameLen) {
        break;
      }

      const dnsQuery = this.buffer.slice(2, 2 + frameLen);
      this.buffer = this.buffer.slice(2 + frameLen);

      if (dnsQuery.length > 0) {
        void this.forwardDnsQuery(dnsQuery);
      }
    }
  }

  private async forwardDnsQuery(dnsQuery: Uint8Array): Promise<void> {
    try {
      const response = await fetch(this.dohUpstream, {
        method: 'POST',
        headers: {
          'content-type': 'application/dns-message',
          accept: 'application/dns-message',
        },
        body: dnsQuery,
      });

      if (!response.ok) return;

      const dnsResult = new Uint8Array(await response.arrayBuffer());
      const lenPrefix = new Uint8Array([(dnsResult.length >> 8) & 0xff, dnsResult.length & 0xff]);

      if (this.webSocket.readyState !== WS_READY_STATE_OPEN) {
        return;
      }

      if (!this.headerSent && this.responseHeader && this.responseHeader.length > 0) {
        const packet = new Uint8Array(this.responseHeader.length + 2 + dnsResult.length);
        packet.set(this.responseHeader, 0);
        packet.set(lenPrefix, this.responseHeader.length);
        packet.set(dnsResult, this.responseHeader.length + 2);
        this.headerSent = true;
        this.webSocket.send(packet.buffer);
      } else {
        const packet = new Uint8Array(2 + dnsResult.length);
        packet.set(lenPrefix, 0);
        packet.set(dnsResult, 2);
        this.webSocket.send(packet.buffer);
      }
    } catch {
      // Drop failed single DNS query without tearing down session
    }
  }
}
