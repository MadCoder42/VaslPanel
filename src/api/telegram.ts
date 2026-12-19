import { constantTimeEqual } from '../auth/crypto';
import { buildSubscriptionUrls } from '../cores/subscription';
import { getTelegramConfig, isKvBound } from '../kv/store';
import {
  API_ROUTES,
  APP_NAME,
  APP_VERSION,
  TELEGRAM_MAX_WEBHOOK_BYTES,
} from '../shared/constants';
import type {
  Env,
  PanelSettings,
  TelegramConfigSource,
  TelegramPublicConfig,
  TelegramStoredConfig,
  TelegramWebhookInfo,
} from '../shared/types';
import {
  isValidTelegramWebhookSecret,
  maskTelegramBotToken,
  parseTelegramChatIds,
} from '../shared/validators';

const textEncoder = new TextEncoder();

interface TelegramUpdate {
  message?: {
    chat?: { id?: number | string };
    text?: string;
  };
}

interface TelegramApiResponse<T = unknown> {
  ok?: boolean;
  result?: T;
  description?: string;
}

interface TelegramRawWebhookInfo {
  url?: string;
  has_custom_certificate?: boolean;
  pending_update_count?: number;
  last_error_date?: number;
  last_error_message?: string;
  max_connections?: number;
  allowed_updates?: string[];
}

export interface ResolvedTelegramConfig {
  enabled: boolean;
  source: TelegramConfigSource;
  botToken: string;
  kvHasBotToken: boolean;
  allowedChatIds: string[];
  webhookSecret: string;
  updatedAt: string | null;
  ready: boolean;
  kvRecord: TelegramStoredConfig | null;
}

export function escapeTelegramHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function redactTelegramToken(message: string, token?: string): string {
  let sanitized = message;
  if (token && token.trim()) {
    sanitized = sanitized.split(token.trim()).join('[REDACTED]');
  }
  return sanitized.replace(/\bbot\d{5,20}:[A-Za-z0-9_-]{10,120}\b/g, 'bot[REDACTED]');
}

export async function resolveTelegramConfig(env: Env): Promise<ResolvedTelegramConfig> {
  const kvRecord = await getTelegramConfig(env);
  const envToken = env.TG_BOT_TOKEN?.trim() || '';
  const envChatIds = parseTelegramChatIds(env.TG_CHAT_ID);
  const envSecret = env.TG_WEBHOOK_SECRET?.trim() || '';

  const kvToken = kvRecord?.botToken?.trim() || '';
  const kvSecret = kvRecord?.webhookSecret?.trim() || '';
  const kvHasBotToken = Boolean(kvToken);

  const enabled = kvRecord !== null ? kvRecord.enabled : Boolean(envToken);
  const botToken = kvToken || envToken;
  const allowedChatIds = kvRecord !== null ? kvRecord.allowedChatIds : envChatIds;
  const webhookSecret = kvSecret || envSecret;

  let source: TelegramConfigSource = 'none';
  if (kvRecord !== null) {
    source = 'kv';
  } else if (envToken || envChatIds.length > 0 || envSecret) {
    source = 'env';
  }

  const ready = Boolean(
    enabled &&
      botToken &&
      isValidTelegramWebhookSecret(webhookSecret) &&
      allowedChatIds.length > 0,
  );

  return {
    enabled,
    source,
    botToken,
    kvHasBotToken,
    allowedChatIds,
    webhookSecret,
    updatedAt: kvRecord?.updatedAt ?? null,
    ready,
    kvRecord,
  };
}

export function toPublicTelegramConfig(
  resolved: ResolvedTelegramConfig,
  origin: string,
): TelegramPublicConfig {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    enabled: resolved.enabled,
    source: resolved.source,
    hasBotToken: Boolean(resolved.botToken),
    maskedBotToken: resolved.botToken ? maskTelegramBotToken(resolved.botToken) : '',
    hasWebhookSecret: isValidTelegramWebhookSecret(resolved.webhookSecret),
    allowedChatIds: [...resolved.allowedChatIds],
    webhookUrl: `${cleanOrigin}${API_ROUTES.TELEGRAM_WEBHOOK}`,
    updatedAt: resolved.updatedAt,
    ready: resolved.ready,
  };
}

async function callTelegramApi<T = unknown>(
  botToken: string,
  method: string,
  payload?: Record<string, unknown>,
  fetchFn: typeof fetch = fetch,
): Promise<T> {
  const endpoint = `https://api.telegram.org/bot${botToken}/${method}`;
  let response: Response;
  try {
    response = await fetchFn(endpoint, {
      method: payload ? 'POST' : 'GET',
      headers: payload ? { 'content-type': 'application/json' } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Telegram API request failed.';
    throw new Error(redactTelegramToken(rawMsg, botToken));
  }

  let parsed: TelegramApiResponse<T> | null = null;
  try {
    parsed = (await response.json()) as TelegramApiResponse<T>;
  } catch {
    // Non-JSON upstream response
  }

  if (!response.ok || !parsed || parsed.ok !== true) {
    const rawDesc =
      parsed?.description || `Telegram API error (${response.status} ${response.statusText})`;
    throw new Error(redactTelegramToken(rawDesc, botToken));
  }

  return parsed.result as T;
}

async function sendTelegramMessage(
  botToken: string,
  chatId: string | number,
  text: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  await callTelegramApi(
    botToken,
    'sendMessage',
    {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    },
    fetchFn,
  );
}

export async function registerTelegramWebhook(
  botToken: string,
  webhookUrl: string,
  webhookSecret: string,
  dropPendingUpdates = false,
  fetchFn: typeof fetch = fetch,
): Promise<{ registered: true; webhookUrl: string }> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(webhookUrl);
  } catch {
    throw new Error('Invalid webhook URL.');
  }
  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Telegram requires an HTTPS webhook URL.');
  }
  if (!isValidTelegramWebhookSecret(webhookSecret)) {
    throw new Error('Webhook secret token is missing or invalid.');
  }

  await callTelegramApi(
    botToken,
    'setWebhook',
    {
      url: parsedUrl.toString(),
      secret_token: webhookSecret,
      allowed_updates: ['message'],
      drop_pending_updates: Boolean(dropPendingUpdates),
    },
    fetchFn,
  );

  return { registered: true, webhookUrl: parsedUrl.toString() };
}

export async function fetchTelegramWebhookInfo(
  botToken: string,
  expectedWebhookUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<TelegramWebhookInfo> {
  const raw = await callTelegramApi<TelegramRawWebhookInfo>(
    botToken,
    'getWebhookInfo',
    undefined,
    fetchFn,
  );
  const currentUrl = typeof raw?.url === 'string' ? raw.url : '';
  return {
    url: currentUrl,
    hasCustomCertificate: Boolean(raw?.has_custom_certificate),
    pendingUpdateCount:
      typeof raw?.pending_update_count === 'number' ? raw.pending_update_count : 0,
    lastErrorDate: typeof raw?.last_error_date === 'number' ? raw.last_error_date : null,
    lastErrorMessage:
      typeof raw?.last_error_message === 'string'
        ? redactTelegramToken(raw.last_error_message, botToken)
        : null,
    maxConnections: typeof raw?.max_connections === 'number' ? raw.max_connections : null,
    allowedUpdates: Array.isArray(raw?.allowed_updates)
      ? raw.allowed_updates.map((item) => String(item))
      : [],
    matchesCurrentHost: Boolean(currentUrl && currentUrl === expectedWebhookUrl),
  };
}

export async function deleteTelegramWebhook(
  botToken: string,
  dropPendingUpdates = false,
  fetchFn: typeof fetch = fetch,
): Promise<{ deleted: true }> {
  await callTelegramApi(
    botToken,
    'deleteWebhook',
    { drop_pending_updates: Boolean(dropPendingUpdates) },
    fetchFn,
  );
  return { deleted: true };
}

export async function sendTelegramTestMessage(
  botToken: string,
  chatId: string,
  host: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ sent: true; chatId: string }> {
  const safeHost = escapeTelegramHtml(host);
  const safeApp = escapeTelegramHtml(APP_NAME);
  const text =
    `<b>${safeApp}</b>\n` +
    `Telegram bot &amp; secured webhook connection verified.\n` +
    `Host: <code>${safeHost}</code>`;
  await sendTelegramMessage(botToken, chatId, text, fetchFn);
  return { sent: true, chatId };
}

function stealthNotFound(): Response {
  return new Response('Not Found', {
    status: 404,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export async function handleTelegramWebhook(
  request: Request,
  env: Env,
  settings: PanelSettings,
  host: string,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  if (request.method.toUpperCase() !== 'POST') {
    return stealthNotFound();
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > TELEGRAM_MAX_WEBHOOK_BYTES) {
      return stealthNotFound();
    }
  }

  const resolved = await resolveTelegramConfig(env);
  if (
    !resolved.enabled ||
    !resolved.botToken ||
    !isValidTelegramWebhookSecret(resolved.webhookSecret)
  ) {
    return stealthNotFound();
  }

  const incomingSecret = request.headers.get('x-telegram-bot-api-secret-token') || '';
  if (!incomingSecret || !constantTimeEqual(incomingSecret, resolved.webhookSecret)) {
    return stealthNotFound();
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return new Response(JSON.stringify({ success: false, error: 'Invalid request body' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  if (textEncoder.encode(rawBody).byteLength > TELEGRAM_MAX_WEBHOOK_BYTES) {
    return stealthNotFound();
  }

  let update: TelegramUpdate;
  try {
    update = JSON.parse(rawBody) as TelegramUpdate;
  } catch {
    return new Response(JSON.stringify({ success: false, error: 'Invalid JSON payload' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  const chatId = update.message?.chat?.id;
  const text = (update.message?.text || '').trim();
  if (chatId === undefined || !text) {
    return new Response(JSON.stringify({ success: true, data: { ignored: true } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  // Fail-closed: refuse all commands if allowedChatIds is empty or does not match sender chat
  if (
    resolved.allowedChatIds.length === 0 ||
    !resolved.allowedChatIds.includes(String(chatId))
  ) {
    return new Response(JSON.stringify({ success: true, data: { unauthorized: true } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  const origin = `https://${host}`;
  const urls = buildSubscriptionUrls(origin, settings);
  const command = text.split(/\s+/)[0].split('@')[0].toLowerCase();

  const esc = escapeTelegramHtml;
  const safeApp = esc(APP_NAME);
  const safeVersion = esc(APP_VERSION);
  const safeHost = esc(host);
  const safePanelUrl = esc(`${origin}/${settings.panelPath}`);

  let reply = '';

  if (command === '/start') {
    reply =
      `<b>${safeApp} v${safeVersion}</b>\n` +
      `Host: <code>${safeHost}</code>\n` +
      `Panel: ${safePanelUrl}\n\n` +
      `Use /status, /sub, /warp, or /help.`;
  } else if (command === '/status') {
    reply =
      `<b>${safeApp} Status</b>\n` +
      `• KV Storage: ${isKvBound(env) ? 'Bound' : 'Stateless'}\n` +
      `• VLESS: ${settings.vlessEnabled ? 'Enabled' : 'Disabled'}\n` +
      `• Trojan: ${settings.trojanEnabled ? 'Enabled' : 'Disabled'}\n` +
      `• WARP: ${settings.warp.primaryAccount ? 'Configured' : 'Not Generated'}\n` +
      `• Outbound Mode: <code>${esc(settings.outboundMode)}</code>\n` +
      `• Clean IPs: ${settings.cleanIPs.length}\n` +
      `• ProxyIPs: ${settings.proxyIPs.length}`;
  } else if (command === '/sub') {
    reply =
      `<b>Subscription URLs</b>\n` +
      `• Auto: <code>${esc(urls.auto)}</code>\n` +
      `• Normal (B64): <code>${esc(urls.normal)}</code>\n` +
      `• Xray: <code>${esc(urls.xray)}</code>\n` +
      `• Anti-DPI: <code>${esc(urls.antiDpi)}</code>\n` +
      `• SNI-Spoof: <code>${esc(urls.sniSpoof)}</code>\n` +
      `• PattNG Xray: <code>${esc(urls.pattngXray)}</code>\n` +
      `• PattNG Anti-DPI: <code>${esc(urls.pattngAntiDpi)}</code>\n` +
      `• PattNG SNI-Spoof: <code>${esc(urls.pattngSniSpoof)}</code>\n` +
      `• PattNG Psiphon Xray: <code>${esc(urls.pattngPsiphonXray)}</code>\n` +
      `• PattNG Psiphon Anti-DPI: <code>${esc(urls.pattngPsiphonAntiDpi)}</code>\n` +
      `• PattNG Psiphon SNI-Spoof: <code>${esc(urls.pattngPsiphonSniSpoof)}</code>\n` +
      `• Sing-box: <code>${esc(urls.singbox)}</code>\n` +
      `• Clash (Mihomo): <code>${esc(urls.clash)}</code>\n` +
      `• Private DoH: <code>${esc(urls.doh)}</code>`;
  } else if (command === '/warp') {
    if (!settings.warp.primaryAccount) {
      reply = `WARP account is not generated yet. Open the panel (${safePanelUrl}) and generate a WARP keypair first.`;
    } else {
      reply =
        `<b>WARP / WARP Pro Subscriptions</b>\n` +
        `• Primary IPv4: <code>${esc(settings.warp.primaryAccount.ipv4)}</code>\n` +
        `• WoW: ${settings.warp.wowEnabled && settings.warp.secondaryAccount ? 'Enabled' : 'Disabled'}\n\n` +
        `• Xray: <code>${esc(urls.warpXray)}</code>\n` +
        `• PattNG WARP: <code>${esc(urls.pattngWarp)}</code>\n` +
        `• Sing-box: <code>${esc(urls.warpSingbox)}</code>\n` +
        `• Clash: <code>${esc(urls.warpClash)}</code>\n` +
        `• WireGuard: <code>${esc(urls.warpWireguard)}</code>\n` +
        `• AmneziaWG: <code>${esc(urls.warpAmnezia)}</code>`;
    }
  } else {
    reply =
      `<b>Available Commands</b>\n` +
      `/start — Panel info\n` +
      `/status — Health &amp; protocol overview\n` +
      `/sub — Subscription &amp; DoH links\n` +
      `/warp — WARP &amp; AmneziaWG links\n` +
      `/help — Show this help message`;
  }

  try {
    await sendTelegramMessage(resolved.botToken, chatId, reply, fetchFn);
  } catch {
    // Do not fail webhook acknowledgement
  }

  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}
