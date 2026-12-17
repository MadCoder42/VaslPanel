import { describe, expect, it, vi } from 'vitest';
import { base64ToBytes, bytesToBase64, bytesToHex } from '../../src/auth/crypto';
import { registerWarpAccount } from '../../src/warp/client';
import {
  clampScalar,
  generateWireGuardKeyPair,
  parseClientIdToReserved,
  x25519ScalarMult,
} from '../../src/warp/keygen';

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

describe('WARP X25519 keygen & registration client', () => {
  it('matches RFC 7748 Section 5.2 & 6.1 X25519 test vectors', () => {
    // RFC 7748 Section 5.2 Test Vector 1
    const scalar1 = hexToBytes(
      'a546e36bf0527c9d3b16154b82465edd62144c0ac1fc5a18506a2244ba449ac4',
    );
    const u1 = hexToBytes(
      'e6db6867583030db3594c1a424b15f7c726624ec26b3353b10a903a6d0ab1c4c',
    );
    const expected1 =
      'c3da55379de9c6908e94ea4df28d084f32eccf03491c71f754b4075577a28552';
    expect(bytesToHex(x25519ScalarMult(scalar1, u1))).toBe(expected1);

    // RFC 7748 Section 6.1 Alice's private -> Alice's public (basepoint u=9)
    const alicePriv = hexToBytes(
      '77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a',
    );
    const alicePubExpected =
      '8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a';
    const alicePub = x25519ScalarMult(alicePriv);
    expect(bytesToHex(alicePub)).toBe(alicePubExpected);

    // Bob's private -> Bob's public & shared secret commutativity
    const bobPriv = hexToBytes(
      '5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb',
    );
    const bobPubExpected =
      'de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f';
    const bobPub = x25519ScalarMult(bobPriv);
    expect(bytesToHex(bobPub)).toBe(bobPubExpected);

    const sharedExpected =
      '4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742';
    expect(bytesToHex(x25519ScalarMult(alicePriv, bobPub))).toBe(sharedExpected);
    expect(bytesToHex(x25519ScalarMult(bobPriv, alicePub))).toBe(sharedExpected);
  });

  it('clamps scalar bits per RFC 7748 and generates valid 32-byte Base64 WireGuard keypairs', () => {
    const raw = new Uint8Array(32).fill(0xff);
    const clamped = clampScalar(raw);
    expect(clamped[0] & 0x07).toBe(0);
    expect(clamped[31] & 0x80).toBe(0);
    expect(clamped[31] & 0x40).toBe(0x40);

    const kp = generateWireGuardKeyPair();
    const privBytes = base64ToBytes(kp.privateKey);
    const pubBytes = base64ToBytes(kp.publicKey);
    expect(privBytes.length).toBe(32);
    expect(pubBytes.length).toBe(32);
    expect(kp.privateKey).not.toBe(kp.publicKey);

    // Re-deriving public key from private key matches
    expect(bytesToBase64(x25519ScalarMult(privBytes))).toBe(kp.publicKey);
  });

  it('parses WARP client_id Base64 into 3-byte reserved tuple', () => {
    const b64 = bytesToBase64(new Uint8Array([42, 128, 255, 99]));
    expect(parseClientIdToReserved(b64)).toEqual([42, 128, 255]);
    expect(parseClientIdToReserved('')).toEqual([0, 0, 0]);
    expect(parseClientIdToReserved('!!!invalid!!!')).toEqual([0, 0, 0]);
  });

  it('registers a WARP account using a mocked fetch', async () => {
    const mockClientId = bytesToBase64(new Uint8Array([10, 20, 30]));
    const mockFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const parsedBody = JSON.parse(String(init?.body)) as { key: string };
      expect(base64ToBytes(parsedBody.key).length).toBe(32);

      return new Response(
        JSON.stringify({
          id: 'reg-device-001',
          config: {
            client_id: mockClientId,
            peers: [{ public_key: 'bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wPfgyo=' }],
            interface: {
              addresses: {
                v4: '172.16.0.99',
                v6: '2606:4700:110:8a36::99',
              },
            },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const account = await registerWarpAccount(mockFetch as unknown as typeof fetch);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(account.id).toBe('reg-device-001');
    expect(account.ipv4).toBe('172.16.0.99');
    expect(account.ipv6).toBe('2606:4700:110:8a36::99');
    expect(account.reserved).toEqual([10, 20, 30]);
    expect(account.clientId).toBe(mockClientId);
    expect(account.mtu).toBe(1280);
    expect(base64ToBytes(account.privateKey).length).toBe(32);
    expect(base64ToBytes(account.publicKey).length).toBe(32);

    // Error status handling
    const failFetch = vi.fn(async () => new Response('Rate limited', { status: 429 }));
    await expect(
      registerWarpAccount(failFetch as unknown as typeof fetch),
    ).rejects.toThrow(/HTTP 429/);
  });
});
