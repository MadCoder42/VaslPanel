import { describe, expect, it } from 'vitest';
import {
  clearSessionCookie,
  constantTimeEqual,
  createSessionToken,
  hashPassword,
  parseCookies,
  serializeSessionCookie,
  verifyPassword,
  verifySessionToken,
} from '../../src/auth/crypto';
import {
  createDefaultSettings,
  getEffectiveSanctionDomains,
  mergeSettings,
} from '../../src/shared/defaults';
import { isValidDnsServer, validateSettings } from '../../src/shared/validators';

describe('Validators & WebCrypto Auth', () => {
  describe('validateSettings', () => {
    it('accepts valid default settings with zero errors', () => {
      const settings = createDefaultSettings();
      expect(validateSettings(settings)).toEqual({});
    });

    it('detects invalid UUID, colliding panelPath/subPath, bad paths, ports, cleanIPs, fragment ranges, and reverse-proxy URL', () => {
      const settings = createDefaultSettings();
      settings.uuid = 'not-a-valid-uuid';
      settings.panelPath = 'same-path';
      settings.subPath = '/same-path/';
      settings.trojanPassword = '123';
      settings.wsPath = 'ws-without-leading-slash';
      settings.earlyData = 99999;
      settings.tlsPorts = [9999];
      settings.enableNonTls = true;
      settings.nonTlsPorts = [443];
      settings.cleanIPs = ['999.999.999.999'];
      settings.cleanDomains = ['not_a_domain'];
      settings.proxyIPs = ['bad:port:extra:999999'];
      settings.outboundMode = 'nat64';
      settings.nat64Prefix = 'invalid-prefix';
      settings.chainProxyUri = 'ftp://unsupported.local';
      settings.fragment.enabled = true;
      settings.fragment.length = 'abc-def';
      settings.fragment.interval = '-10';
      settings.camouflage.mode = 'reverse-proxy';
      settings.camouflage.fallbackUrl = 'javascript:alert(1)';
      settings.updateIntervalHours = 0;

      const errors = validateSettings(settings);
      expect(errors.uuid).toBeDefined();
      expect(errors.subPath).toMatch(/different from panel path/i);
      expect(errors.trojanPassword).toBeDefined();
      expect(errors.wsPath).toBeDefined();
      expect(errors.earlyData).toBeDefined();
      expect(errors.tlsPorts).toBeDefined();
      expect(errors.nonTlsPorts).toBeDefined();
      expect(errors.cleanIPs).toBeDefined();
      expect(errors.cleanDomains).toBeDefined();
      expect(errors.proxyIPs).toBeDefined();
      expect(errors.nat64Prefix).toBeDefined();
      expect(errors.chainProxyUri).toBeDefined();
      expect(errors.fragmentLength).toBeDefined();
      expect(errors.fragmentInterval).toBeDefined();
      expect(errors.fallbackUrl).toBeDefined();
      expect(errors.updateIntervalHours).toBeDefined();
    });

    it('accepts valid IPv4, IPv6, and domain cleanIPs + valid reverse-proxy HTTPS URL', () => {
      const settings = createDefaultSettings();
      settings.cleanIPs = ['104.16.132.229', '2606:4700::6810:84e5', 'cdn.example.com'];
      settings.proxyIPs = ['1.2.3.4:443', '[2606:4700::1]:8443', 'proxy.example.net'];
      settings.camouflage.mode = 'reverse-proxy';
      settings.camouflage.fallbackUrl = 'https://www.cloudflare.com';
      expect(validateSettings(settings)).toEqual({});
    });

    it('validates isValidDnsServer across IPv4, IPv6, DoH, DoT, TCP, UDP, and rejects invalid inputs', () => {
      expect(isValidDnsServer('178.22.122.100')).toBe(true);
      expect(isValidDnsServer('10.202.10.202')).toBe(true);
      expect(isValidDnsServer('2606:4700:4700::1111')).toBe(true);
      expect(isValidDnsServer('https://free.shecan.ir/dns-query')).toBe(true);
      expect(isValidDnsServer('tls://dns.403.online')).toBe(true);
      expect(isValidDnsServer('tcp://1.1.1.1:53')).toBe(true);
      expect(isValidDnsServer('udp://8.8.8.8:53')).toBe(true);

      expect(isValidDnsServer('')).toBe(false);
      expect(isValidDnsServer('   ')).toBe(false);
      expect(isValidDnsServer('free.shecan.ir')).toBe(false);
      expect(isValidDnsServer('http://free.shecan.ir/dns-query')).toBe(false);
      expect(isValidDnsServer('ftp://1.1.1.1')).toBe(false);
      expect(isValidDnsServer('https://not_a_valid_host/dns-query')).toBe(false);
      expect(isValidDnsServer('999.999.999.999')).toBe(false);
    });

    it('validates antiSanctionDns (only in enabled direct-dns mode) and antiSanctionDomains', () => {
      const settings = createDefaultSettings();
      settings.antiSanction = {
        enabled: true,
        mode: 'direct-dns',
        dns: 'invalid-dns-value',
        useBuiltInDomains: true,
        customDomains: ['docker.io', 'bad_domain!'],
      };

      const errors = validateSettings(settings);
      expect(errors.antiSanctionDns).toBeDefined();
      expect(errors.antiSanctionDomains).toBeDefined();

      // Valid DNS and domains clear both errors
      settings.antiSanction.dns = 'https://free.shecan.ir/dns-query';
      settings.antiSanction.customDomains = ['docker.io', 'sub.example.org'];
      expect(validateSettings(settings)).toEqual({});

      // In proxy mode, antiSanctionDns is not required to be valid
      settings.antiSanction.mode = 'proxy';
      settings.antiSanction.dns = '';
      expect(validateSettings(settings)).toEqual({});
    });

    it('merges legacy settings without antiSanction and deduplicates getEffectiveSanctionDomains', () => {
      const base = createDefaultSettings();
      const merged = mergeSettings(base, {
        antiSanction: { ...base.antiSanction, enabled: true, customDomains: ['  DOCKER.IO ', 'custom.dev'] },
      });
      expect(merged.antiSanction.enabled).toBe(true);
      expect(merged.antiSanction.mode).toBe('direct-dns');

      const effective = getEffectiveSanctionDomains(merged);
      expect(effective).toContain('docker.io');
      expect(effective).toContain('custom.dev');
      expect(effective.filter((d) => d === 'docker.io')).toHaveLength(1);

      merged.antiSanction.enabled = false;
      expect(getEffectiveSanctionDomains(merged)).toEqual([]);
    });
  });

  describe('WebCrypto PBKDF2 & HMAC session tokens', () => {
    it('hashes and verifies passwords with unique random salts', async () => {
      const res1 = await hashPassword('CorrectHorseBatteryStaple!');
      const res2 = await hashPassword('CorrectHorseBatteryStaple!');

      expect(res1.salt).not.toBe(res2.salt);
      expect(res1.hash).not.toBe(res2.hash);

      expect(await verifyPassword('CorrectHorseBatteryStaple!', res1.hash, res1.salt)).toBe(true);
      expect(await verifyPassword('WrongPassword', res1.hash, res1.salt)).toBe(false);
      expect(await verifyPassword('', res1.hash, res1.salt)).toBe(false);
    });

    it('creates, verifies, and rejects tampered or expired HMAC session tokens', async () => {
      const secret = 'super-strong-hmac-secret-key-2026';
      const token = await createSessionToken(secret, 3600, 'admin');

      const payload = await verifySessionToken(token, secret);
      expect(payload).not.toBeNull();
      expect(payload?.sub).toBe('admin');
      expect(payload!.exp).toBeGreaterThan(payload!.iat);

      // Wrong secret
      expect(await verifySessionToken(token, 'different-secret')).toBeNull();

      // Tampered payload
      const [payloadPart, sigPart] = token.split('.');
      const tamperedPayload =
        payloadPart.slice(0, -1) + (payloadPart.endsWith('A') ? 'B' : 'A');
      expect(await verifySessionToken(`${tamperedPayload}.${sigPart}`, secret)).toBeNull();

      // Tampered signature
      const tamperedSig = sigPart.slice(0, -1) + (sigPart.endsWith('A') ? 'B' : 'A');
      expect(await verifySessionToken(`${payloadPart}.${tamperedSig}`, secret)).toBeNull();

      // Malformed
      expect(await verifySessionToken('not.a.valid.token', secret)).toBeNull();
      expect(await verifySessionToken('', secret)).toBeNull();

      // Expired token
      const expiredToken = await createSessionToken(secret, -10, 'admin');
      expect(await verifySessionToken(expiredToken, secret)).toBeNull();
    });

    it('handles constant-time comparison and session cookies accurately', () => {
      expect(constantTimeEqual('abc123', 'abc123')).toBe(true);
      expect(constantTimeEqual('abc123', 'abc124')).toBe(false);
      expect(constantTimeEqual('abc', 'abcd')).toBe(false);

      const cookieStr = serializeSessionCookie('tok.sig', true, 600);
      expect(cookieStr).toContain('vasl_session=tok.sig');
      expect(cookieStr).toContain('HttpOnly');
      expect(cookieStr).toContain('SameSite=Lax');
      expect(cookieStr).toContain('Secure');
      expect(cookieStr).toContain('Max-Age=600');

      const parsed = parseCookies('foo=bar; vasl_session=tok.sig; theme=dark');
      expect(parsed.vasl_session).toBe('tok.sig');
      expect(parsed.foo).toBe('bar');

      const cleared = clearSessionCookie(false);
      expect(cleared).toContain('vasl_session=');
      expect(cleared).toContain('Max-Age=0');
      expect(cleared).not.toContain('Secure');
    });
  });
});
