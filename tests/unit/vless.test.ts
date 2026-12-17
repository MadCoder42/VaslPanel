import { afterEach, describe, expect, it, vi } from 'vitest';
import { bytesToBase64Url } from '../../src/auth/crypto';
import {
  attachVlessWebSocketSession,
  decodeEarlyDataHeader,
  parseVlessHeader,
} from '../../src/protocols/vless';
import { createDefaultSettings } from '../../src/shared/defaults';

const TEST_UUID = '11223344-5566-4778-99aa-bbccddeeff00';

function uuidToBytes(uuid: string): Uint8Array {
  const hex = uuid.replace(/-/g, '');
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function buildVlessFrame(params: {
  version?: number;
  uuid?: string;
  addons?: Uint8Array;
  command: number;
  port: number;
  addressType: number;
  addressBytes: Uint8Array;
  payload?: Uint8Array;
}): Uint8Array {
  const version = params.version ?? 0;
  const uuidBytes = uuidToBytes(params.uuid ?? TEST_UUID);
  const addons = params.addons ?? new Uint8Array(0);
  const payload = params.payload ?? new Uint8Array(0);

  const totalLen =
    1 + 16 + 1 + addons.length + 1 + 2 + 1 + params.addressBytes.length + payload.length;
  const frame = new Uint8Array(totalLen);
  const view = new DataView(frame.buffer);

  let offset = 0;
  frame[offset++] = version;
  frame.set(uuidBytes, offset);
  offset += 16;
  frame[offset++] = addons.length;
  frame.set(addons, offset);
  offset += addons.length;
  frame[offset++] = params.command;
  view.setUint16(offset, params.port, false);
  offset += 2;
  frame[offset++] = params.addressType;
  frame.set(params.addressBytes, offset);
  offset += params.addressBytes.length;
  frame.set(payload, offset);

  return frame;
}

class FakeServerWebSocket {
  public readyState = 1; // OPEN
  public sent: Uint8Array[] = [];
  public closedCode?: number;
  public closedReason?: string;
  private listeners = new Map<string, Array<(ev: unknown) => void>>();

  addEventListener(type: string, fn: (ev: unknown) => void) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(fn);
    this.listeners.set(type, arr);
  }

  emit(type: string, ev: unknown) {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(ev);
    }
  }

  send(data: Uint8Array) {
    this.sent.push(new Uint8Array(data));
  }

  close(code?: number, reason?: string) {
    if (this.closedCode === undefined) {
      this.closedCode = code;
      this.closedReason = reason;
    }
    this.readyState = 3; // CLOSED
  }
}

describe('VLESS v0 binary parser & session', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses IPv4 (ATYP 1) TCP frame and computes exact payload offset', () => {
    const payload = new TextEncoder().encode('GET / HTTP/1.1\r\n\r\n');
    const frame = buildVlessFrame({
      command: 1,
      port: 443,
      addressType: 1,
      addressBytes: new Uint8Array([93, 184, 216, 34]),
      payload,
    });

    const parsed = parseVlessHeader(frame.buffer, TEST_UUID);
    expect(parsed.hasError).toBe(false);
    expect(parsed.addressRemote).toBe('93.184.216.34');
    expect(parsed.portRemote).toBe(443);
    expect(parsed.isUDP).toBe(false);
    expect(Array.from(parsed.vlessVersion!)).toEqual([0]);
    expect(parsed.rawDataIndex).toBe(26);
    expect(new TextDecoder().decode(frame.subarray(parsed.rawDataIndex!))).toBe(
      'GET / HTTP/1.1\r\n\r\n',
    );
  });

  it('parses Domain (ATYP 2) TCP frame with uppercase expected UUID and optional addons', () => {
    const domain = 'api.example.com';
    const domainBytes = new TextEncoder().encode(domain);
    const addrField = new Uint8Array(1 + domainBytes.length);
    addrField[0] = domainBytes.length;
    addrField.set(domainBytes, 1);

    const addons = new Uint8Array([0x0a, 0x0b, 0x0c, 0x0d]);
    const payload = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);

    const frame = buildVlessFrame({
      addons,
      command: 1,
      port: 8443,
      addressType: 2,
      addressBytes: addrField,
      payload,
    });

    const parsed = parseVlessHeader(frame.buffer, TEST_UUID.toUpperCase());
    expect(parsed.hasError).toBe(false);
    expect(parsed.addressRemote).toBe('api.example.com');
    expect(parsed.portRemote).toBe(8443);
    expect(parsed.isUDP).toBe(false);
    expect(parsed.rawDataIndex).toBe(18 + addons.length + 4 + 1 + domainBytes.length);
    expect(Array.from(frame.subarray(parsed.rawDataIndex!))).toEqual([0xde, 0xad, 0xbe, 0xef]);
  });

  it('parses IPv6 (ATYP 3) TCP frame', () => {
    // 2606:4700:4700:0:0:0:0:1111
    const ipv6Bytes = new Uint8Array([
      0x26, 0x06, 0x47, 0x00, 0x47, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x11, 0x11,
    ]);
    const payload = new Uint8Array([1, 2, 3]);
    const frame = buildVlessFrame({
      command: 1,
      port: 80,
      addressType: 3,
      addressBytes: ipv6Bytes,
      payload,
    });

    const parsed = parseVlessHeader(frame.buffer, TEST_UUID);
    expect(parsed.hasError).toBe(false);
    expect(parsed.addressRemote).toBe('2606:4700:4700:0:0:0:0:1111');
    expect(parsed.portRemote).toBe(80);
    expect(parsed.isUDP).toBe(false);
    expect(parsed.rawDataIndex).toBe(38);
    expect(Array.from(frame.subarray(parsed.rawDataIndex!))).toEqual([1, 2, 3]);
  });

  it('parses UDP DNS (cmd 2, port 53)', () => {
    const dnsQuery = new Uint8Array([0x00, 0x04, 0xaa, 0xbb, 0xcc, 0xdd]);
    const frame = buildVlessFrame({
      command: 2,
      port: 53,
      addressType: 1,
      addressBytes: new Uint8Array([1, 1, 1, 1]),
      payload: dnsQuery,
    });

    const parsed = parseVlessHeader(frame.buffer, TEST_UUID);
    expect(parsed.hasError).toBe(false);
    expect(parsed.isUDP).toBe(true);
    expect(parsed.portRemote).toBe(53);
    expect(parsed.addressRemote).toBe('1.1.1.1');
    expect(Array.from(frame.subarray(parsed.rawDataIndex!))).toEqual(Array.from(dnsQuery));
  });

  it('rejects invalid UUID', () => {
    const frame = buildVlessFrame({
      uuid: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      command: 1,
      port: 443,
      addressType: 1,
      addressBytes: new Uint8Array([1, 1, 1, 1]),
    });

    const parsed = parseVlessHeader(frame.buffer, TEST_UUID);
    expect(parsed.hasError).toBe(true);
    expect(parsed.message).toMatch(/UUID/i);
  });

  it('rejects unsupported commands and address types', () => {
    const badCmd = buildVlessFrame({
      command: 3, // MUX not supported
      port: 443,
      addressType: 1,
      addressBytes: new Uint8Array([1, 1, 1, 1]),
    });
    expect(parseVlessHeader(badCmd.buffer, TEST_UUID).hasError).toBe(true);

    const badAtyp = buildVlessFrame({
      command: 1,
      port: 443,
      addressType: 9,
      addressBytes: new Uint8Array([1, 1, 1, 1]),
    });
    expect(parseVlessHeader(badAtyp.buffer, TEST_UUID).hasError).toBe(true);
  });

  it('rejects truncated frames (too short, truncated IPv4, truncated domain, truncated IPv6)', () => {
    expect(parseVlessHeader(new ArrayBuffer(10), TEST_UUID).hasError).toBe(true);

    // Truncated IPv4 (only 2 bytes of address)
    const truncV4 = buildVlessFrame({
      command: 1,
      port: 443,
      addressType: 1,
      addressBytes: new Uint8Array([1, 1, 1, 1]),
    }).slice(0, 24);
    expect(parseVlessHeader(truncV4.buffer, TEST_UUID).hasError).toBe(true);

    // Truncated domain (claims length 20, only 4 bytes provided)
    const truncDomain = buildVlessFrame({
      command: 1,
      port: 443,
      addressType: 2,
      addressBytes: new Uint8Array([20, 0x61, 0x62, 0x63, 0x64]),
    });
    expect(parseVlessHeader(truncDomain.buffer, TEST_UUID).hasError).toBe(true);

    // Truncated IPv6 (only 8 bytes instead of 16)
    const truncV6 = buildVlessFrame({
      command: 1,
      port: 443,
      addressType: 3,
      addressBytes: new Uint8Array(8),
    });
    expect(parseVlessHeader(truncV6.buffer, TEST_UUID).hasError).toBe(true);
  });

  it('decodes Sec-WebSocket-Protocol Early Data header safely', () => {
    const raw = new Uint8Array([0x00, 0xff, 0xfb, 0x10, 0x20, 0x30]);
    const b64url = bytesToBase64Url(raw);
    const decoded = decodeEarlyDataHeader(b64url);
    expect(decoded).not.toBeNull();
    expect(Array.from(decoded!)).toEqual(Array.from(raw));

    expect(decodeEarlyDataHeader(null)).toBeNull();
    expect(decodeEarlyDataHeader('   ')).toBeNull();
    expect(decodeEarlyDataHeader('!!!not-valid-base64!!!')).toBeNull();
  });

  it('rejects UDP non-53 connections in WebSocket session with close code 1008', async () => {
    const origReadyOpen = (globalThis as { WebSocket?: { READY_STATE_OPEN?: number } }).WebSocket
      ?.READY_STATE_OPEN;
    Object.defineProperty(globalThis, 'WebSocket', {
      value: { READY_STATE_OPEN: 1, READY_STATE_CLOSING: 2 },
      configurable: true,
    });

    try {
      const settings = createDefaultSettings({ UUID: TEST_UUID });
      const ws = new FakeServerWebSocket();
      const udp443 = buildVlessFrame({
        command: 2,
        port: 443,
        addressType: 1,
        addressBytes: new Uint8Array([8, 8, 8, 8]),
      });

      attachVlessWebSocketSession(ws as unknown as WebSocket, settings, undefined, udp443);
      await new Promise((r) => setTimeout(r, 20));
      expect(ws.closedCode).toBe(1008);
      expect(ws.closedReason).toMatch(/port 53/i);
    } finally {
      if (origReadyOpen !== undefined) {
        Object.defineProperty(globalThis, 'WebSocket', {
          value: { READY_STATE_OPEN: origReadyOpen },
          configurable: true,
        });
      }
    }
  });

  it('relays UDP DNS port 53 Early Data via DoH and prepends VLESS response header', async () => {
    Object.defineProperty(globalThis, 'WebSocket', {
      value: { READY_STATE_OPEN: 1, READY_STATE_CLOSING: 2 },
      configurable: true,
    });

    const dnsReplyBytes = new Uint8Array([0x12, 0x34, 0x81, 0x80, 0x00, 0x01]);
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(dnsReplyBytes, {
          status: 200,
          headers: { 'content-type': 'application/dns-message' },
        }),
      );

    const settings = createDefaultSettings({ UUID: TEST_UUID });
    const ws = new FakeServerWebSocket();
    const dnsQueryPayload = new Uint8Array([0x00, 0x04, 0x12, 0x34, 0x01, 0x00]);
    const udp53Frame = buildVlessFrame({
      command: 2,
      port: 53,
      addressType: 1,
      addressBytes: new Uint8Array([1, 1, 1, 1]),
      payload: dnsQueryPayload,
    });

    attachVlessWebSocketSession(ws as unknown as WebSocket, settings, undefined, udp53Frame);

    await vi.waitFor(() => {
      expect(ws.sent.length).toBe(1);
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const packet = ws.sent[0];
    // [0x00, 0x00] VLESS resp header + [0x00, 0x06] length prefix + 6 bytes DNS reply
    expect(Array.from(packet.slice(0, 4))).toEqual([0x00, 0x00, 0x00, 0x06]);
    expect(Array.from(packet.slice(4))).toEqual(Array.from(dnsReplyBytes));
  });
});
