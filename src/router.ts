import { handleApiRequest } from './api/handlers';
import { handleCamouflage } from './camouflage/fallback';
import { handleSubscriptionRequest } from './cores/subscription';
import { handleDohRequest } from './doh/handler';
import { getSettings } from './kv/store';
import { safeCloseWebSocket } from './protocols/dns-udp';
import {
  attachTrojanWebSocketSession,
  handleTrojanWebSocket,
  parseTrojanHeader,
} from './protocols/trojan';
import {
  attachVlessWebSocketSession,
  decodeEarlyDataHeader,
  handleVlessWebSocket,
  parseVlessHeader,
} from './protocols/vless';
import type { Env, PanelSettings } from './shared/types';
import { sanitizePathSegment } from './shared/validators';

export interface UiProvider {
  servePanel(request: Request, url: URL, settings: PanelSettings): Promise<Response> | Response;
  serveStaticAsset?(request: Request, url: URL): Promise<Response | null>;
}

function normalizePath(pathname: string): string {
  if (pathname === '/') return '/';
  return pathname.replace(/\/+$/, '') || '/';
}

function extractProxyIpFromPath(url: URL): { cleanPath: string; dynamicProxyIp?: string } {
  let cleanPath = url.pathname;
  let dynamicProxyIp = url.searchParams.get('proxyip')?.trim() || undefined;

  const match = cleanPath.match(/^(.*?)\/proxyip=([^/]+)\/?$/i);
  if (match) {
    cleanPath = match[1] || '/';
    try {
      dynamicProxyIp = decodeURIComponent(match[2]).trim();
    } catch {
      dynamicProxyIp = match[2].trim();
    }
  }

  return {
    cleanPath: normalizePath(cleanPath),
    dynamicProxyIp,
  };
}

function toBytes(data: string | ArrayBuffer | ArrayBufferView): Uint8Array | null {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return null;
}

function handleAutoProtocolWebSocket(
  request: Request,
  settings: PanelSettings,
  dynamicProxyIp?: string,
): Response {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  try {
    (server as WebSocket & { binaryType?: string }).binaryType = 'arraybuffer';
  } catch {
    // ignore in mocks
  }

  const dispatchFirstChunk = (firstChunk: Uint8Array, closeOnMismatch: boolean): boolean => {
    const ab = firstChunk.buffer.slice(
      firstChunk.byteOffset,
      firstChunk.byteOffset + firstChunk.byteLength,
    ) as ArrayBuffer;

    // Fast path: check VLESS first (O(1) UUID compare, avoids SHA-224 on VLESS traffic)
    if (settings.vlessEnabled) {
      const vlessProbe = parseVlessHeader(ab, settings.uuid);
      if (!vlessProbe.hasError) {
        attachVlessWebSocketSession(server, settings, dynamicProxyIp, firstChunk);
        return true;
      }
    }

    if (settings.trojanEnabled && firstChunk.length >= 64) {
      const trojanProbe = parseTrojanHeader(ab, settings.trojanPassword);
      if (!trojanProbe.hasError) {
        attachTrojanWebSocketSession(server, settings, dynamicProxyIp, firstChunk);
        return true;
      }
    }

    if (closeOnMismatch) {
      safeCloseWebSocket(server, 1008, 'Protocol authentication failed');
    }
    return false;
  };

  const rawProtoHeader = request.headers.get('sec-websocket-protocol');
  const earlyData = decodeEarlyDataHeader(rawProtoHeader);
  const dispatchedEarly =
    earlyData && earlyData.length >= 24 ? dispatchFirstChunk(earlyData, false) : false;

  if (!dispatchedEarly) {
    const onFirstMessage = (event: MessageEvent) => {
      server.removeEventListener('message', onFirstMessage);
      const bytes = toBytes(event.data);
      if (!bytes || bytes.length === 0) {
        safeCloseWebSocket(server, 1008, 'Empty initial payload');
        return;
      }
      dispatchFirstChunk(bytes, true);
    };
    server.addEventListener('message', onFirstMessage);
  }

  return new Response(null, {
    status: 101,
    webSocket: client,
  });
}

function handleWebSocketUpgrade(
  request: Request,
  url: URL,
  settings: PanelSettings,
): Response {
  const { cleanPath, dynamicProxyIp } = extractProxyIpFromPath(url);
  const configuredWsPath = normalizePath(
    settings.wsPath.startsWith('/') ? settings.wsPath : `/${settings.wsPath}`,
  );

  // Support BPB-style /tr/* and /trojan paths
  if (cleanPath === '/trojan' || cleanPath === '/tr' || cleanPath.startsWith('/tr/')) {
    if (!settings.trojanEnabled) {
      return new Response('Trojan is disabled.', { status: 403 });
    }
    return handleTrojanWebSocket(request, settings, dynamicProxyIp);
  }

  // Support BPB-style /vl/* and /vless paths
  if (cleanPath === '/vless' || cleanPath === '/vl' || cleanPath.startsWith('/vl/')) {
    if (!settings.vlessEnabled) {
      return new Response('VLESS is disabled.', { status: 403 });
    }
    return handleVlessWebSocket(request, settings, dynamicProxyIp);
  }

  if (cleanPath === configuredWsPath || cleanPath.startsWith(`${configuredWsPath}/`)) {
    if (settings.vlessEnabled && settings.trojanEnabled) {
      return handleAutoProtocolWebSocket(request, settings, dynamicProxyIp);
    }
    if (settings.vlessEnabled) {
      return handleVlessWebSocket(request, settings, dynamicProxyIp);
    }
    if (settings.trojanEnabled) {
      return handleTrojanWebSocket(request, settings, dynamicProxyIp);
    }
    return new Response('No proxy protocols enabled.', { status: 403 });
  }

  return new Response('WebSocket endpoint not found.', { status: 404 });
}

export async function handleRequest(
  request: Request,
  env: Env,
  uiProvider: UiProvider,
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = normalizePath(url.pathname);
  const settings = await getSettings(env);

  // 1. WebSocket proxy upgrade (VLESS / Trojan + optional /proxyip=...)
  if (request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
    return handleWebSocketUpgrade(request, url, settings);
  }

  // 2. Private DNS-over-HTTPS (RFC 8484 + JSON DoH)
  if (pathname === '/dns-query') {
    return handleDohRequest(request, settings);
  }

  // 3. REST API & Telegram webhook
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    const cf = (request as Request & { cf?: { colo?: string } }).cf;
    const colo = cf?.colo || 'LOCAL';
    return handleApiRequest(request, env, settings, url, colo);
  }

  // 4. Subscription endpoints (/<subPath> and /<subPath>/*)
  const subSegment = sanitizePathSegment(settings.subPath) || 'sub';
  const subPrefix = `/${subSegment}`;
  if (pathname === subPrefix || pathname.startsWith(`${subPrefix}/`)) {
    const suffix = pathname === subPrefix ? '' : pathname.slice(subPrefix.length + 1);
    return handleSubscriptionRequest(request, settings, url.hostname, suffix);
  }

  // 5. Panel SPA routes (/<panelPath> and /<panelPath>/*)
  const panelSegment = sanitizePathSegment(settings.panelPath) || 'panel';
  const panelPrefix = `/${panelSegment}`;
  if (pathname === panelPrefix || pathname.startsWith(`${panelPrefix}/`)) {
    return uiProvider.servePanel(request, url, settings);
  }

  // 5b. Static assets for Pages deployment (/assets/*, favicon, etc.)
  if (uiProvider.serveStaticAsset) {
    const assetRes = await uiProvider.serveStaticAsset(request, url);
    if (assetRes) {
      return assetRes;
    }
  }

  // 6. Camouflage fallback
  return handleCamouflage(request, settings);
}
