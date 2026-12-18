import { describe, expect, it } from 'vitest';
import { base64ToBytes, bytesToBase64 } from '../../src/auth/crypto';
import { parseChainProxyUri } from '../../src/cores/chain-parser';
import { generateNormalBase64, generateNormalUris } from '../../src/cores/uri';
import { generateWireGuardConf } from '../../src/cores/wireguard';
import { createDefaultSettings } from '../../src/shared/defaults';
import { createMockWarpAccount } from '../fixtures/mock-kv';

describe('WireGuard/AmneziaWG .conf, Base64 URIs & Chain Proxy parser', () => {
  describe('generateWireGuardConf', () => {
    it('throws if WARP primary account is not configured', () => {
      const settings = createDefaultSettings();
      expect(() => generateWireGuardConf(settings, 'wg')).toThrow(/primary account/i);
    });

    it('generates standard WireGuard .conf without AmneziaWG params', () => {
      const settings = createDefaultSettings();
      settings.warp.primaryAccount = createMockWarpAccount();
      settings.warp.endpoints = ['162.159.192.1:2408'];

      const conf = generateWireGuardConf(settings, 'wg');
      expect(conf).toContain('[Interface]');
      expect(conf).toContain(`PrivateKey = ${settings.warp.primaryAccount.privateKey}`);
      expect(conf).toContain('Address = 172.16.0.2/32, 2606:4700:110:8a36:df92:102a:9602:fa18/128');
      expect(conf).toContain('MTU = 1280');
      expect(conf).toContain('[Peer]');
      expect(conf).toContain('Endpoint = 162.159.192.1:2408');
      expect(conf).not.toContain('Jc =');
      expect(conf).not.toContain('H1 =');
    });

    it('generates AmneziaWG .conf with Jc/Jmin/Jmax/S1/S2/H1-H4 and WoW secondary block', () => {
      const settings = createDefaultSettings();
      settings.warp.primaryAccount = createMockWarpAccount();
      settings.warp.secondaryAccount = createMockWarpAccount({
        id: 'sec',
        privateKey: 'c2Vjb25kYXJ5LXByaXYta2V5LTMwLWJ5dGVzMTIzNDU=',
        ipv4: '172.16.0.5',
        reserved: [7, 8, 9],
      });
      settings.warp.wowEnabled = true;
      settings.warp.endpoints = ['162.159.192.1:2408', '188.114.96.3:2408'];

      const conf = generateWireGuardConf(settings, 'amnezia');
      expect(conf).toContain('Jc = 4');
      expect(conf).toContain('Jmin = 40');
      expect(conf).toContain('Jmax = 70');
      expect(conf).toContain('S1 = 0');
      expect(conf).toContain('S2 = 0');
      expect(conf).toContain('H1 = 1');
      expect(conf).toContain('H2 = 2');
      expect(conf).toContain('H3 = 3');
      expect(conf).toContain('H4 = 4');
      expect(conf).toContain('WARP-on-WARP (Secondary Hop)');
      expect(conf).toContain('Endpoint = 188.114.96.3:2408');
      expect(conf).toContain('Reserved = [7, 8, 9]');
    });
  });

  describe('generateNormalUris & generateNormalBase64', () => {
    it('generates valid VLESS and Trojan URIs including IPv6 clean IPs and Non-TLS ports, and round-trips Base64', () => {
      const settings = createDefaultSettings({
        UUID: '11223344-5566-4778-99aa-bbccddeeff00',
        TROJAN_PASSWORD: 'TrojanPassValue',
      });
      settings.cleanIPs = ['104.16.132.229', '2606:4700::6810:84e5'];
      settings.tlsPorts = [443];
      settings.enableNonTls = true;
      settings.nonTlsPorts = [80];

      const uris = generateNormalUris(settings, 'panel.example.com');
      // 2 protocols * 2 cleanIPs * 2 ports = 8 URIs
      expect(uris).toHaveLength(8);
      expect(uris.some((u) => u.startsWith('vless://11223344-5566-4778-99aa-bbccddeeff00@104.16.132.229:443?'))).toBe(
        true,
      );
      expect(uris.some((u) => u.includes('@[2606:4700::6810:84e5]:443?'))).toBe(true);
      expect(uris.some((u) => u.startsWith('trojan://TrojanPassValue@104.16.132.229:80?') && u.includes('security=none'))).toBe(
        true,
      );
      expect(uris.every((u) => /path=%2Fapi%2Fv1%2Fsync%2Fs[a-z0-9]{6}%3Fed%3D2048/i.test(u))).toBe(true);

      const b64 = generateNormalBase64(settings, 'panel.example.com');
      const decodedLines = new TextDecoder().decode(base64ToBytes(b64)).split('\n');
      expect(decodedLines).toHaveLength(uris.length);
      // With randomizeSni and per-endpoint random WS session suffix enabled by default,
      // normalize SNI casing and the random /s<6> segment when comparing round-tripped URIs
      const normalizeUri = (u: string) => u.toLowerCase().replace(/%2fs[a-z0-9]{6}%3f/g, '%2fsession%3f');
      expect(decodedLines.map(normalizeUri)).toEqual(uris.map(normalizeUri));
    });
  });

  describe('parseChainProxyUri', () => {
    it('parses vless:// Reality and trojan:// WS URIs', () => {
      const vless = parseChainProxyUri(
        'vless://11223344-5566-4778-99aa-bbccddeeff00@1.2.3.4:443?type=tcp&security=reality&sni=apple.com&fp=safari&pbk=KEY123&sid=01ab&flow=xtls-rprx-vision&alpn=h2,http/1.1#MyVLESS',
      );
      expect(vless).toEqual({
        protocol: 'vless',
        address: '1.2.3.4',
        port: 443,
        uuid: '11223344-5566-4778-99aa-bbccddeeff00',
        network: 'tcp',
        security: 'reality',
        sni: 'apple.com',
        host: undefined,
        path: undefined,
        fingerprint: 'safari',
        alpn: ['h2', 'http/1.1'],
        publicKey: 'KEY123',
        shortId: '01ab',
        flow: 'xtls-rprx-vision',
        remark: 'MyVLESS',
      });

      const trojan = parseChainProxyUri(
        'trojan://my%23pass@trojan.example.com:8443?type=ws&host=cdn.example.com&path=%2Ftr-ws&sni=cdn.example.com#TrNode',
      );
      expect(trojan).toMatchObject({
        protocol: 'trojan',
        address: 'trojan.example.com',
        port: 8443,
        password: 'my#pass',
        network: 'ws',
        security: 'tls',
        host: 'cdn.example.com',
        path: '/tr-ws',
        sni: 'cdn.example.com',
        remark: 'TrNode',
      });
    });

    it('parses ss:// in both SIP002 and legacy Base64 formats', () => {
      const userInfoB64 = bytesToBase64(new TextEncoder().encode('chacha20-ietf-poly1305:ss-secret'));
      const sip002 = parseChainProxyUri(`ss://${userInfoB64}@ss.example.com:8388#SIP002`);
      expect(sip002).toEqual({
        protocol: 'shadowsocks',
        address: 'ss.example.com',
        port: 8388,
        method: 'chacha20-ietf-poly1305',
        password: 'ss-secret',
        remark: 'SIP002',
      });

      const legacyPayload = bytesToBase64(
        new TextEncoder().encode('aes-256-gcm:legacy-pass@198.51.100.5:9000'),
      );
      const legacy = parseChainProxyUri(`ss://${legacyPayload}#LegacySS`);
      expect(legacy).toEqual({
        protocol: 'shadowsocks',
        address: '198.51.100.5',
        port: 9000,
        method: 'aes-256-gcm',
        password: 'legacy-pass',
        remark: 'LegacySS',
      });
    });

    it('parses socks5://, socks:// (with base64 userinfo), http://, and https://', () => {
      expect(parseChainProxyUri('socks5://alice:bob@10.0.0.1:1080#S5')).toMatchObject({
        protocol: 'socks',
        address: '10.0.0.1',
        port: 1080,
        username: 'alice',
        password: 'bob',
        remark: 'S5',
      });

      const b64User = bytesToBase64(new TextEncoder().encode('u1:p1'));
      expect(parseChainProxyUri(`socks://${b64User}@socks.local`)).toMatchObject({
        protocol: 'socks',
        address: 'socks.local',
        port: 1080,
        username: 'u1',
        password: 'p1',
      });

      expect(parseChainProxyUri('http://proxy.local:3128')).toMatchObject({
        protocol: 'http',
        address: 'proxy.local',
        port: 3128,
        security: 'none',
      });

      expect(parseChainProxyUri('https://user:pw@secure.proxy.local')).toMatchObject({
        protocol: 'http',
        address: 'secure.proxy.local',
        port: 443,
        username: 'user',
        password: 'pw',
        security: 'tls',
      });
    });

    it('returns null for empty or unsupported URIs', () => {
      expect(parseChainProxyUri('')).toBeNull();
      expect(parseChainProxyUri('vmess://invalid')).toBeNull();
      expect(parseChainProxyUri('ss://not-valid-base64!!!')).toBeNull();
    });
  });
});
