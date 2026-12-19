import { API_ROUTES } from '@shared/constants';
import type {
  ApiResponse,
  PanelSettings,
  PanelStatusResponse,
  ProxyCheckResult,
  SubscriptionUrls,
  TelegramConfigUpdatePayload,
  TelegramPublicConfig,
  TelegramWebhookInfo,
  WarpConfig,
} from '@shared/types';

export class ApiError extends Error {
  status: number;
  details?: Record<string, string>;

  constructor(message: string, status: number, details?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  const text = await response.text();
  let parsed: ApiResponse<T> | null = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as ApiResponse<T>;
    } catch {
      if (!response.ok) {
        throw new ApiError(text || response.statusText, response.status);
      }
      throw new ApiError('Invalid JSON response from server', response.status);
    }
  }

  if (!response.ok || (parsed && parsed.success === false)) {
    throw new ApiError(
      parsed?.error || response.statusText || 'Request failed',
      response.status,
      parsed?.details,
    );
  }

  if (parsed && 'data' in parsed) {
    return parsed.data as T;
  }

  return parsed as unknown as T;
}

export const api = {
  getStatus(): Promise<PanelStatusResponse> {
    return request<PanelStatusResponse>(API_ROUTES.STATUS, { method: 'GET' });
  },

  setupPassword(password: string): Promise<{ authenticated: boolean }> {
    return request<{ authenticated: boolean }>(API_ROUTES.AUTH_SETUP, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  login(password: string): Promise<{ authenticated: boolean }> {
    return request<{ authenticated: boolean }>(API_ROUTES.AUTH_LOGIN, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  logout(): Promise<{ authenticated: boolean }> {
    return request<{ authenticated: boolean }>(API_ROUTES.AUTH_LOGOUT, {
      method: 'POST',
    });
  },

  changePassword(currentPassword: string, newPassword: string): Promise<{ updated: boolean }> {
    return request<{ updated: boolean }>(API_ROUTES.AUTH_PASSWORD, {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },

  getSettings(): Promise<PanelSettings> {
    return request<PanelSettings>(API_ROUTES.SETTINGS, { method: 'GET' });
  },

  saveSettings(settings: PanelSettings): Promise<PanelSettings> {
    return request<PanelSettings>(API_ROUTES.SETTINGS, {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  },

  resetSettings(): Promise<PanelSettings> {
    return request<PanelSettings>(API_ROUTES.SETTINGS_RESET, {
      method: 'POST',
    });
  },

  async exportSettings(): Promise<string> {
    const response = await fetch(API_ROUTES.SETTINGS_EXPORT, {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!response.ok) {
      throw new ApiError(response.statusText || 'Export failed', response.status);
    }
    const text = await response.text();
    try {
      const parsed = JSON.parse(text) as ApiResponse<PanelSettings> | PanelSettings;
      if (parsed && typeof parsed === 'object' && 'success' in parsed && 'data' in parsed) {
        return JSON.stringify(parsed.data, null, 2);
      }
      return JSON.stringify(parsed, null, 2);
    } catch {
      return text;
    }
  },

  importSettings(payload: Partial<PanelSettings> | string): Promise<PanelSettings> {
    const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
    return request<PanelSettings>(API_ROUTES.SETTINGS_IMPORT, {
      method: 'POST',
      body,
    });
  },

  generateWarp(slot: 'primary' | 'secondary' | 'both' = 'primary'): Promise<WarpConfig | PanelSettings> {
    return request<WarpConfig | PanelSettings>(API_ROUTES.WARP_GENERATE, {
      method: 'POST',
      body: JSON.stringify({ slot }),
    });
  },

  checkProxyIps(targets: string[]): Promise<ProxyCheckResult[]> {
    return request<ProxyCheckResult[]>(API_ROUTES.TOOLS_CHECK_PROXYIP, {
      method: 'POST',
      body: JSON.stringify({ targets }),
    });
  },

  getSubscriptionUrls(): Promise<SubscriptionUrls> {
    return request<SubscriptionUrls>(API_ROUTES.SUBSCRIPTIONS_INFO, {
      method: 'GET',
    });
  },

  getTelegramConfig(): Promise<TelegramPublicConfig> {
    return request<TelegramPublicConfig>(API_ROUTES.TELEGRAM_CONFIG, {
      method: 'GET',
    });
  },

  saveTelegramConfig(payload: TelegramConfigUpdatePayload): Promise<TelegramPublicConfig> {
    return request<TelegramPublicConfig>(API_ROUTES.TELEGRAM_CONFIG, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  registerTelegramWebhook(
    dropPendingUpdates = false,
  ): Promise<{ registered: true; webhookUrl: string }> {
    return request<{ registered: true; webhookUrl: string }>(API_ROUTES.TELEGRAM_WEBHOOK_REGISTER, {
      method: 'POST',
      body: JSON.stringify({ dropPendingUpdates }),
    });
  },

  getTelegramWebhookInfo(): Promise<TelegramWebhookInfo> {
    return request<TelegramWebhookInfo>(API_ROUTES.TELEGRAM_WEBHOOK_INFO, {
      method: 'GET',
    });
  },

  deleteTelegramWebhook(dropPendingUpdates = false): Promise<{ deleted: true }> {
    return request<{ deleted: true }>(API_ROUTES.TELEGRAM_WEBHOOK_DELETE, {
      method: 'POST',
      body: JSON.stringify({ dropPendingUpdates }),
    });
  },

  rotateTelegramWebhookSecret(): Promise<{ rotated: true; config: TelegramPublicConfig }> {
    return request<{ rotated: true; config: TelegramPublicConfig }>(
      API_ROUTES.TELEGRAM_WEBHOOK_ROTATE_SECRET,
      {
        method: 'POST',
      },
    );
  },

  sendTelegramTestMessage(chatId?: string): Promise<{ sent: true; chatId: string }> {
    return request<{ sent: true; chatId: string }>(API_ROUTES.TELEGRAM_TEST, {
      method: 'POST',
      body: JSON.stringify(chatId ? { chatId } : {}),
    });
  },
};
