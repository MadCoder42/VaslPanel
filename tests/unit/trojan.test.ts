import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseTrojanHeader, sha224Hex } from '../../src/protocols/trojan';

const TEST_PASSWORD = 'SuperSecretTrojanPassword!2026';

function buildTrojanFrame(params: {
  password?: string;
  customHash?: string;
  firstCrlf?: [number, number];
  command: number;
  atyp: number;
  addressBytes: Uint8Array;
  port: number;
  trailingCrlf?: [number, number];
  payload?: Uint8Array;
}): Uint8Array {
  const hashStr = params.customHash ?? sha224Hex(params.password ?? TEST_PASSWORD);
  const hashBytes = new TextEncoder().encode(hashStr);
  const firstCrlf = params.firstCrlf ?? [0x0d, 0x0a];
  const trailingCrlf = params.trailingCrlf ?? [0x0d, 0x0a];
  const payload = params.payload ?? new Uint8Array(0);

  const totalLen =
    hashBytes.length + 2 + 1 + 1 + params.addressBytes.length + 2 + 2 + payload.length;
  const frame = new Uint8Array(totalLen);
  const view = new DataView(frame.buffer);

  let offset = 0;
  frame.set(hashBytes, offset);
  offset += hashBytes.length;
  frame[offset++] = firstCrlf[0];
  frame[offset++] = firstCrlf[1];
  frame[offset++] = params.command;
  frame[offset++] = params.atyp;
  frame.set(params.addressBytes, offset);
  offset += params.addressBytes.length;
  view.setUint16(offset, params.port, false);
  offset += 2;
  frame[offset++] = trailingCrlf[0];
  frame[offset++] = trailingCrlf[1];
  frame.set(payload, offset);

  return frame;
}

describe('Trojan SHA-224 & binary parser', () => {
  it('matches NIST FIPS 180-4 SHA-224 test vectors and Node crypto', () => {
    // Empty string
    expect(sha224Hex('')).toBe(
      'd14a028c2a3a2bc9476102bb288234c415a2b01f828ea62ac5b3e42f',
    );
    // "abc"
    expect(sha224Hex('abc')).toBe(
      '23097d223405d8228642a477bda255b32aadbce4bda0b3f7e36c9da7',
    );
    // 56-byte NIST two-block vector
    expect(sha224Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '75388b16512776cc5dba5da1fd890150b0c6455cb4f58b1952522525',
    );

    // Multi-block UTF-8 password compared against Node's OpenSSL SHA-224
    const longPassword =
      'vasl-panel-multi-block-trojan-password-with-utf8-سلام-0123456789-abcdefghij';
    const expected = createHash('sha224').update(longPassword, 'utf8').digest('hex');
    expect(sha224Hex(longPassword)).toBe(expected);
    expect(sha224Hex(longPassword)).toHaveLength(56);
  });

  it('parses IPv4 (ATYP 0x01) TCP Trojan frame with payload offset', () => {
    const payload = new TextEncoder().encode('HELLO-TROJAN');
    const frame = buildTrojanFrame({
      command: 0x01,
      atyp: 0x01,
      addressBytes: new Uint8Array([104, 16, 132, 229]),
      port: 443,
      payload,
    });

    const parsed = parseTrojanHeader(frame.buffer, TEST_PASSWORD);
    expect(parsed.hasError).toBe(false);
    expect(parsed.addressRemote).toBe('104.16.132.229');
    expect(parsed.portRemote).toBe(443);
    expect(parsed.isUDP).toBe(false);
    expect(parsed.rawDataIndex).toBe(68);
    expect(new TextDecoder().decode(frame.subarray(parsed.rawDataIndex!))).toBe('HELLO-TROJAN');
  });

  it('parses Domain (ATYP 0x03) TCP Trojan frame', () => {
    const domain = 'cloudflare.com';
    const domainBytes = new TextEncoder().encode(domain);
    const addr = new Uint8Array(1 + domainBytes.length);
    addr[0] = domainBytes.length;
    addr.set(domainBytes, 1);

    const payload = new Uint8Array([0x16, 0x03, 0x01]);
    const frame = buildTrojanFrame({
      command: 0x01,
      atyp: 0x03,
      addressBytes: addr,
      port: 8443,
      payload,
    });

    const parsed = parseTrojanHeader(frame.buffer, TEST_PASSWORD);
    expect(parsed.hasError).toBe(false);
    expect(parsed.addressRemote).toBe('cloudflare.com');
    expect(parsed.portRemote).toBe(8443);
    expect(parsed.isUDP).toBe(false);
    expect(Array.from(frame.subarray(parsed.rawDataIndex!))).toEqual([0x16, 0x03, 0x01]);
  });

  it('parses IPv6 (ATYP 0x04) TCP Trojan frame', () => {
    const ipv6Bytes = new Uint8Array([
      0x20, 0x01, 0x0d, 0xb8, 0x00, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01,
    ]);
    const frame = buildTrojanFrame({
      command: 0x01,
      atyp: 0x04,
      addressBytes: ipv6Bytes,
      port: 443,
      payload: new Uint8Array([0xaa, 0xbb]),
    });

    const parsed = parseTrojanHeader(frame.buffer, TEST_PASSWORD);
    expect(parsed.hasError).toBe(false);
    expect(parsed.addressRemote).toBe('2001:db8:0:0:0:0:0:1');
    expect(parsed.portRemote).toBe(443);
    expect(parsed.isUDP).toBe(false);
    expect(parsed.rawDataIndex).toBe(80);
    expect(Array.from(frame.subarray(parsed.rawDataIndex!))).toEqual([0xaa, 0xbb]);
  });

  it('detects UDP Associate command (0x03)', () => {
    const frame = buildTrojanFrame({
      command: 0x03,
      atyp: 0x01,
      addressBytes: new Uint8Array([8, 8, 8, 8]),
      port: 53,
    });

    const parsed = parseTrojanHeader(frame.buffer, TEST_PASSWORD);
    expect(parsed.hasError).toBe(false);
    expect(parsed.isUDP).toBe(true);
    expect(parsed.addressRemote).toBe('8.8.8.8');
    expect(parsed.portRemote).toBe(53);
  });

  it('rejects wrong password', () => {
    const frame = buildTrojanFrame({
      password: 'WrongPassword123',
      command: 0x01,
      atyp: 0x01,
      addressBytes: new Uint8Array([1, 1, 1, 1]),
      port: 443,
    });

    const parsed = parseTrojanHeader(frame.buffer, TEST_PASSWORD);
    expect(parsed.hasError).toBe(true);
    expect(parsed.message).toMatch(/password hash/i);
  });

  it('rejects missing CRLF after hash or after port', () => {
    const badFirstCrlf = buildTrojanFrame({
      firstCrlf: [0x0d, 0x00],
      command: 0x01,
      atyp: 0x01,
      addressBytes: new Uint8Array([1, 1, 1, 1]),
      port: 443,
    });
    const res1 = parseTrojanHeader(badFirstCrlf.buffer, TEST_PASSWORD);
    expect(res1.hasError).toBe(true);
    expect(res1.message).toMatch(/CRLF/i);

    const badTrailingCrlf = buildTrojanFrame({
      trailingCrlf: [0x0a, 0x0d],
      command: 0x01,
      atyp: 0x01,
      addressBytes: new Uint8Array([1, 1, 1, 1]),
      port: 443,
    });
    const res2 = parseTrojanHeader(badTrailingCrlf.buffer, TEST_PASSWORD);
    expect(res2.hasError).toBe(true);
    expect(res2.message).toMatch(/trailing CRLF/i);
  });

  it('rejects unsupported commands, unsupported ATYP, and truncated frames', () => {
    expect(parseTrojanHeader(new ArrayBuffer(50), TEST_PASSWORD).hasError).toBe(true);

    const badCmd = buildTrojanFrame({
      command: 0x02,
      atyp: 0x01,
      addressBytes: new Uint8Array([1, 1, 1, 1]),
      port: 443,
    });
    expect(parseTrojanHeader(badCmd.buffer, TEST_PASSWORD).hasError).toBe(true);

    const badAtyp = buildTrojanFrame({
      command: 0x01,
      atyp: 0x02,
      addressBytes: new Uint8Array([1, 1, 1, 1]),
      port: 443,
    });
    expect(parseTrojanHeader(badAtyp.buffer, TEST_PASSWORD).hasError).toBe(true);

    const truncatedV6 = buildTrojanFrame({
      command: 0x01,
      atyp: 0x04,
      addressBytes: new Uint8Array(6),
      port: 443,
    });
    expect(parseTrojanHeader(truncatedV6.buffer, TEST_PASSWORD).hasError).toBe(true);
  });
});
