import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkProxyIpConnectivity,
  connectOutbound,
  parseHostPort,
} from '../../src/outbound/dialer';
import {
  buildHttpConnectRequest,
  dialHttpProxy,
  parseHttpProxyUrl,
} from '../../src/outbound/http-proxy';
import { ipv4ToNat64, resolveHostToNat64 } from '../../src/outbound/nat64';
import {
  buildSocks5Auth,
  buildSocks5ConnectRequest,
  buildSocks5Greeting,
  dialSocks5,
  parseSocks5ProxyUrl,
} from '../../src/outbound/socks5';
import { createDefaultSettings } from '../../src/shared/defaults';
import { createMockSocket } from '../fixtures/cloudflare-sockets-mock';

describe('Outbound dialer & proxy helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('NAT64 synthesis', () => {
    it('synthesizes IPv6 addresses with 2602:fc59:b0:64:: and 64:ff9b:: prefixes', () => {
      expect(ipv4ToNat64('1.1.1.1', '2602:fc59:b0:64::')).toBe('2602:fc59:b0:64::101:101');
      expect(ipv4ToNat64('192.0.2.33', '64:ff9b::')).toBe('64:ff9b::c000:221');
      expect(ipv4ToNat64('8.8.4.4', '64:ff9b::/96')).toBe('64:ff9b::808:404');
      expect(ipv4ToNat64('104.16.132.229', '[2602:fc59:b0:64::]')).toBe(
        '2602:fc59:b0:64::6810:84e5',
      );
    });

    it('rejects invalid IPv4 or NAT64 prefixes', () => {
      expect(() => ipv4ToNat64('999.1.1.1', '64:ff9b::')).toThrow();
      expect(() => ipv4ToNat64('1.1.1.1', 'not-ipv6')).toThrow();
      expect(() => ipv4ToNat64('1.1.1.1', '2602::b0::64::')).toThrow();
    });

    it('resolves domains via DoH JSON and passes IPv6 straight through', async () => {
      expect(await resolveHostToNat64('2606:4700::1', '64:ff9b::')).toBe('2606:4700::1');
      expect(await resolveHostToNat64('1.2.3.4', '64:ff9b::')).toBe('64:ff9b::102:304');

      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            Status: 0,
            Answer: [{ type: 1, data: '93.184.216.34' }],
          }),
          { status: 200, headers: { 'content-type': 'application/dns-json' } },
        ),
      );

      expect(await resolveHostToNat64('example.com', '64:ff9b::')).toBe('64:ff9b::5db8:d822');
    });
  });

  describe('parseHostPort (ProxyIP parsing)', () => {
    it('parses IPv4, Domain, [IPv6]:port, raw IPv6, and default ports', () => {
      expect(parseHostPort('1.2.3.4:8443')).toEqual({ host: '1.2.3.4', port: 8443 });
      expect(parseHostPort('1.2.3.4', 443)).toEqual({ host: '1.2.3.4', port: 443 });
      expect(parseHostPort('proxy.example.com:2053')).toEqual({
        host: 'proxy.example.com',
        port: 2053,
      });
      expect(parseHostPort('proxy.example.com', 80)).toEqual({
        host: 'proxy.example.com',
        port: 80,
      });
      expect(parseHostPort('[2606:4700::1]:2408')).toEqual({
        host: '2606:4700::1',
        port: 2408,
      });
      expect(parseHostPort('[2606:4700::1]', 443)).toEqual({
        host: '2606:4700::1',
        port: 443,
      });
      expect(parseHostPort('2606:4700::1', 443)).toEqual({
        host: '2606:4700::1',
        port: 443,
      });
    });

    it('throws on malformed host:port entries', () => {
      expect(() => parseHostPort('')).toThrow();
      expect(() => parseHostPort('[2606:4700::1')).toThrow();
      expect(() => parseHostPort('1.2.3.4:99999')).toThrow();
      expect(() => parseHostPort('1.2.3.4:0')).toThrow();
      expect(() => parseHostPort(':443')).toThrow();
    });
  });

  describe('SOCKS5 helpers & handshake', () => {
    it('builds valid SOCKS5 greeting, RFC 1929 auth, and CONNECT packets', () => {
      expect(Array.from(buildSocks5Greeting(false))).toEqual([0x05, 0x01, 0x00]);
      expect(Array.from(buildSocks5Greeting(true))).toEqual([0x05, 0x02, 0x00, 0x02]);

      const auth = buildSocks5Auth('alice', 's3cr3t');
      expect(auth[0]).toBe(0x01);
      expect(auth[1]).toBe(5);
      expect(new TextDecoder().decode(auth.subarray(2, 7))).toBe('alice');
      expect(auth[7]).toBe(6);
      expect(new TextDecoder().decode(auth.subarray(8, 14))).toBe('s3cr3t');

      // IPv4 CONNECT
      const reqV4 = buildSocks5ConnectRequest('1.2.3.4', 443);
      expect(Array.from(reqV4)).toEqual([0x05, 0x01, 0x00, 0x01, 1, 2, 3, 4, 0x01, 0xbb]);

      // Domain CONNECT
      const reqDom = buildSocks5ConnectRequest('example.com', 80);
      expect(Array.from(reqDom.slice(0, 5))).toEqual([0x05, 0x01, 0x00, 0x03, 11]);
      expect(new TextDecoder().decode(reqDom.slice(5, 16))).toBe('example.com');
      expect(Array.from(reqDom.slice(16))).toEqual([0x00, 0x50]);

      // IPv6 CONNECT
      const reqV6 = buildSocks5ConnectRequest('2001:db8::1', 443);
      expect(Array.from(reqV6.slice(0, 4))).toEqual([0x05, 0x01, 0x00, 0x04]);
      expect(reqV6.length).toBe(22);
      expect(Array.from(reqV6.slice(4, 8))).toEqual([0x20, 0x01, 0x0d, 0xb8]);
      expect(Array.from(reqV6.slice(18, 22))).toEqual([0x00, 0x01, 0x01, 0xbb]);
    });

    it('parses SOCKS5 proxy URLs with and without scheme/credentials', () => {
      expect(parseSocks5ProxyUrl('socks5://user:p%40ss@127.0.0.1:10808')).toEqual({
        host: '127.0.0.1',
        port: 10808,
        username: 'user',
        password: 'p@ss',
      });
      expect(parseSocks5ProxyUrl('proxy.local')).toEqual({
        host: 'proxy.local',
        port: 1080,
        username: undefined,
        password: undefined,
      });
      expect(parseSocks5ProxyUrl('')).toBeNull();
    });

    it('completes authenticated SOCKS5 dial handshake and rejects auth failure', async () => {
      const okMock = createMockSocket({
        initialIncoming: [
          new Uint8Array([0x05, 0x02]), // choose username/password auth
          new Uint8Array([0x01, 0x00]), // auth OK
          new Uint8Array([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]), // CONNECT OK
        ],
      });

      const sock = await dialSocks5(
        'socks5://bob:secret@10.0.0.2:1080',
        'example.com',
        443,
        () => okMock.socket,
      );
      expect(sock).toBe(okMock.socket);
      expect(okMock.writtenChunks.length).toBe(3);
      expect(Array.from(okMock.writtenChunks[0])).toEqual([0x05, 0x02, 0x00, 0x02]);

      const failMock = createMockSocket({
        initialIncoming: [
          new Uint8Array([0x05, 0x02]),
          new Uint8Array([0x01, 0x01]), // auth failed
        ],
      });

      await expect(
        dialSocks5('socks5://bob:wrong@10.0.0.2:1080', 'example.com', 443, () => failMock.socket),
      ).rejects.toThrow(/authentication failed/i);
      expect(failMock.isClosed()).toBe(true);
    });
  });

  describe('HTTP CONNECT helpers & handshake', () => {
    it('builds HTTP CONNECT requests with and without Basic Auth', () => {
      const noAuth = new TextDecoder().decode(buildHttpConnectRequest('example.com', 443));
      expect(noAuth).toContain('CONNECT example.com:443 HTTP/1.1\r\n');
      expect(noAuth).toContain('Host: example.com:443\r\n');
      expect(noAuth).not.toContain('Proxy-Authorization');
      expect(noAuth.endsWith('\r\n\r\n')).toBe(true);

      const withAuth = new TextDecoder().decode(
        buildHttpConnectRequest('2606:4700::1', 443, 'admin', 'pass123'),
      );
      expect(withAuth).toContain('CONNECT [2606:4700::1]:443 HTTP/1.1\r\n');
      expect(withAuth).toContain(`Proxy-Authorization: Basic ${btoa('admin:pass123')}\r\n`);
    });

    it('parses HTTP proxy URLs cleanly', () => {
      expect(parseHttpProxyUrl('http://u:p@proxy.example.com:3128')).toEqual({
        host: 'proxy.example.com',
        port: 3128,
        username: 'u',
        password: 'p',
      });
      expect(parseHttpProxyUrl('https://proxy.example.com')).toEqual({
        host: 'proxy.example.com',
        port: 443,
        username: undefined,
        password: undefined,
      });
      expect(parseHttpProxyUrl('127.0.0.1')).toEqual({
        host: '127.0.0.1',
        port: 8080,
        username: undefined,
        password: undefined,
      });
      expect(parseHttpProxyUrl('')).toBeNull();
    });

    it('completes HTTP CONNECT handshake and rejects 407', async () => {
      const okMock = createMockSocket({
        initialIncoming: [
          new TextEncoder().encode('HTTP/1.1 200 Connection Established\r\n\r\n'),
        ],
      });
      const sock = await dialHttpProxy(
        'http://u:p@127.0.0.1:8080',
        'example.com',
        443,
        () => okMock.socket,
      );
      expect(sock).toBe(okMock.socket);

      const failMock = createMockSocket({
        initialIncoming: [
          new TextEncoder().encode('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n'),
        ],
      });
      await expect(
        dialHttpProxy('http://127.0.0.1:8080', 'example.com', 443, () => failMock.socket),
      ).rejects.toThrow(/407/);
      expect(failMock.isClosed()).toBe(true);
    });
  });

  describe('connectOutbound fallback & checkProxyIpConnectivity', () => {
    it('falls back from failed direct connection to configured ProxyIP', async () => {
      const settings = createDefaultSettings();
      settings.outboundMode = 'direct';
      settings.proxyIPs = ['198.51.100.10:8443'];
      settings.nat64Prefix = '';

      const attempts: Array<{ hostname: string; port: number }> = [];
      const connectFn = (addr: { hostname: string; port: number }) => {
        attempts.push(addr);
        if (addr.hostname === 'target.example.com') {
          return createMockSocket({ failOpened: new Error('Direct blocked') }).socket;
        }
        return createMockSocket().socket;
      };

      const sock = await connectOutbound('target.example.com', 443, settings, undefined, connectFn);
      expect(sock).toBeDefined();
      expect(attempts).toEqual([
        { hostname: 'target.example.com', port: 443 },
        { hostname: '198.51.100.10', port: 8443 },
      ]);
    });

    it('checks ProxyIP connectivity and reports both online and failed targets', async () => {
      const connectFn = (addr: { hostname: string; port: number }) => {
        if (addr.hostname === 'bad.example.com') {
          return createMockSocket({ failOpened: new Error('Connection refused') }).socket;
        }
        return createMockSocket().socket;
      };

      const results = await checkProxyIpConnectivity(
        ['1.2.3.4:443', 'bad.example.com:443'],
        connectFn,
        1000,
      );
      expect(results).toHaveLength(2);
      expect(results[0].ok).toBe(true);
      expect(results[0].latencyMs).toBeGreaterThanOrEqual(0);
      expect(results[1].ok).toBe(false);
      expect(results[1].error).toMatch(/Connection refused/);
    });
  });
});
