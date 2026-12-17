import { SESSION_COOKIE_NAME, SESSION_TTL_SECONDS } from '../shared/constants';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_HASH_BITS = 256;
const SALT_LENGTH_BYTES = 16;

export interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(base64url: string): Uint8Array {
  const normalized = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return base64ToBytes(normalized + '='.repeat(padLen));
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function generateRandomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

export function generateSessionSecret(): string {
  return bytesToBase64Url(generateRandomBytes(32));
}

export function constantTimeEqual(a: Uint8Array | string, b: Uint8Array | string): boolean {
  const bytesA = typeof a === 'string' ? textEncoder.encode(a) : a;
  const bytesB = typeof b === 'string' ? textEncoder.encode(b) : b;

  const maxLen = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLen; i++) {
    const va = i < bytesA.length ? bytesA[i] : 0;
    const vb = i < bytesB.length ? bytesB[i] : 0;
    diff |= va ^ vb;
  }
  return diff === 0;
}

export async function hashPassword(
  password: string,
  existingSaltBase64?: string,
): Promise<{ hash: string; salt: string }> {
  const saltBytes = existingSaltBase64
    ? base64ToBytes(existingSaltBase64)
    : generateRandomBytes(SALT_LENGTH_BYTES);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    PBKDF2_HASH_BITS,
  );

  return {
    hash: bytesToBase64(new Uint8Array(derivedBits)),
    salt: existingSaltBase64 ?? bytesToBase64(saltBytes),
  };
}

export async function verifyPassword(
  password: string,
  expectedHashBase64: string,
  saltBase64: string,
): Promise<boolean> {
  if (!password || !expectedHashBase64 || !saltBase64) {
    return false;
  }
  try {
    const { hash } = await hashPassword(password, saltBase64);
    return constantTimeEqual(hash, expectedHashBase64);
  } catch {
    return false;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

async function signPayload(payloadB64: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payloadB64));
  return bytesToBase64Url(new Uint8Array(sig));
}

export async function createSessionToken(
  secret: string,
  ttlSeconds: number = SESSION_TTL_SECONDS,
  subject: string = 'admin',
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: subject,
    iat: now,
    exp: now + ttlSeconds,
  };
  const payloadB64 = bytesToBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const sigB64 = await signPayload(payloadB64, secret);
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionToken(
  token: string,
  secret: string,
): Promise<SessionPayload | null> {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = await signPayload(payloadB64, secret);
    if (!constantTimeEqual(sigB64, expectedSig)) {
      return null;
    }

    const payloadJson = textDecoder.decode(base64UrlToBytes(payloadB64));
    const payload = JSON.parse(payloadJson) as Partial<SessionPayload>;
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.iat !== 'number' ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }

    const now = Math.floor(Date.now() / 1000);
    if (payload.exp <= now) {
      return null;
    }

    return payload as SessionPayload;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    const value = pair.slice(eqIdx + 1).trim();
    if (name) {
      try {
        result[name] = decodeURIComponent(value);
      } catch {
        result[name] = value;
      }
    }
  }
  return result;
}

export function serializeSessionCookie(
  token: string,
  isSecure: boolean,
  maxAge: number = SESSION_TTL_SECONDS,
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAge))}`,
  ];
  if (isSecure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function clearSessionCookie(isSecure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=0',
  ];
  if (isSecure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}
