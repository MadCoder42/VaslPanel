import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateClashYaml } from '../../src/cores/clash';
import { generateSingboxConfig } from '../../src/cores/singbox';
import { generateNormalUris, getWsAlpn, randomizeHostnameCase } from '../../src/cores/uri';
import { generateXrayConfigs } from '../../src/cores/xray';
import { getSettings } from '../../src/kv/store';
import { attachTrojanWebSocketSession, sha224Hex } from '../../src/protocols/trojan';
import { attachVlessWebSocketSession, decodeEarlyDataHeader } from '../../src/protocols/vless';
import { createDefaultSettings } from '../../src/shared/defaults';
import worker from '../../src/worker';
import { connect, createMockSocket } from '../fixtures/cloudflare-sockets-mock';
import { MockKVNamespace } from '../fixtures/mock-kv';

const encoder = new TextEncoder();

function uuidToBytes(uuid: string): Uint8Array {
  const hex = uuid.replace(/-/g, '');
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function buildVlessTcpPacket(uuid: string, host: string, port: number, payload: Uint8Array): Uint8Array {
  const hostBytes = encoder.encode(host);
  const packet = new Uint8Array(1 + 16 + 1 + 1 + 2 + 1 + 1 + hostBytes.length + payload.length);
  let offset = 0;
  packet[offset++] = 0; // version 0
  packet.set(uuidToBytes(uuid), offset);
  offset += 16;
  packet[offset++] = 0; // addons len
  packet[offset++] = 1; // TCP
  packet[offset++] = (port >> 8) & 0xff;
  packet[offset++] = port & 0xff;
  packet[offset++] = 2; // Domain
  packet[offset++] = hostBytes.length;
  packet.set(hostBytes, offset);
  offset += hostBytes.length;
  packet.set(payload, offset);
  return packet;
}

function buildTrojanTcpPacket(password: string, host: string, port: number, payload: Uint8Array): Uint8Array {
  const hashBytes = encoder.encode(sha224Hex(password));
  const hostBytes = encoder.encode(host);
  const packet = new Uint8Array(56 + 2 + 1 + 1 + 1 + hostBytes.length + 2 + 2 + payload.length);
  let offset = 0;
  packet.set(hashBytes, offset);
  offset += 56;
  packet[offset++] = 0x0d;
  packet[offset++] = 0x0a;
  packet[offset++] = 0x01; // TCP
  packet[offset++] = 0x03; // Domain
  packet[offset++] = hostBytes.length;
  packet.set(hostBytes, offset);
  offset += hostBytes.length;
  packet[offset++] = (port >> 8) & 0xff;
  packet[offset++] = port & 0xff;
  packet[offset++] = 0x0d;
  packet[offset++] = 0x0a;
  packet.set(payload, offset);
  return packet;
}

function createFakeServerWebSocket() {
  const listeners: Record<string, Array<(ev: unknown) => void>> = {};
  const sent: Uint8Array[] = [];
  let closedCode: number | null = null;

  const ws = {
    readyState: 1, // OPEN (even when WebSocket.READY_STATE_OPEN is undefined!)
    addEventListener(type: string, cb: (ev: unknown) => void) {
      (listeners[type] ||= []).push(cb);
    },
    removeEventListener(type: string, cb: (ev: unknown) => void) {
      listeners[type] = (listeners[type] || []).filter((fn) => fn !== cb);
    },
    send(data: Uint8Array | ArrayBuffer) {
      sent.push(data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data));
    },
    close(code = 1000) {
      closedCode = code;
      ws.readyState = 3;
    },
  } as unknown as WebSocket;

  return {
    ws,
    sent,
    getClosedCode: () => closedCode,
    emitMessage(data: Uint8Array) {
      for (const cb of listeners['message'] || []) {
        cb({ data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) });
      }
    },
  };
}

async function flushMicrotasks(ms = 30) {
  await new Promise((r) => setTimeout(r, ms));
}

describe('WebSocket EOF Regression Tests', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('pipes VLESS TCP response even when WebSocket.READY_STATE_OPEN is undefined (workerd 2025)', async () => {
    // Verify in Node that WebSocket.READY_STATE_OPEN is indeed undefined (same as modern workerd)
    expect((WebSocket as unknown as Record<string, unknown>).READY_STATE_OPEN).toBeUndefined();

    const settings = createDefaultSettings();
    const remote = createMockSocket();
    connect.mockImplementationOnce(() => remote.socket);

    const fakeWs = createFakeServerWebSocket();
    const clientPayload = encoder.encode('CLIENT_HELLO');
    const vlessPacket = buildVlessTcpPacket(settings.uuid, 'example.com', 443, clientPayload);

    attachVlessWebSocketSession(fakeWs.ws, settings, undefined, vlessPacket);
    await flushMicrotasks();

    // Remote should have received clientPayload
    expect(remote.writtenChunks.length).toBe(1);
    expect(new TextDecoder().decode(remote.writtenChunks[0])).toBe('CLIENT_HELLO');

    // Push server reply
    remote.pushIncoming(encoder.encode('SERVER_HELLO'));
    await flushMicrotasks();

    // WebSocket MUST stay open and receive [0, 0] + SERVER_HELLO (not EOF!)
    expect(fakeWs.sent.length).toBe(1);
    expect(fakeWs.sent[0][0]).toBe(0);
    expect(fakeWs.sent[0][1]).toBe(0);
    expect(new TextDecoder().decode(fakeWs.sent[0].subarray(2))).toBe('SERVER_HELLO');
    expect(fakeWs.ws.readyState).toBe(1);

    remote.closeIncoming();
    await flushMicrotasks();
    expect(fakeWs.getClosedCode()).toBe(1000);
  });

  it('retries ProxyIP automatically when Direct closes with 0 bytes (Cloudflare-to-Cloudflare EOF)', async () => {
    const settings = createDefaultSettings();
    settings.outboundMode = 'direct';
    settings.proxyIPs = ['198.51.100.10:443'];

    // First socket (direct) opens, accepts write, then immediately closes with 0 bytes (CF anti-loop)
    const directSocket = createMockSocket();
    // Second socket (ProxyIP fallback) replies normally
    const proxyIpSocket = createMockSocket({
      initialIncoming: [encoder.encode('PROXYIP_REPLY')],
    });

    connect
      .mockImplementationOnce(() => {
        setTimeout(() => directSocket.closeIncoming(), 5);
        return directSocket.socket;
      })
      .mockImplementationOnce(() => proxyIpSocket.socket);

    const fakeWs = createFakeServerWebSocket();
    const payload = encoder.encode('TLS_CLIENT_HELLO');
    const vlessPacket = buildVlessTcpPacket(settings.uuid, 'cp.cloudflare.com', 443, payload);

    attachVlessWebSocketSession(fakeWs.ws, settings, undefined, vlessPacket);
    await flushMicrotasks(60);

    // Connect should have been called twice: first cp.cloudflare.com, then ProxyIP 198.51.100.10
    expect(connect).toHaveBeenCalledTimes(2);
    expect(connect.mock.calls[0][0]).toEqual({ hostname: 'cp.cloudflare.com', port: 443 });
    expect(connect.mock.calls[1][0]).toEqual({ hostname: '198.51.100.10', port: 443 });

    // Payload should be replayed ONCE to ProxyIP without duplication
    expect(proxyIpSocket.writtenChunks.length).toBe(1);
    expect(new TextDecoder().decode(proxyIpSocket.writtenChunks[0])).toBe('TLS_CLIENT_HELLO');

    // WebSocket received VLESS header + PROXYIP_REPLY instead of EOF
    expect(fakeWs.sent.length).toBe(1);
    expect(new TextDecoder().decode(fakeWs.sent[0].subarray(2))).toBe('PROXYIP_REPLY');
  });

  it('pipes Trojan TCP response and retries on 0-byte direct close', async () => {
    const settings = createDefaultSettings();
    settings.outboundMode = 'direct';
    settings.proxyIPs = ['203.0.113.5:443'];

    const directSocket = createMockSocket();
    const proxySocket = createMockSocket({
      initialIncoming: [encoder.encode('TROJAN_OK')],
    });

    connect
      .mockImplementationOnce(() => {
        setTimeout(() => directSocket.closeIncoming(), 5);
        return directSocket.socket;
      })
      .mockImplementationOnce(() => proxySocket.socket);

    const fakeWs = createFakeServerWebSocket();
    const packet = buildTrojanTcpPacket(settings.trojanPassword, 'cp.cloudflare.com', 443, encoder.encode('HELLO'));

    attachTrojanWebSocketSession(fakeWs.ws, settings, undefined, packet);
    await flushMicrotasks(60);

    expect(connect).toHaveBeenCalledTimes(2);
    expect(fakeWs.sent.length).toBe(1);
    expect(new TextDecoder().decode(fakeWs.sent[0])).toBe('TROJAN_OK');
  });

  it('ignores comma-separated subprotocols and short non-early-data Sec-WebSocket-Protocol tokens', () => {
    expect(decodeEarlyDataHeader('vless, trojan')).toBeNull();
    expect(decodeEarlyDataHeader('')).toBeNull();
    // "binary" decodes to only 4 bytes (< 24 byte VLESS minimum) so handlers fall through to WS message
    const shortToken = decodeEarlyDataHeader('binary');
    expect(shortToken === null || shortToken.length < 24).toBe(true);
  });

  it('forces http/1.1 ALPN for WebSocket TLS across URIs, Xray, Sing-box, and Clash even if KV had h2', () => {
    expect(getWsAlpn(['h2', 'http/1.1'])).toEqual(['http/1.1']);
    expect(getWsAlpn(['h2'])).toEqual(['http/1.1']);
    expect(getWsAlpn([])).toEqual(['http/1.1']);

    const settings = createDefaultSettings();
    expect(settings.alpn).toEqual(['http/1.1']);

    // Simulate legacy KV value with h2
    settings.alpn = ['h2', 'http/1.1'];

    const uris = generateNormalUris(settings, 'example.workers.dev');
    expect(uris[0]).toContain('alpn=http%2F1.1');
    expect(uris[0]).not.toContain('h2');

    const xray = generateXrayConfigs(settings, 'example.workers.dev');
    const xrayText = JSON.stringify(xray);
    expect(xrayText).not.toContain('"h2"');

    const sb = generateSingboxConfig(settings, 'example.workers.dev');
    const sbOutbounds = sb.outbounds as Array<{ tls?: { alpn?: string[] } }>;
    const tlsOut = sbOutbounds.find((o) => o.tls?.alpn);
    expect(tlsOut?.tls?.alpn).toEqual(['http/1.1']);

    const clashYaml = generateClashYaml(settings, 'example.workers.dev');
    expect(clashYaml).not.toContain('- h2');
  });

  it('keeps UUID & Trojan password identical across requests on fresh KV and stateless mode', async () => {
    // 1. Fresh bound KV (never saved manually yet) must auto-persist credentials on first read
    const kv = new MockKVNamespace();
    const firstKv = await getSettings({ PANEL_KV: kv as unknown as KVNamespace });
    const secondKv = await getSettings({ PANEL_KV: kv as unknown as KVNamespace });
    expect(firstKv.uuid).toBe(secondKv.uuid);
    expect(firstKv.trojanPassword).toBe(secondKv.trojanPassword);

    // 2. Stateless mode (no KV, no UUID env) must return deterministic credentials across requests
    const firstStateless = await getSettings({});
    const secondStateless = await getSettings({});
    expect(firstStateless.uuid).toBe(secondStateless.uuid);
    expect(firstStateless.trojanPassword).toBe(secondStateless.trojanPassword);
  });

  it('randomizes SNI casing by default while keeping Host lowercase and supports disabling', () => {
    const randomized = randomizeHostnameCase('vpn.example.com');
    expect(randomized.toLowerCase()).toBe('vpn.example.com');
    expect(/[A-Z]/.test(randomized)).toBe(true);
    expect(/[a-z]/.test(randomized)).toBe(true);

    const settings = createDefaultSettings();
    expect(settings.randomizeSni).toBe(true);

    const urisOn = generateNormalUris(settings, 'vpn.example.com');
    const urlOn = new URL(urisOn[0]);
    const sniOn = urlOn.searchParams.get('sni')!;
    expect(sniOn.toLowerCase()).toBe('vpn.example.com');
    expect(/[A-Z]/.test(sniOn) && /[a-z]/.test(sniOn)).toBe(true);
    expect(urlOn.searchParams.get('host')).toBe('vpn.example.com');

    settings.randomizeSni = false;
    const urisOff = generateNormalUris(settings, 'vpn.example.com');
    const urlOff = new URL(urisOff[0]);
    expect(urlOff.searchParams.get('sni')).toBe('vpn.example.com');
  });

  it('tries Direct first even in proxyip mode so non-Cloudflare traffic (e.g. Telegram) stays fast', async () => {
    const settings = createDefaultSettings();
    settings.outboundMode = 'proxyip';
    settings.proxyIPs = ['198.51.100.10:443'];

    const directSocket = createMockSocket({
      initialIncoming: [encoder.encode('TELEGRAM_FAST')],
    });
    connect.mockImplementationOnce(() => directSocket.socket);

    const fakeWs = createFakeServerWebSocket();
    const packet = buildVlessTcpPacket(settings.uuid, '149.154.167.51', 443, encoder.encode('MTPROTO'));

    attachVlessWebSocketSession(fakeWs.ws, settings, undefined, packet);
    await flushMicrotasks(50);

    // Must connect directly to Telegram IP without routing through Cloudflare ProxyIP
    expect(connect).toHaveBeenCalledTimes(1);
    expect(connect.mock.calls[0][0]).toEqual({ hostname: '149.154.167.51', port: 443 });
    expect(fakeWs.sent.length).toBe(1);
    expect(new TextDecoder().decode(fakeWs.sent[0].subarray(2))).toBe('TELEGRAM_FAST');
  });

  it('defaults wsPath to /api/v1/sync with random suffix, supports relay= override, and rejects legacy proxy paths', async () => {
    const settings = createDefaultSettings();
    expect(settings.wsPath).toBe('/api/v1/sync');

    const uris = generateNormalUris(settings, 'edge.example.com');
    expect(uris.length).toBeGreaterThan(0);
    for (const uri of uris) {
      const wsPath = new URL(uri).searchParams.get('path') ?? '';
      expect(wsPath).toMatch(/^\/api\/v1\/sync\/s[a-z0-9]{6}\?ed=2048$/);
    }

    const kv = new MockKVNamespace();
    await kv.put('vasl:settings', JSON.stringify(settings));
    const env = { PANEL_KV: kv as unknown as KVNamespace };
    const ctx = {
      waitUntil: vi.fn(),
      passThroughOnException: vi.fn(),
      props: {},
    } as unknown as ExecutionContext;

    const wsPairCalls: number[] = [];
    const origWsPair = (globalThis as Record<string, unknown>).WebSocketPair;
    (globalThis as Record<string, unknown>).WebSocketPair = class MockWebSocketPair {
      0: WebSocket;
      1: WebSocket;
      constructor() {
        wsPairCalls.push(1);
        const server = createFakeServerWebSocket();
        (server.ws as unknown as { accept: () => void }).accept = vi.fn();
        this[0] = {} as WebSocket;
        this[1] = server.ws;
      }
    };

    try {
      // Legacy hardcoded proxy paths must NOT trigger WebSocket upgrades
      for (const legacyPath of ['/vless', '/trojan', '/vl', '/vl/test', '/tr', '/tr/test']) {
        const res = await worker.fetch(
          new Request(`https://edge.example.com${legacyPath}`, {
            headers: { Upgrade: 'websocket' },
          }),
          env,
          ctx,
        );
        expect(res.status).not.toBe(101);
      }
      expect(wsPairCalls.length).toBe(0);

      // Neutral /api/v1/sync/<random> with ?relay= and /relay= must enter WS upgrade
      for (const stealthPath of [
        '/api/v1/sync/s4k9x2?relay=198.51.100.20:443',
        '/api/v1/sync/s4k9x2/relay=198.51.100.21:443',
      ]) {
        const beforeCount = wsPairCalls.length;
        try {
          await worker.fetch(
            new Request(`https://edge.example.com${stealthPath}`, {
              headers: { Upgrade: 'websocket' },
            }),
            env,
            ctx,
          );
        } catch {
          // Node undici rejects Response status 101; reaching WebSocketPair proves routing matched
        }
        expect(wsPairCalls.length).toBe(beforeCount + 1);
      }
    } finally {
      if (origWsPair === undefined) {
        delete (globalThis as Record<string, unknown>).WebSocketPair;
      } else {
        (globalThis as Record<string, unknown>).WebSocketPair = origWsPair;
      }
    }
  });
});
