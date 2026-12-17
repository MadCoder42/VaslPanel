import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RATE_LIMIT_MAX_ATTEMPTS, SESSION_COOKIE_NAME } from '../../src/shared/constants';
import type { ApiResponse, Env, PanelSettings, PanelStatusResponse } from '../../src/shared/types';
import worker from '../../src/worker';
import { connect, createMockSocket } from '../fixtures/cloudflare-sockets-mock';
import { MockKVNamespace } from '../fixtures/mock-kv';

const mockCtx = {
  waitUntil: vi.fn(),
  passThroughOnException: vi.fn(),
  props: {},
} as unknown as ExecutionContext;

function extractCookieValue(res: Response, name: string): string {
  const raw = res.headers.get('set-cookie') || '';
  const match = raw.match(new RegExp(`${name}=([^;]+)`));
  return match ? `${name}=${match[1]}` : '';
}

async function reqJson<T>(
  env: Env,
  path: string,
  options?: {
    method?: string;
    body?: unknown;
    cookie?: string;
    ip?: string;
  },
): Promise<{ res: Response; json: ApiResponse<T> }> {
  const headers = new Headers();
  if (options?.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (options?.cookie) {
    headers.set('cookie', options.cookie);
  }
  if (options?.ip) {
    headers.set('cf-connecting-ip', options.ip);
  }

  const request = new Request(`https://panel.vasl.test${path}`, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const res = await worker.fetch(request, env, mockCtx);
  const json = (await res.json()) as ApiResponse<T>;
  return { res, json };
}

describe('Worker API & Auth Integration Tests', () => {
  let kv: MockKVNamespace;
  let env: Env;

  beforeEach(() => {
    kv = new MockKVNamespace();
    env = { PANEL_KV: kv };
  });

  it('executes full auth setup, settings CRUD, export/import/reset, password change, and logout lifecycle', async () => {
    // 1. Initial status before setup
    const statusBefore = await reqJson<PanelStatusResponse>(env, '/api/status');
    expect(statusBefore.res.status).toBe(200);
    expect(statusBefore.json.success).toBe(true);
    expect(statusBefore.json.data).toMatchObject({
      isInitialized: false,
      authenticated: false,
      kvBound: true,
      hostname: 'panel.vasl.test',
    });

    // 2. Unauthenticated access to protected API returns 401
    const unauthSettings = await reqJson(env, '/api/settings');
    expect(unauthSettings.res.status).toBe(401);

    // 3. Setup rejects short password
    const badSetup = await reqJson(env, '/api/auth/setup', {
      method: 'POST',
      body: { password: '123' },
    });
    expect(badSetup.res.status).toBe(400);
    expect(badSetup.json.details?.password).toBeDefined();

    // 4. Setup succeeds and issues HttpOnly Secure session cookie
    const setupRes = await reqJson(env, '/api/auth/setup', {
      method: 'POST',
      body: { password: 'InitialAdminPassword1!' },
    });
    expect(setupRes.res.status).toBe(200);
    const setCookieHeader = setupRes.res.headers.get('set-cookie') || '';
    expect(setCookieHeader).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookieHeader).toContain('HttpOnly');
    expect(setCookieHeader).toContain('Secure');

    const cookie = extractCookieValue(setupRes.res, SESSION_COOKIE_NAME);
    expect(cookie).toBeTruthy();

    // 5. Repeat setup returns 409 Conflict
    const repeatSetup = await reqJson(env, '/api/auth/setup', {
      method: 'POST',
      body: { password: 'AnotherPassword1!' },
    });
    expect(repeatSetup.res.status).toBe(409);

    // 6. Status now reports initialized & authenticated
    const statusAfter = await reqJson<PanelStatusResponse>(env, '/api/status', { cookie });
    expect(statusAfter.json.data?.isInitialized).toBe(true);
    expect(statusAfter.json.data?.authenticated).toBe(true);

    // 7. GET /api/settings returns defaults
    const getRes = await reqJson<PanelSettings>(env, '/api/settings', { cookie });
    expect(getRes.res.status).toBe(200);
    expect(getRes.json.data?.panelPath).toBe('panel');

    // 8. PUT /api/settings rejects invalid payload with 400 + details
    const invalidPut = await reqJson(env, '/api/settings', {
      method: 'PUT',
      cookie,
      body: { uuid: 'bad-uuid', panelPath: 'dup', subPath: 'dup' },
    });
    expect(invalidPut.res.status).toBe(400);
    expect(invalidPut.json.details?.uuid).toBeDefined();
    expect(invalidPut.json.details?.subPath).toBeDefined();

    // 9. PUT /api/settings persists valid changes in KV
    const validPut = await reqJson<PanelSettings>(env, '/api/settings', {
      method: 'PUT',
      cookie,
      body: {
        profileTitle: 'Custom Edge Profile',
        cleanIPs: ['104.16.132.229'],
        subPath: 'secret-sub-99',
      },
    });
    expect(validPut.res.status).toBe(200);
    expect(validPut.json.data?.profileTitle).toBe('Custom Edge Profile');
    expect(validPut.json.data?.cleanIPs).toEqual(['104.16.132.229']);
    expect(validPut.json.data?.subPath).toBe('secret-sub-99');

    // 10. Export settings includes Content-Disposition attachment header
    const exportRes = await reqJson<PanelSettings>(env, '/api/settings/export', { cookie });
    expect(exportRes.res.status).toBe(200);
    expect(exportRes.res.headers.get('content-disposition')).toContain(
      'vasl-panel-settings.json',
    );
    expect(exportRes.json.data?.profileTitle).toBe('Custom Edge Profile');

    // 11. Reset settings restores defaults
    const resetRes = await reqJson<PanelSettings>(env, '/api/settings/reset', {
      method: 'POST',
      cookie,
    });
    expect(resetRes.res.status).toBe(200);
    expect(resetRes.json.data?.profileTitle).toBe('Vasl Panel');
    expect(resetRes.json.data?.cleanIPs).toEqual([]);

    // 12. Import settings restores the exported backup
    const importRes = await reqJson<PanelSettings>(env, '/api/settings/import', {
      method: 'POST',
      cookie,
      body: exportRes.json,
    });
    expect(importRes.res.status).toBe(200);
    expect(importRes.json.data?.profileTitle).toBe('Custom Edge Profile');
    expect(importRes.json.data?.cleanIPs).toEqual(['104.16.132.229']);

    // 13. Change admin password rotates session cookie and invalidates old password
    const pwRes = await reqJson(env, '/api/auth/password', {
      method: 'POST',
      cookie,
      body: {
        currentPassword: 'InitialAdminPassword1!',
        newPassword: 'RotatedAdminPassword2@',
      },
    });
    expect(pwRes.res.status).toBe(200);
    const rotatedCookie = extractCookieValue(pwRes.res, SESSION_COOKIE_NAME);
    expect(rotatedCookie).not.toBe(cookie);

    // Old session cookie is now invalid because sessionSecret rotated
    const oldCookieCheck = await reqJson(env, '/api/settings', { cookie });
    expect(oldCookieCheck.res.status).toBe(401);

    // New session cookie works
    const newCookieCheck = await reqJson(env, '/api/settings', { cookie: rotatedCookie });
    expect(newCookieCheck.res.status).toBe(200);

    // 14. ProxyIP check endpoint works with mocked cloudflare:sockets
    vi.mocked(connect).mockImplementation((addr) => {
      if (addr.hostname === 'fail.invalid') {
        return createMockSocket({ failOpened: new Error('Unreachable') }).socket;
      }
      return createMockSocket().socket;
    });
    const checkRes = await reqJson<Array<{ target: string; ok: boolean }>>(
      env,
      '/api/tools/check-proxyip',
      {
        method: 'POST',
        cookie: rotatedCookie,
        body: { targets: ['1.2.3.4:443', 'fail.invalid:443'] },
      },
    );
    expect(checkRes.res.status).toBe(200);
    expect(checkRes.json.data?.[0].ok).toBe(true);
    expect(checkRes.json.data?.[1].ok).toBe(false);

    // 15. Logout clears cookie
    const logoutRes = await reqJson(env, '/api/auth/logout', {
      method: 'POST',
      cookie: rotatedCookie,
    });
    expect(logoutRes.res.status).toBe(200);
    expect(logoutRes.res.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('enforces brute-force rate limiting (429) after exceeding RATE_LIMIT_MAX_ATTEMPTS', async () => {
    await reqJson(env, '/api/auth/setup', {
      method: 'POST',
      body: { password: 'CorrectPassword123!' },
    });

    const attackerIp = '203.0.113.77';

    for (let i = 1; i < RATE_LIMIT_MAX_ATTEMPTS; i++) {
      const attempt = await reqJson(env, '/api/auth/login', {
        method: 'POST',
        ip: attackerIp,
        body: { password: `wrong-attempt-${i}` },
      });
      expect(attempt.res.status).toBe(401);
    }

    // The RATE_LIMIT_MAX_ATTEMPTS-th failure triggers 429 with retry-after
    const lockedAttempt = await reqJson(env, '/api/auth/login', {
      method: 'POST',
      ip: attackerIp,
      body: { password: 'wrong-final-attempt' },
    });
    expect(lockedAttempt.res.status).toBe(429);
    expect(Number(lockedAttempt.res.headers.get('retry-after'))).toBeGreaterThan(0);

    // Even correct password is blocked while rate-limited
    const blockedGood = await reqJson(env, '/api/auth/login', {
      method: 'POST',
      ip: attackerIp,
      body: { password: 'CorrectPassword123!' },
    });
    expect(blockedGood.res.status).toBe(429);

    // A different IP can still log in successfully
    const otherIpLogin = await reqJson(env, '/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.12',
      body: { password: 'CorrectPassword123!' },
    });
    expect(otherIpLogin.res.status).toBe(200);
  });

  it('works cleanly in Stateless Mode (no PANEL_KV, using ADMIN_PASSWORD & UUID env vars)', async () => {
    const statelessEnv: Env = {
      ADMIN_PASSWORD: 'EnvStatelessPassword!',
      UUID: '11223344-5566-4778-99aa-bbccddeeff00',
      SUB_PATH: 'stateless-sub',
    };

    const status = await reqJson<PanelStatusResponse>(statelessEnv, '/api/status');
    expect(status.json.data?.kvBound).toBe(false);
    expect(status.json.data?.isInitialized).toBe(true);
    expect(status.json.data?.authenticated).toBe(false);

    const login = await reqJson(statelessEnv, '/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.55',
      body: { password: 'EnvStatelessPassword!' },
    });
    expect(login.res.status).toBe(200);
    const cookie = extractCookieValue(login.res, SESSION_COOKIE_NAME);

    const settingsRes = await reqJson<PanelSettings>(statelessEnv, '/api/settings', { cookie });
    expect(settingsRes.res.status).toBe(200);
    expect(settingsRes.json.data?.uuid).toBe('11223344-5566-4778-99aa-bbccddeeff00');
    expect(settingsRes.json.data?.subPath).toBe('stateless-sub');

    // Saving settings in stateless mode returns helpful 400 error
    const putRes = await reqJson(statelessEnv, '/api/settings', {
      method: 'PUT',
      cookie,
      body: { profileTitle: 'Attempt Write' },
    });
    expect(putRes.res.status).toBe(400);
    expect(putRes.json.error).toMatch(/PANEL_KV/i);
  });
});
