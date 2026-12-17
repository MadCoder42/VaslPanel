import { KV_KEYS } from '../shared/constants';
import { createDefaultSettings, mergeSettings } from '../shared/defaults';
import type { AuthState, Env, PanelSettings } from '../shared/types';
import { sanitizePathSegment } from '../shared/validators';

export function isKvBound(env: Env): boolean {
  return Boolean(
    env.PANEL_KV &&
      typeof env.PANEL_KV.get === 'function' &&
      typeof env.PANEL_KV.put === 'function',
  );
}

export async function getSettings(env: Env): Promise<PanelSettings> {
  const defaults = createDefaultSettings(env);

  if (!isKvBound(env) || !env.PANEL_KV) {
    return defaults;
  }

  try {
    const raw = await env.PANEL_KV.get(KV_KEYS.SETTINGS);
    if (!raw) {
      return defaults;
    }

    const parsed = JSON.parse(raw) as Partial<PanelSettings>;
    const merged = mergeSettings(defaults, parsed);
    merged.panelPath = sanitizePathSegment(merged.panelPath) || 'panel';
    merged.subPath = sanitizePathSegment(merged.subPath) || 'sub';
    return merged;
  } catch {
    return defaults;
  }
}

export async function saveSettings(env: Env, settings: PanelSettings): Promise<void> {
  if (!isKvBound(env) || !env.PANEL_KV) {
    throw new Error(
      'PANEL_KV is not bound. Bind a Cloudflare KV namespace named PANEL_KV to save settings.',
    );
  }

  const normalized: PanelSettings = {
    ...settings,
    panelPath: sanitizePathSegment(settings.panelPath),
    subPath: sanitizePathSegment(settings.subPath),
  };

  await env.PANEL_KV.put(KV_KEYS.SETTINGS, JSON.stringify(normalized));
}

export async function resetSettings(env: Env): Promise<PanelSettings> {
  const defaults = createDefaultSettings(env);
  if (!isKvBound(env) || !env.PANEL_KV) {
    throw new Error(
      'PANEL_KV is not bound. Bind a Cloudflare KV namespace named PANEL_KV to reset settings.',
    );
  }
  await env.PANEL_KV.put(KV_KEYS.SETTINGS, JSON.stringify(defaults));
  return defaults;
}

export async function getAuthState(env: Env): Promise<AuthState | null> {
  if (!isKvBound(env) || !env.PANEL_KV) {
    return null;
  }

  try {
    const raw = await env.PANEL_KV.get(KV_KEYS.AUTH);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthState>;
    if (
      typeof parsed.passwordHash === 'string' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.sessionSecret === 'string'
    ) {
      return {
        passwordHash: parsed.passwordHash,
        salt: parsed.salt,
        sessionSecret: parsed.sessionSecret,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveAuthState(env: Env, auth: AuthState): Promise<void> {
  if (!isKvBound(env) || !env.PANEL_KV) {
    throw new Error(
      'PANEL_KV is not bound. Bind a Cloudflare KV namespace named PANEL_KV to store authentication credentials.',
    );
  }
  await env.PANEL_KV.put(KV_KEYS.AUTH, JSON.stringify(auth));
}

export async function isInitialized(
  env: Env,
  cachedAuth?: AuthState | null,
): Promise<boolean> {
  const auth = cachedAuth !== undefined ? cachedAuth : await getAuthState(env);
  if (auth !== null) return true;
  if (env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.trim().length > 0) {
    return true;
  }
  return false;
}
