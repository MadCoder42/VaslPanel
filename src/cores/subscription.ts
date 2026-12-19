import { bytesToBase64, constantTimeEqual } from '../auth/crypto';
import { DEFAULT_STATELESS_SUB_TOKEN } from '../shared/defaults';
import type {
  PanelSettings,
  SubscriptionCore,
  SubscriptionUrls,
  WarpOutputCore,
} from '../shared/types';
import { isValidSubToken, sanitizePathSegment } from '../shared/validators';
import { generateClashWarpYaml, generateClashYaml } from './clash';
import { generateSingboxConfig, generateSingboxWarpConfig } from './singbox';
import { generateNormalBase64 } from './uri';
import { generateWireGuardConf } from './wireguard';
import { generateXrayConfigs, generateXrayWarpConfigs } from './xray';

const textEncoder = new TextEncoder();

export function buildSubscriptionProfilePrefix(profileTitle: string): string {
  const trimmed = (profileTitle || '').trim();
  if (!trimmed || /^vasl\s+panel$/i.test(trimmed)) {
    return 'Vasl';
  }
  const cleaned = trimmed
    .replace(/[#?/\\"'%]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'Vasl';
}

export function buildSubscriptionTitle(settings: PanelSettings, label: string): string {
  const prefix = buildSubscriptionProfilePrefix(settings.profileTitle);
  return `${prefix}-${label}`;
}

export function detectCoreFromUserAgent(ua: string): SubscriptionCore {
  const lower = (ua || '').toLowerCase();
  if (
    lower.includes('clash') ||
    lower.includes('mihomo') ||
    lower.includes('meta') ||
    lower.includes('flclash') ||
    lower.includes('stash')
  ) {
    return 'clash';
  }
  if (
    lower.includes('sing-box') ||
    lower.includes('singbox') ||
    lower.includes('hiddify') ||
    lower.includes('sfa') ||
    lower.includes('sfi') ||
    lower.includes('sfm')
  ) {
    return 'singbox';
  }
  return 'normal';
}

export function buildSubscriptionUrls(
  origin: string,
  settings: PanelSettings,
): SubscriptionUrls {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const subPath = sanitizePathSegment(settings.subPath) || 'sub';
  const subToken = isValidSubToken(settings.subToken || '')
    ? settings.subToken.trim()
    : DEFAULT_STATELESS_SUB_TOKEN;
  const base = `${cleanOrigin}/${subPath}`;

  const withTag = (pathSuffix: string, label: string, query = ''): string => {
    const title = buildSubscriptionTitle(settings, label);
    const fragment = encodeURIComponent(title);
    const route = pathSuffix ? `${base}/${pathSuffix}/${subToken}` : `${base}/${subToken}`;
    return `${route}${query}#${fragment}`;
  };

  return {
    auto: withTag('', 'Auto'),
    normal: withTag('normal', 'Normal'),
    xray: withTag('xray', 'Xray'),
    singbox: withTag('singbox', 'Singbox'),
    clash: withTag('clash', 'Clash'),
    antiDpi: withTag('anti-dpi', 'Anti-DPI'),
    sniSpoof: withTag('sni-spoof', 'SNI-Spoof'),
    pattngXray: withTag('pattng/xray', 'Pattng-Xray'),
    pattngAntiDpi: withTag('pattng/anti-dpi', 'Pattng-Anti-DPI'),
    pattngSniSpoof: withTag('pattng/sni-spoof', 'Pattng-SNI-Spoof'),
    pattngPsiphonXray: withTag('pattng/psiphon-xray', 'Pattng-Psiphon-Xray'),
    pattngPsiphonAntiDpi: withTag('pattng/psiphon-anti-dpi', 'Pattng-Psiphon-Anti-DPI'),
    pattngPsiphonSniSpoof: withTag('pattng/psiphon-sni-spoof', 'Pattng-Psiphon-SNI-Spoof'),
    pattngWarp: withTag('pattng/warp', 'Pattng-WARP'),
    warpXray: withTag('warp', 'WARP-Xray', '?core=xray'),
    warpSingbox: withTag('warp', 'WARP-Singbox', '?core=singbox'),
    warpClash: withTag('warp', 'WARP-Clash', '?core=clash'),
    warpWireguard: withTag('warp', 'WARP-WireGuard', '?core=wg'),
    warpAmnezia: withTag('warp', 'WARP-AmneziaWG', '?core=amnezia'),
    doh: `${cleanOrigin}/dns-query`,
  };
}

function buildSubscriptionHeaders(
  settings: PanelSettings,
  contentType: string,
  filename: string,
  profileTitle: string,
): Headers {
  const titleB64 = bytesToBase64(textEncoder.encode(profileTitle));
  const headers = new Headers({
    'content-type': contentType,
    'profile-title': `base64:${titleB64}`,
    'profile-update-interval': String(settings.updateIntervalHours),
    'subscription-userinfo': 'upload=0; download=0; total=107374182400000; expire=0',
    'content-disposition': `inline; filename="${filename}"`,
    'cache-control': 'no-store, no-cache, must-revalidate',
  });
  return headers;
}

const WARP_CORE_LABELS: Record<WarpOutputCore, string> = {
  xray: 'WARP-Xray',
  singbox: 'WARP-Singbox',
  clash: 'WARP-Clash',
  wg: 'WARP-WireGuard',
  amnezia: 'WARP-AmneziaWG',
};

export function handleSubscriptionRequest(
  request: Request,
  settings: PanelSettings,
  host: string,
  suffix: string,
): Response {
  const expectedToken = (settings.subToken || '').trim();
  const rawSegments = suffix
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean);

  if (!expectedToken || !isValidSubToken(expectedToken) || rawSegments.length === 0) {
    return new Response('Not Found', { status: 404 });
  }

  const providedToken = rawSegments[rawSegments.length - 1];
  if (!constantTimeEqual(providedToken, expectedToken)) {
    return new Response('Not Found', { status: 404 });
  }

  const cleanRoute = rawSegments.slice(0, -1).join('/').toLowerCase();
  const url = new URL(request.url);

  type SubscriptionRouteMode =
    | SubscriptionCore
    | 'pattng/xray'
    | 'pattng/anti-dpi'
    | 'pattng/sni-spoof'
    | 'pattng/psiphon-xray'
    | 'pattng/psiphon-anti-dpi'
    | 'pattng/psiphon-sni-spoof'
    | 'pattng/warp';

  const isAutoRoute = cleanRoute === '';
  let mode: SubscriptionRouteMode;
  if (isAutoRoute) {
    mode = detectCoreFromUserAgent(request.headers.get('user-agent') || '');
  } else if (
    cleanRoute === 'normal' ||
    cleanRoute === 'xray' ||
    cleanRoute === 'singbox' ||
    cleanRoute === 'clash' ||
    cleanRoute === 'anti-dpi' ||
    cleanRoute === 'sni-spoof' ||
    cleanRoute === 'pattng/xray' ||
    cleanRoute === 'pattng/anti-dpi' ||
    cleanRoute === 'pattng/sni-spoof' ||
    cleanRoute === 'pattng/psiphon-xray' ||
    cleanRoute === 'pattng/psiphon-anti-dpi' ||
    cleanRoute === 'pattng/psiphon-sni-spoof' ||
    cleanRoute === 'pattng/warp' ||
    cleanRoute === 'warp'
  ) {
    mode = cleanRoute;
  } else {
    return new Response('Unknown subscription format.', { status: 404 });
  }

  const titleFor = (label: string): string =>
    buildSubscriptionTitle(settings, isAutoRoute ? 'Auto' : label);

  try {
    if (mode === 'normal') {
      const body = generateNormalBase64(settings, host);
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'text/plain; charset=utf-8',
          'profile.txt',
          titleFor('Normal'),
        ),
      });
    }

    if (mode === 'xray') {
      const body = JSON.stringify(
        generateXrayConfigs(settings, host, { antiDpi: false }),
        null,
        2,
      );
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          titleFor('Xray'),
        ),
      });
    }

    if (mode === 'anti-dpi') {
      const body = JSON.stringify(
        generateXrayConfigs(settings, host, { antiDpi: true }),
        null,
        2,
      );
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          titleFor('Anti-DPI'),
        ),
      });
    }

    if (mode === 'sni-spoof') {
      const body = JSON.stringify(
        generateXrayConfigs(settings, host, { sniSpoof: true }),
        null,
        2,
      );
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          titleFor('SNI-Spoof'),
        ),
      });
    }

    if (mode === 'pattng/xray') {
      const body = JSON.stringify(
        generateXrayConfigs(settings, host, { antiDpi: false, profile: 'pattng' }),
        null,
        2,
      );
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          titleFor('Pattng-Xray'),
        ),
      });
    }

    if (mode === 'pattng/anti-dpi') {
      const body = JSON.stringify(
        generateXrayConfigs(settings, host, { antiDpi: true, profile: 'pattng' }),
        null,
        2,
      );
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          titleFor('Pattng-Anti-DPI'),
        ),
      });
    }

    if (mode === 'pattng/sni-spoof') {
      const body = JSON.stringify(
        generateXrayConfigs(settings, host, { sniSpoof: true, profile: 'pattng' }),
        null,
        2,
      );
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          titleFor('Pattng-SNI-Spoof'),
        ),
      });
    }

    if (mode === 'pattng/psiphon-xray') {
      const body = JSON.stringify(
        generateXrayConfigs(settings, host, { antiDpi: false, profile: 'pattng', psiphon: true }),
        null,
        2,
      );
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          titleFor('Pattng-Psiphon-Xray'),
        ),
      });
    }

    if (mode === 'pattng/psiphon-anti-dpi') {
      const body = JSON.stringify(
        generateXrayConfigs(settings, host, { antiDpi: true, profile: 'pattng', psiphon: true }),
        null,
        2,
      );
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          titleFor('Pattng-Psiphon-Anti-DPI'),
        ),
      });
    }

    if (mode === 'pattng/psiphon-sni-spoof') {
      const body = JSON.stringify(
        generateXrayConfigs(settings, host, { sniSpoof: true, profile: 'pattng', psiphon: true }),
        null,
        2,
      );
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          titleFor('Pattng-Psiphon-SNI-Spoof'),
        ),
      });
    }

    if (mode === 'pattng/warp') {
      const body = JSON.stringify(generateXrayWarpConfigs(settings, 'pattng'), null, 2);
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          titleFor('Pattng-WARP'),
        ),
      });
    }

    if (mode === 'singbox') {
      const body = JSON.stringify(generateSingboxConfig(settings, host), null, 2);
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          titleFor('Singbox'),
        ),
      });
    }

    if (mode === 'clash') {
      const body = generateClashYaml(settings, host);
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'text/yaml; charset=utf-8',
          'profile.yaml',
          titleFor('Clash'),
        ),
      });
    }

    // WARP mode
    const rawCore = (url.searchParams.get('core') || 'xray').toLowerCase();
    const core: WarpOutputCore =
      rawCore === 'singbox' ||
      rawCore === 'clash' ||
      rawCore === 'wg' ||
      rawCore === 'amnezia'
        ? rawCore
        : 'xray';
    const warpTitle = buildSubscriptionTitle(settings, WARP_CORE_LABELS[core]);

    if (core === 'xray') {
      const body = JSON.stringify(generateXrayWarpConfigs(settings), null, 2);
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          warpTitle,
        ),
      });
    }

    if (core === 'singbox') {
      const body = JSON.stringify(generateSingboxWarpConfig(settings), null, 2);
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
          warpTitle,
        ),
      });
    }

    if (core === 'clash') {
      const body = generateClashWarpYaml(settings);
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'text/yaml; charset=utf-8',
          'profile.yaml',
          warpTitle,
        ),
      });
    }

    const wgConf = generateWireGuardConf(settings, core);
    return new Response(wgConf, {
      status: 200,
      headers: buildSubscriptionHeaders(
        settings,
        'text/plain; charset=utf-8',
        'tunnel.conf',
        warpTitle,
      ),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Subscription generation error.';
    return new Response(message, {
      status: 400,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
}
