import { bytesToBase64 } from '../auth/crypto';
import type {
  PanelSettings,
  SubscriptionCore,
  SubscriptionUrls,
  WarpOutputCore,
} from '../shared/types';
import { sanitizePathSegment } from '../shared/validators';
import { generateClashWarpYaml, generateClashYaml } from './clash';
import { generateSingboxConfig, generateSingboxWarpConfig } from './singbox';
import { generateNormalBase64 } from './uri';
import { generateWireGuardConf } from './wireguard';
import { generateXrayConfigs, generateXrayWarpConfigs } from './xray';

const textEncoder = new TextEncoder();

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
  const base = `${cleanOrigin}/${subPath}`;

  return {
    auto: base,
    normal: `${base}/normal`,
    xray: `${base}/xray`,
    singbox: `${base}/singbox`,
    clash: `${base}/clash`,
    antiDpi: `${base}/anti-dpi`,
    sniSpoof: `${base}/sni-spoof`,
    pattngXray: `${base}/pattng/xray`,
    pattngAntiDpi: `${base}/pattng/anti-dpi`,
    pattngSniSpoof: `${base}/pattng/sni-spoof`,
    pattngPsiphonXray: `${base}/pattng/psiphon-xray`,
    pattngPsiphonAntiDpi: `${base}/pattng/psiphon-anti-dpi`,
    pattngPsiphonSniSpoof: `${base}/pattng/psiphon-sni-spoof`,
    pattngWarp: `${base}/pattng/warp`,
    warpXray: `${base}/warp?core=xray`,
    warpSingbox: `${base}/warp?core=singbox`,
    warpClash: `${base}/warp?core=clash`,
    warpWireguard: `${base}/warp?core=wg`,
    warpAmnezia: `${base}/warp?core=amnezia`,
    doh: `${cleanOrigin}/dns-query`,
  };
}

function buildSubscriptionHeaders(
  settings: PanelSettings,
  contentType: string,
  filename: string,
): Headers {
  const titleB64 = bytesToBase64(textEncoder.encode(settings.profileTitle));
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

export function handleSubscriptionRequest(
  request: Request,
  settings: PanelSettings,
  host: string,
  suffix: string,
): Response {
  const cleanSuffix = suffix.replace(/^\/+|\/+$/g, '').toLowerCase();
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

  let mode: SubscriptionRouteMode;
  if (!cleanSuffix) {
    mode = detectCoreFromUserAgent(request.headers.get('user-agent') || '');
  } else if (
    cleanSuffix === 'normal' ||
    cleanSuffix === 'xray' ||
    cleanSuffix === 'singbox' ||
    cleanSuffix === 'clash' ||
    cleanSuffix === 'anti-dpi' ||
    cleanSuffix === 'sni-spoof' ||
    cleanSuffix === 'pattng/xray' ||
    cleanSuffix === 'pattng/anti-dpi' ||
    cleanSuffix === 'pattng/sni-spoof' ||
    cleanSuffix === 'pattng/psiphon-xray' ||
    cleanSuffix === 'pattng/psiphon-anti-dpi' ||
    cleanSuffix === 'pattng/psiphon-sni-spoof' ||
    cleanSuffix === 'pattng/warp' ||
    cleanSuffix === 'warp'
  ) {
    mode = cleanSuffix;
  } else {
    return new Response('Unknown subscription format.', { status: 404 });
  }

  try {
    if (mode === 'normal') {
      const body = generateNormalBase64(settings, host);
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'text/plain; charset=utf-8',
          'profile.txt',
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

    if (core === 'xray') {
      const body = JSON.stringify(generateXrayWarpConfigs(settings), null, 2);
      return new Response(body, {
        status: 200,
        headers: buildSubscriptionHeaders(
          settings,
          'application/json; charset=utf-8',
          'config.json',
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
