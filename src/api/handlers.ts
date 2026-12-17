import {
  clearSessionCookie,
  constantTimeEqual,
  createSessionToken,
  generateSessionSecret,
  hashPassword,
  serializeSessionCookie,
  verifyPassword,
} from '../auth/crypto';
import {
  checkRateLimit,
  getClientIp,
  isAuthenticatedRequest,
  isHttpsRequest,
  recordFailedAttempt,
  resetRateLimit,
  resolveSessionSecret,
} from '../auth/middleware';
import { buildSubscriptionUrls } from '../cores/subscription';
import {
  getAuthState,
  isInitialized,
  isKvBound,
  resetSettings,
  saveAuthState,
  saveSettings,
} from '../kv/store';
import { checkProxyIpConnectivity } from '../outbound/dialer';
import { API_ROUTES, APP_NAME, APP_VERSION } from '../shared/constants';
import { createDefaultSettings, mergeSettings } from '../shared/defaults';
import type {
  ApiResponse,
  AuthState,
  Env,
  PanelSettings,
  PanelStatusResponse,
} from '../shared/types';
import { sanitizePathSegment, validateSettings } from '../shared/validators';
import { registerWarpAccount } from '../warp/client';
import { handleTelegramWebhook } from './telegram';

function jsonResponse<T>(
  body: ApiResponse<T>,
  status: number = 200,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

async function parseJsonBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

async function verifyAdminPassword(
  password: string,
  env: Env,
  authState: AuthState | null,
): Promise<boolean> {
  if (authState) {
    return verifyPassword(password, authState.passwordHash, authState.salt);
  }
  const envPass = env.ADMIN_PASSWORD?.trim();
  if (envPass) {
    return constantTimeEqual(password, envPass);
  }
  return false;
}

export async function handleApiRequest(
  request: Request,
  env: Env,
  settings: PanelSettings,
  url: URL,
  colo: string,
): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method.toUpperCase();

  // Telegram webhook (unauthenticated; verified internally by TG_CHAT_ID)
  if (path === API_ROUTES.TELEGRAM_WEBHOOK) {
    return handleTelegramWebhook(request, env, settings, url.host);
  }

  const authState = await getAuthState(env);
  const initialized = await isInitialized(env, authState);
  const authenticated = await isAuthenticatedRequest(request, env, authState);
  const kvBound = isKvBound(env);
  const isSecure = isHttpsRequest(request);

  // GET /api/status
  if (path === API_ROUTES.STATUS && method === 'GET') {
    const statusPayload: PanelStatusResponse = {
      appName: APP_NAME,
      version: APP_VERSION,
      isInitialized: initialized,
      authenticated,
      kvBound,
      colo,
      hostname: url.hostname,
      panelPath: settings.panelPath,
      telegramEnabled: Boolean(env.TG_BOT_TOKEN?.trim()),
      protocols: {
        vless: settings.vlessEnabled,
        trojan: settings.trojanEnabled,
        warp: Boolean(settings.warp.enabled && settings.warp.primaryAccount),
        doh: true,
      },
    };
    return jsonResponse({ success: true, data: statusPayload });
  }

  // POST /api/auth/setup
  if (path === API_ROUTES.AUTH_SETUP && method === 'POST') {
    if (initialized) {
      return jsonResponse(
        { success: false, error: 'Panel is already initialized. Please sign in.' },
        409,
      );
    }

    if (!kvBound) {
      return jsonResponse(
        {
          success: false,
          error:
            'PANEL_KV is not bound. Bind a KV namespace or set ADMIN_PASSWORD as an environment variable.',
        },
        400,
      );
    }

    const body = await parseJsonBody<{ password?: string }>(request);
    const password = body?.password?.trim() || '';
    if (password.length < 6) {
      return jsonResponse(
        {
          success: false,
          error: 'Validation failed',
          details: { password: 'Admin password must be at least 6 characters.' },
        },
        400,
      );
    }

    const { hash, salt } = await hashPassword(password);
    const sessionSecret = generateSessionSecret();
    const newAuth: AuthState = {
      passwordHash: hash,
      salt,
      sessionSecret,
      updatedAt: new Date().toISOString(),
    };
    await saveAuthState(env, newAuth);
    // Ensure initial panel settings (including stable UUID & Trojan password) are persisted in KV
    await saveSettings(env, settings);

    const token = await createSessionToken(sessionSecret);
    return jsonResponse(
      { success: true, data: { initialized: true, authenticated: true } },
      200,
      { 'set-cookie': serializeSessionCookie(token, isSecure) },
    );
  }

  // POST /api/auth/login
  if (path === API_ROUTES.AUTH_LOGIN && method === 'POST') {
    if (!initialized) {
      return jsonResponse(
        { success: false, error: 'Panel is not initialized yet. Complete setup first.' },
        400,
      );
    }

    const ip = getClientIp(request);
    const rl = await checkRateLimit(env, ip);
    if (!rl.allowed) {
      return jsonResponse(
        {
          success: false,
          error: `Too many failed login attempts. Try again in ${rl.retryAfter} seconds.`,
        },
        429,
        { 'retry-after': String(rl.retryAfter) },
      );
    }

    const body = await parseJsonBody<{ password?: string }>(request);
    const password = body?.password || '';
    const valid = await verifyAdminPassword(password, env, authState);

    if (!valid) {
      const updatedRl = await recordFailedAttempt(env, ip);
      if (!updatedRl.allowed) {
        return jsonResponse(
          {
            success: false,
            error: `Too many failed login attempts. Try again in ${updatedRl.retryAfter} seconds.`,
          },
          429,
          { 'retry-after': String(updatedRl.retryAfter) },
        );
      }
      return jsonResponse({ success: false, error: 'Invalid password.' }, 401);
    }

    await resetRateLimit(env, ip);
    const secret = resolveSessionSecret(env, authState);
    const token = await createSessionToken(secret);

    return jsonResponse(
      { success: true, data: { authenticated: true } },
      200,
      { 'set-cookie': serializeSessionCookie(token, isSecure) },
    );
  }

  // POST /api/auth/logout
  if (path === API_ROUTES.AUTH_LOGOUT && method === 'POST') {
    return jsonResponse(
      { success: true, data: { authenticated: false } },
      200,
      { 'set-cookie': clearSessionCookie(isSecure) },
    );
  }

  // All remaining endpoints require authentication
  if (!authenticated) {
    return jsonResponse({ success: false, error: 'Unauthorized' }, 401);
  }

  // POST /api/auth/password
  if (path === API_ROUTES.AUTH_PASSWORD && method === 'POST') {
    if (!kvBound) {
      return jsonResponse(
        {
          success: false,
          error: 'PANEL_KV is not bound. Password cannot be changed in stateless mode.',
        },
        400,
      );
    }

    const body = await parseJsonBody<{
      currentPassword?: string;
      newPassword?: string;
    }>(request);

    const currentPassword = body?.currentPassword || '';
    const newPassword = body?.newPassword?.trim() || '';

    if (newPassword.length < 6) {
      return jsonResponse(
        {
          success: false,
          error: 'Validation failed',
          details: { newPassword: 'New password must be at least 6 characters.' },
        },
        400,
      );
    }

    const ok = await verifyAdminPassword(currentPassword, env, authState);
    if (!ok) {
      return jsonResponse(
        {
          success: false,
          error: 'Current password is incorrect.',
          details: { currentPassword: 'Current password is incorrect.' },
        },
        400,
      );
    }

    const { hash, salt } = await hashPassword(newPassword);
    const newSecret = generateSessionSecret();
    await saveAuthState(env, {
      passwordHash: hash,
      salt,
      sessionSecret: newSecret,
      updatedAt: new Date().toISOString(),
    });

    const newToken = await createSessionToken(newSecret);
    return jsonResponse(
      { success: true, data: { updated: true } },
      200,
      { 'set-cookie': serializeSessionCookie(newToken, isSecure) },
    );
  }

  // GET /api/settings
  if (path === API_ROUTES.SETTINGS && method === 'GET') {
    return jsonResponse({ success: true, data: settings });
  }

  // PUT /api/settings
  if (path === API_ROUTES.SETTINGS && method === 'PUT') {
    if (!kvBound) {
      return jsonResponse(
        {
          success: false,
          error:
            'PANEL_KV is not bound. Bind a Cloudflare KV namespace named PANEL_KV to save settings.',
        },
        400,
      );
    }

    const patch = await parseJsonBody<Partial<PanelSettings>>(request);
    if (!patch || typeof patch !== 'object') {
      return jsonResponse({ success: false, error: 'Invalid JSON settings payload.' }, 400);
    }

    const merged = mergeSettings(settings, patch);
    merged.panelPath = sanitizePathSegment(merged.panelPath);
    merged.subPath = sanitizePathSegment(merged.subPath);

    const errors = validateSettings(merged);
    if (Object.keys(errors).length > 0) {
      return jsonResponse(
        { success: false, error: 'Validation failed', details: errors },
        400,
      );
    }

    await saveSettings(env, merged);
    return jsonResponse({ success: true, data: merged });
  }

  // POST /api/settings/reset
  if (path === API_ROUTES.SETTINGS_RESET && method === 'POST') {
    if (!kvBound) {
      return jsonResponse(
        {
          success: false,
          error: 'PANEL_KV is not bound. Cannot persist reset in stateless mode.',
        },
        400,
      );
    }
    const defaults = await resetSettings(env);
    return jsonResponse({ success: true, data: defaults });
  }

  // GET /api/settings/export
  if (path === API_ROUTES.SETTINGS_EXPORT && method === 'GET') {
    return jsonResponse({ success: true, data: settings }, 200, {
      'content-disposition': 'attachment; filename="vasl-panel-settings.json"',
    });
  }

  // POST /api/settings/import
  if (path === API_ROUTES.SETTINGS_IMPORT && method === 'POST') {
    if (!kvBound) {
      return jsonResponse(
        {
          success: false,
          error: 'PANEL_KV is not bound. Bind PANEL_KV to import settings.',
        },
        400,
      );
    }

    const raw = await parseJsonBody<
      Partial<PanelSettings> | { data?: Partial<PanelSettings>; settings?: Partial<PanelSettings> }
    >(request);

    if (!raw || typeof raw !== 'object') {
      return jsonResponse({ success: false, error: 'Invalid JSON backup payload.' }, 400);
    }

    const extracted: Partial<PanelSettings> =
      'data' in raw && raw.data && typeof raw.data === 'object'
        ? raw.data
        : 'settings' in raw && raw.settings && typeof raw.settings === 'object'
          ? raw.settings
          : (raw as Partial<PanelSettings>);

    const defaults = createDefaultSettings(env);
    const imported = mergeSettings(defaults, extracted);
    imported.panelPath = sanitizePathSegment(imported.panelPath);
    imported.subPath = sanitizePathSegment(imported.subPath);

    const errors = validateSettings(imported);
    if (Object.keys(errors).length > 0) {
      return jsonResponse(
        { success: false, error: 'Validation failed', details: errors },
        400,
      );
    }

    await saveSettings(env, imported);
    return jsonResponse({ success: true, data: imported });
  }

  // POST /api/warp/generate
  if (path === API_ROUTES.WARP_GENERATE && method === 'POST') {
    const body = (await parseJsonBody<{ slot?: 'primary' | 'secondary' | 'both' }>(request)) || {};
    const slot = body.slot || 'primary';

    if (slot !== 'primary' && slot !== 'secondary' && slot !== 'both') {
      return jsonResponse(
        {
          success: false,
          error: 'Invalid slot. Expected "primary", "secondary", or "both".',
        },
        400,
      );
    }

    try {
      const updatedWarp = { ...settings.warp };

      if (slot === 'primary' || slot === 'both') {
        updatedWarp.primaryAccount = await registerWarpAccount();
      }
      if (slot === 'secondary' || slot === 'both') {
        updatedWarp.secondaryAccount = await registerWarpAccount();
      }

      const updatedSettings: PanelSettings = {
        ...settings,
        warp: updatedWarp,
      };

      if (kvBound) {
        await saveSettings(env, updatedSettings);
      }

      return jsonResponse({
        success: true,
        data: {
          slot,
          warp: updatedWarp,
          persisted: kvBound,
        },
      });
    } catch (err) {
      return jsonResponse(
        {
          success: false,
          error: err instanceof Error ? err.message : 'Failed to generate WARP account.',
        },
        502,
      );
    }
  }

  // POST /api/tools/check-proxyip
  if (path === API_ROUTES.TOOLS_CHECK_PROXYIP && method === 'POST') {
    const body = await parseJsonBody<{ targets?: string[] }>(request);
    const targets = Array.isArray(body?.targets)
      ? body.targets.map((t) => String(t).trim()).filter(Boolean).slice(0, 20)
      : [];

    if (targets.length === 0) {
      return jsonResponse(
        {
          success: false,
          error: 'Validation failed',
          details: { targets: 'Provide at least one ProxyIP target.' },
        },
        400,
      );
    }

    const results = await checkProxyIpConnectivity(targets);
    return jsonResponse({ success: true, data: results });
  }

  // GET /api/subscriptions/info
  if (path === API_ROUTES.SUBSCRIPTIONS_INFO && method === 'GET') {
    const urls = buildSubscriptionUrls(url.origin, settings);
    return jsonResponse({ success: true, data: urls });
  }

  return jsonResponse({ success: false, error: 'API route not found.' }, 404);
}
