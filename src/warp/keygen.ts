import { base64ToBytes, bytesToBase64, generateRandomBytes } from '../auth/crypto';

const P = (1n << 255n) - 19n;
const A24 = 121665n;
const BASE_POINT_U = 9n;

function mod(n: bigint): bigint {
  const r = n % P;
  return r >= 0n ? r : r + P;
}

function modPow(base: bigint, exp: bigint): bigint {
  let result = 1n;
  let b = mod(base);
  let e = exp;
  while (e > 0n) {
    if ((e & 1n) === 1n) {
      result = (result * b) % P;
    }
    b = (b * b) % P;
    e >>= 1n;
  }
  return result;
}

function decodeLittleEndian(bytes: Uint8Array): bigint {
  let out = 0n;
  for (let i = 31; i >= 0; i--) {
    out = (out << 8n) | BigInt(bytes[i]);
  }
  return out;
}

function encodeLittleEndian(n: bigint): Uint8Array {
  let v = mod(n);
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

export function clampScalar(privateKey: Uint8Array): Uint8Array {
  const k = new Uint8Array(privateKey);
  k[0] &= 248;
  k[31] &= 127;
  k[31] |= 64;
  return k;
}

export function x25519ScalarMult(scalarBytes: Uint8Array, uBytes?: Uint8Array): Uint8Array {
  const clamped = clampScalar(scalarBytes);
  const k = decodeLittleEndian(clamped);

  let u: bigint;
  if (uBytes) {
    const uCopy = new Uint8Array(uBytes);
    uCopy[31] &= 127;
    u = mod(decodeLittleEndian(uCopy));
  } else {
    u = BASE_POINT_U;
  }

  const x1 = u;
  let x2 = 1n;
  let z2 = 0n;
  let x3 = u;
  let z3 = 1n;
  let swap = 0n;

  for (let t = 254; t >= 0; t--) {
    const kt = (k >> BigInt(t)) & 1n;
    swap ^= kt;
    if (swap === 1n) {
      [x2, x3] = [x3, x2];
      [z2, z3] = [z3, z2];
    }
    swap = kt;

    const A = mod(x2 + z2);
    const AA = mod(A * A);
    const B = mod(x2 - z2);
    const BB = mod(B * B);
    const E = mod(AA - BB);
    const C = mod(x3 + z3);
    const D = mod(x3 - z3);
    const DA = mod(D * A);
    const CB = mod(C * B);

    const sum = mod(DA + CB);
    const diff = mod(DA - CB);
    x3 = mod(sum * sum);
    z3 = mod(x1 * mod(diff * diff));
    x2 = mod(AA * BB);
    z2 = mod(E * mod(AA + mod(A24 * E)));
  }

  if (swap === 1n) {
    [x2, x3] = [x3, x2];
    [z2, z3] = [z3, z2];
  }

  const z2Inv = modPow(z2, P - 2n);
  const result = mod(x2 * z2Inv);
  return encodeLittleEndian(result);
}

export interface WireGuardKeyPair {
  privateKey: string;
  publicKey: string;
}

export function generateWireGuardKeyPair(): WireGuardKeyPair {
  const rawPrivate = clampScalar(generateRandomBytes(32));
  const rawPublic = x25519ScalarMult(rawPrivate);
  return {
    privateKey: bytesToBase64(rawPrivate),
    publicKey: bytesToBase64(rawPublic),
  };
}

export function parseClientIdToReserved(clientIdBase64: string): [number, number, number] {
  if (!clientIdBase64 || !clientIdBase64.trim()) {
    return [0, 0, 0];
  }
  try {
    const bytes = base64ToBytes(clientIdBase64.trim());
    return [bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0];
  } catch {
    return [0, 0, 0];
  }
}
