import { buildSubscriptionUrls } from '../cores/subscription';
import { isKvBound } from '../kv/store';
import { APP_NAME, APP_VERSION } from '../shared/constants';
import type { Env, PanelSettings } from '../shared/types';

interface TelegramUpdate {
  message?: {
    chat?: { id?: number | string };
    text?: string;
  };
}

async function sendTelegramMessage(
  botToken: string,
  chatId: string | number,
  text: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  await fetchFn(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
}

export async function handleTelegramWebhook(
  request: Request,
  env: Env,
  settings: PanelSettings,
  host: string,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ success: false, error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'content-type': 'application/json' },
    });
  }

  const botToken = env.TG_BOT_TOKEN?.trim();
  if (!botToken) {
    return new Response(
      JSON.stringify({ success: true, data: { enabled: false, ignored: true } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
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

  const allowedChatId = env.TG_CHAT_ID?.trim();
  if (allowedChatId && String(chatId) !== allowedChatId) {
    return new Response(JSON.stringify({ success: true, data: { unauthorized: true } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  const origin = `https://${host}`;
  const urls = buildSubscriptionUrls(origin, settings);
  const command = text.split(/\s+/)[0].split('@')[0].toLowerCase();

  let reply = '';

  if (command === '/start') {
    reply =
      `<b>${APP_NAME} v${APP_VERSION}</b>\n` +
      `Host: <code>${host}</code>\n` +
      `Panel: ${origin}/${settings.panelPath}\n\n` +
      `Use /status, /sub, /warp, or /help.`;
  } else if (command === '/status') {
    reply =
      `<b>${APP_NAME} Status</b>\n` +
      `• KV Storage: ${isKvBound(env) ? 'Bound' : 'Stateless'}\n` +
      `• VLESS: ${settings.vlessEnabled ? 'Enabled' : 'Disabled'}\n` +
      `• Trojan: ${settings.trojanEnabled ? 'Enabled' : 'Disabled'}\n` +
      `• WARP: ${settings.warp.primaryAccount ? 'Configured' : 'Not Generated'}\n` +
      `• Outbound Mode: <code>${settings.outboundMode}</code>\n` +
      `• Clean IPs: ${settings.cleanIPs.length}\n` +
      `• ProxyIPs: ${settings.proxyIPs.length}`;
  } else if (command === '/sub') {
    reply =
      `<b>Subscription URLs</b>\n` +
      `• Auto: <code>${urls.auto}</code>\n` +
      `• Normal (B64): <code>${urls.normal}</code>\n` +
      `• Xray: <code>${urls.xray}</code>\n` +
      `• Anti-DPI: <code>${urls.antiDpi}</code>\n` +
      `• SNI-Spoof: <code>${urls.sniSpoof}</code>\n` +
      `• PattNG Xray: <code>${urls.pattngXray}</code>\n` +
      `• PattNG Anti-DPI: <code>${urls.pattngAntiDpi}</code>\n` +
      `• PattNG SNI-Spoof: <code>${urls.pattngSniSpoof}</code>\n` +
      `• PattNG Psiphon Xray: <code>${urls.pattngPsiphonXray}</code>\n` +
      `• PattNG Psiphon Anti-DPI: <code>${urls.pattngPsiphonAntiDpi}</code>\n` +
      `• PattNG Psiphon SNI-Spoof: <code>${urls.pattngPsiphonSniSpoof}</code>\n` +
      `• Sing-box: <code>${urls.singbox}</code>\n` +
      `• Clash (Mihomo): <code>${urls.clash}</code>\n` +
      `• Private DoH: <code>${urls.doh}</code>`;
  } else if (command === '/warp') {
    if (!settings.warp.primaryAccount) {
      reply = `WARP account is not generated yet. Open the panel (${origin}/${settings.panelPath}) and generate a WARP keypair first.`;
    } else {
      reply =
        `<b>WARP / WARP Pro Subscriptions</b>\n` +
        `• Primary IPv4: <code>${settings.warp.primaryAccount.ipv4}</code>\n` +
        `• WoW: ${settings.warp.wowEnabled && settings.warp.secondaryAccount ? 'Enabled' : 'Disabled'}\n\n` +
        `• Xray: <code>${urls.warpXray}</code>\n` +
        `• PattNG WARP: <code>${urls.pattngWarp}</code>\n` +
        `• Sing-box: <code>${urls.warpSingbox}</code>\n` +
        `• Clash: <code>${urls.warpClash}</code>\n` +
        `• WireGuard: <code>${urls.warpWireguard}</code>\n` +
        `• AmneziaWG: <code>${urls.warpAmnezia}</code>`;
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
    await sendTelegramMessage(botToken, chatId, reply, fetchFn);
  } catch {
    // Do not fail webhook acknowledgement
  }

  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}
