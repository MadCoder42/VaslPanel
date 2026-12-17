import {
  KV_KEYS,
  RATE_LIMIT_MAX_ATTEMPTS,
  RATE_LIMIT_WINDOW_SECONDS,
  SESSION_COOKIE_NAME,
} from '../shared/constants';
import type { AuthState, Env } from '../shared/types';
import { getAuthState, isKvBound } from '../kv/store';
import { parseCookies, verifySessionToken } from './crypto';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export interface RateLimitStatus {
  allowed: boolean;
  count: number;
  remaining: number;
  retryAfter: number;
}

const memoryRateLimit = new Map<string, RateLimitEntry>();

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp && cfIp.trim()) return cfIp.trim();

  const xff = request.headers.get('x-forwarded-for');
  if (xff && xff.trim()) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }

  return 'unknown';
}

export function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) {
    return proto.toLowerCase().startsWith('https');
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return true;
  }
}

function pruneMemoryRateLimits(nowSec: number): void {
  if (memoryRateLimit.size < 256) return;
  for (const [key, entry] of memoryRateLimit.entries()) {
    if (entry.resetAt <= nowSec) {
      memoryRateLimit.delete(key);
    }
  }
}

async function readRateLimitEntry(env: Env, ip: string): Promise<RateLimitEntry | null> {
  const nowSec = Math.floor(Date.now() / 1000);
  const key = `${KV_KEYS.RATE_LIMIT_PREFIX}${ip}`;

  if (isKvBound(env) && env.PANEL_KV) {
    try {
      const raw = await env.PANEL_KV.get(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<RateLimitEntry>;
        if (
          typeof parsed.count === 'number' &&
          typeof parsed.resetAt === 'number' &&
          parsed.resetAt > nowSec
        ) {
          return { count: parsed.count, resetAt: parsed.resetAt };
        }
      }
      return null;
    } catch {
      // Fallback to in-memory limiter if KV errors
    }
  }

  const mem = memoryRateLimit.get(key);
  if (!mem || mem.resetAt <= nowSec) {
    memoryRateLimit.delete(key);
    return null;
  }
  return mem;
}

async function writeRateLimitEntry(env: Env, ip: string, entry: RateLimitEntry): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = Math.max(60, entry.resetAt - nowSec);
  const key = `${KV_KEYS.RATE_LIMIT_PREFIX}${ip}`;

  pruneMemoryRateLimits(nowSec);
  memoryRateLimit.set(key, entry);

  if (isKvBound(env) && env.PANEL_KV) {
    try {
      await env.PANEL_KV.put(key, JSON.stringify(entry), { expirationTtl: ttl });
    } catch {
      // Already stored in memory fallback
    }
  }
}

export async function checkRateLimit(env: Env, ip: string): Promise<RateLimitStatus> {
  const nowSec = Math.floor(Date.now() / 1000);
  const entry = await readRateLimitEntry(env, ip);

  if (!entry) {
    return {
      allowed: true,
      count: 0,
      remaining: RATE_LIMIT_MAX_ATTEMPTS,
      retryAfter: 0,
    };
  }

  const remaining = Math.max(0, RATE_LIMIT_MAX_ATTEMPTS - entry.count);
  const allowed = entry.count < RATE_LIMIT_MAX_ATTEMPTS;
  const retryAfter = allowed ? 0 : Math.max(1, entry.resetAt - nowSec);

  return {
    allowed,
    count: entry.count,
    remaining,
    retryAfter,
  };
}

export async function recordFailedAttempt(env: Env, ip: string): Promise<RateLimitStatus> {
  const nowSec = Math.floor(Date.now() / 1000);
  const existing = await readRateLimitEntry(env, ip);

  const nextEntry: RateLimitEntry = existing
    ? { count: existing.count + 1, resetAt: existing.resetAt }
    : { count: 1, resetAt: nowSec + RATE_LIMIT_WINDOW_SECONDS };

  await writeRateLimitEntry(env, ip, nextEntry);

  const remaining = Math.max(0, RATE_LIMIT_MAX_ATTEMPTS - nextEntry.count);
  const allowed = nextEntry.count < RATE_LIMIT_MAX_ATTEMPTS;
  const retryAfter = allowed ? 0 : Math.max(1, nextEntry.resetAt - nowSec);

  return {
    allowed,
    count: nextEntry.count,
    remaining,
    retryAfter,
  };
}

export async function resetRateLimit(env: Env, ip: string): Promise<void> {
  const key = `${KV_KEYS.RATE_LIMIT_PREFIX}${ip}`;
  memoryRateLimit.delete(key);
  if (isKvBound(env) && env.PANEL_KV) {
    try {
      await env.PANEL_KV.delete(key);
    } catch {
      // Ignore deletion errors
    }
  }
}

export function resolveSessionSecret(env: Env, authState: AuthState | null): string {
  if (authState?.sessionSecret) {
    return authState.sessionSecret;
  }
  if (env.SESSION_SECRET && env.SESSION_SECRET.trim()) {
    return env.SESSION_SECRET.trim();
  }
  const seed = `${env.ADMIN_PASSWORD || ''}:${env.UUID || ''}:${env.TROJAN_PASSWORD || ''}:vasl-panel-v1`;
  return seed;
}

export async function isAuthenticatedRequest(
  request: Request,
  env: Env,
  cachedAuthState?: AuthState | null,
): Promise<boolean> {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return false;

  const authState =
    cachedAuthState !== undefined ? cachedAuthState : await getAuthState(env);
  const secret = resolveSessionSecret(env, authState);
  const payload = await verifySessionToken(token, secret);
  return payload !== null;
}
