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
  CIPHER_SUITES_PRESETS,
  DIAL_MODE_PRESETS,
  FINAL_MASK_PRESETS,
} from '../../src/shared/constants';
import {
  createDefaultSettings,
  getEffectiveSanctionDomains,
  mergeSettings,
} from '../../src/shared/defaults';
import type { PanelSettings } from '../../src/shared/types';
import { escapeTelegramHtml, redactTelegramToken } from '../../src/api/telegram';
import {
  isValidDnsServer,
  isValidTelegramBotToken,
  isValidTelegramChatId,
  isValidTelegramWebhookSecret,
  maskTelegramBotToken,
  parseTelegramChatIds,
  validateSettings,
} from '../../src/shared/validators';

describe('Validators & WebCrypto Auth', () => {
  describe('validateSettings', () => {
    it('accepts valid default settings with zero errors (with dialMode enabled by default for SNI-Spoof)', () => {
      const settings = createDefaultSettings();
      expect(settings.dialMode).toEqual({
        enabled: true,
        mode: 'Decoy222.auto.chatgpt.com',
      });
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

    it('rejects invalid Anti-DPI fields (cipherSuites without unsafe, malformed cipherSuites, invalid finalMask JSON, empty/multiline dialMode)', () => {
      const settings = createDefaultSettings();
      settings.antiDpiTls = {
        fingerprint: 'chrome',
        cipherSuitesEnabled: true,
        cipherSuites: 'not valid cipher suite!',
      };
      settings.finalMask = {
        enabled: true,
        rawJson: '{invalid json',
      };
      settings.dialMode = {
        enabled: true,
        mode: 'oob.0\nttl.10',
      };

      const errors = validateSettings(settings);
      expect(errors.antiDpiFingerprint).toBeDefined();
      expect(errors.antiDpiCipherSuites).toBeDefined();
      expect(errors.finalMaskJson).toBeDefined();
      expect(errors.dialMode).toBeDefined();

      // Reject JSON array, primitive, and null for finalMask.rawJson
      for (const badJson of ['[]', '123', '"hello"', 'null', 'true']) {
        settings.finalMask.rawJson = badJson;
        expect(validateSettings(settings).finalMaskJson).toBeDefined();
      }

      // Reject empty/whitespace dialMode.mode
      settings.dialMode.mode = '   ';
      expect(validateSettings(settings).dialMode).toBeDefined();

      // Reject empty/malformed cipherSuites even when fingerprint === 'unsafe'
      settings.antiDpiTls.fingerprint = 'unsafe';
      for (const badCipher of ['', '   ', 'TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256:bad-value!']) {
        settings.antiDpiTls.cipherSuites = badCipher;
        const cipherErrors = validateSettings(settings);
        expect(cipherErrors.antiDpiFingerprint).toBeUndefined();
        expect(cipherErrors.antiDpiCipherSuites).toBeDefined();
      }
    });

    it('accepts all valid Anti-DPI presets', () => {
      for (const cs of CIPHER_SUITES_PRESETS) {
        const settings = createDefaultSettings();
        settings.antiDpiTls = {
          fingerprint: 'unsafe',
          cipherSuitesEnabled: true,
          cipherSuites: cs.value,
        };
        expect(validateSettings(settings)).toEqual({});
      }

      for (const fm of FINAL_MASK_PRESETS) {
        const settings = createDefaultSettings();
        settings.finalMask = {
          enabled: true,
          rawJson: fm.value,
        };
        expect(validateSettings(settings)).toEqual({});
      }

      for (const dm of DIAL_MODE_PRESETS) {
        const settings = createDefaultSettings();
        settings.dialMode = {
          enabled: true,
          mode: dm.value,
        };
        expect(validateSettings(settings)).toEqual({});
      }
    });

    it('safely merges legacy settings missing antiDpiTls, finalMask, and dialMode', () => {
      const base = createDefaultSettings();
      const legacyPatch = {
        profileTitle: 'Legacy Panel',
      } as Partial<PanelSettings>;

      const merged = mergeSettings(base, legacyPatch);
      expect(merged.profileTitle).toBe('Legacy Panel');
      expect(merged.antiDpiTls).toEqual(base.antiDpiTls);
      expect(merged.finalMask).toEqual(base.finalMask);
      expect(merged.dialMode).toEqual(base.dialMode);

      const partialMerged = mergeSettings(base, {
        antiDpiTls: { fingerprint: 'unsafe' } as PanelSettings['antiDpiTls'],
        finalMask: { enabled: true } as PanelSettings['finalMask'],
        dialMode: { enabled: true } as PanelSettings['dialMode'],
      });
      expect(partialMerged.antiDpiTls.fingerprint).toBe('unsafe');
      expect(partialMerged.antiDpiTls.cipherSuites).toBe(base.antiDpiTls.cipherSuites);
      expect(partialMerged.finalMask.enabled).toBe(true);
      expect(partialMerged.finalMask.rawJson).toBe(base.finalMask.rawJson);
      expect(partialMerged.dialMode.enabled).toBe(true);
      expect(partialMerged.dialMode.mode).toBe(base.dialMode.mode);
    });

    it('initializes valid default psiphon settings and safely merges legacy settings missing psiphon', () => {
      const base = createDefaultSettings();
      expect(base.psiphon).toEqual({
        chainDirection: 'worker-to-psiphon',
        region: '',
        mode: 'auto',
        cdnSets: [],
        cdnIps: '',
        cdnSni: '',
        tactics: 'auto',
        useBundledList: true,
      });
      expect(validateSettings(base)).toEqual({});

      const mergedLegacy = mergeSettings(base, {
        profileTitle: 'Legacy Without Psiphon',
      } as Partial<PanelSettings>);
      expect(mergedLegacy.psiphon).toEqual(base.psiphon);

      const mergedPartial = mergeSettings(base, {
        psiphon: {
          chainDirection: 'psiphon-to-worker',
          region: 'DE',
        } as PanelSettings['psiphon'],
      });
      expect(mergedPartial.psiphon.chainDirection).toBe('psiphon-to-worker');
      expect(mergedPartial.psiphon.region).toBe('DE');
      expect(mergedPartial.psiphon.mode).toBe('auto');
      expect(mergedPartial.psiphon.tactics).toBe('auto');
      expect(mergedPartial.psiphon.useBundledList).toBe(true);
    });

    it('validates valid Psiphon configurations across directions, modes, tactics, regions, cdnSets, cdnIps, and cdnSni', () => {
      const settings = createDefaultSettings();
      settings.psiphon = {
        chainDirection: 'psiphon-to-worker',
        region: 'de',
        mode: 'cdn',
        cdnSets: [
          'cloudflare',
          'fastly',
          'cloudfront',
          'psiphon-akamai',
          'psiphon-bunny',
          'vercel',
          'github',
          'curated-fronting',
          'legacy-android-overrides',
        ],
        cdnIps: '104.16.132.229, 2606:4700::6810:84e5',
        cdnSni: 'cdn.example.com',
        tactics: 'on',
        useBundledList: false,
      };
      expect(validateSettings(settings)).toEqual({});

      // Direct mode with tactics 'off' and empty region
      settings.psiphon = {
        chainDirection: 'worker-to-psiphon',
        region: '',
        mode: 'direct',
        cdnSets: [],
        cdnIps: '',
        cdnSni: '',
        tactics: 'off',
        useBundledList: true,
      };
      expect(validateSettings(settings)).toEqual({});
    });

    it('rejects invalid Psiphon fields and CLI flag-injection attempts starting with "-"', () => {
      const settings = createDefaultSettings();
      settings.psiphon = {
        chainDirection: 'invalid-direction' as PanelSettings['psiphon']['chainDirection'],
        region: 'DEU',
        mode: 'turbo' as PanelSettings['psiphon']['mode'],
        cdnSets: ['cloudflare', 'unknown-cdn-set' as PanelSettings['psiphon']['cdnSets'][number]],
        cdnIps: '999.999.999.999',
        cdnSni: 'not_a_valid_domain',
        tactics: 'sometimes' as PanelSettings['psiphon']['tactics'],
        useBundledList: true,
      };

      const errors = validateSettings(settings);
      expect(errors.psiphonChainDirection).toBeDefined();
      expect(errors.psiphonRegion).toBeDefined();
      expect(errors.psiphonMode).toBeDefined();
      expect(errors.psiphonCdnSets).toBeDefined();
      expect(errors.psiphonCdnIps).toBeDefined();
      expect(errors.psiphonCdnSni).toBeDefined();
      expect(errors.psiphonTactics).toBeDefined();

      // Flag injection & whitespace/quote injection checks
      const injectionCases: Array<{
        field: 'region' | 'cdnIps' | 'cdnSni';
        errorKey: 'psiphonRegion' | 'psiphonCdnIps' | 'psiphonCdnSni';
        values: string[];
      }> = [
        {
          field: 'region',
          errorKey: 'psiphonRegion',
          values: ['-x', '1A', 'A', '--upstream'],
        },
        {
          field: 'cdnIps',
          errorKey: 'psiphonCdnIps',
          values: [
            '--upstream',
            '-104.16.132.229',
            '104.16.132.229 --upstream socks5://1.2.3.4:1080',
            '104.16.132.229,"bad"',
          ],
        },
        {
          field: 'cdnSni',
          errorKey: 'psiphonCdnSni',
          values: [
            '-example.com',
            '--psiphon-region',
            'example.com --upstream',
            'example.com"quote',
          ],
        },
      ];

      for (const tc of injectionCases) {
        for (const badVal of tc.values) {
          const s = createDefaultSettings();
          s.psiphon.mode = 'cdn';
          s.psiphon[tc.field] = badVal;
          const res = validateSettings(s);
          expect(res[tc.errorKey]).toBeDefined();
        }
      }
    });

    it('validates Telegram tokens, Chat IDs, webhook secrets, masking, HTML escaping, and token redaction', () => {
      expect(isValidTelegramBotToken('123456789:AAH_abcdefghijklmnopqrstuvwxyz12345')).toBe(true);
      expect(isValidTelegramBotToken('not-a-token')).toBe(false);
      expect(isValidTelegramBotToken('123:short')).toBe(false);

      expect(isValidTelegramChatId('987654321')).toBe(true);
      expect(isValidTelegramChatId('-1001234567890')).toBe(true);
      expect(isValidTelegramChatId('@username')).toBe(false);
      expect(isValidTelegramChatId('123abc')).toBe(false);

      expect(isValidTelegramWebhookSecret('AbCdEf1234567890_-xyz')).toBe(true);
      expect(isValidTelegramWebhookSecret('short')).toBe(false);
      expect(isValidTelegramWebhookSecret('has space in secret 123456')).toBe(false);

      expect(parseTelegramChatIds('123, -100456\n123  789')).toEqual(['123', '-100456', '789']);
      expect(maskTelegramBotToken('123456789:AAH_abcdefghijklmnopqrstuvwxyz12345')).toBe(
        '123456789:••••2345',
      );
      expect(maskTelegramBotToken('')).toBe('');

      expect(escapeTelegramHtml('<script>&"test"</script>')).toBe(
        '&lt;script&gt;&amp;&quot;test&quot;&lt;/script&gt;',
      );
      expect(
        redactTelegramToken(
          'Failed calling https://api.telegram.org/bot123456789:AAH_SecretTokenValue1234567890/setWebhook',
          '123456789:AAH_SecretTokenValue1234567890',
        ),
      ).not.toContain('AAH_SecretTokenValue1234567890');
    });

    it('validates 16-character alphanumeric subToken and preserves default when merging legacy settings', () => {
      const base = createDefaultSettings();
      expect(base.subToken).toMatch(/^[A-Za-z0-9]{16}$/);
      expect(validateSettings(base)).toEqual({});

      const random = createDefaultSettings(undefined, { randomCredentials: true });
      expect(random.subToken).toMatch(/^[A-Za-z0-9]{16}$/);

      const legacyMerged = mergeSettings(base, { profileTitle: 'Legacy' } as Partial<PanelSettings>);
      expect(legacyMerged.subToken).toBe(base.subToken);

      const badShort = { ...base, subToken: 'short123' };
      expect(validateSettings(badShort).subToken).toBeDefined();

      const badChars = { ...base, subToken: 'FUoJcYUgIzC2UzF!' };
      expect(validateSettings(badChars).subToken).toBeDefined();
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
