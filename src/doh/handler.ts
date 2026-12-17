import { DEFAULT_DOH_UPSTREAM } from '../shared/constants';
import type { PanelSettings } from '../shared/types';

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, accept',
};

export async function handleDohRequest(
  request: Request,
  settings: PanelSettings,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const upstream = settings.dns.dohUpstream?.trim() || DEFAULT_DOH_UPSTREAM;
  const reqUrl = new URL(request.url);

  try {
    if (request.method === 'POST') {
      const contentType = (request.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/dns-message')) {
        return new Response('Unsupported Media Type. Expected application/dns-message.', {
          status: 415,
          headers: CORS_HEADERS,
        });
      }

      const body = await request.arrayBuffer();
      if (body.byteLength === 0 || body.byteLength > 65535) {
        return new Response('Invalid DNS message size.', {
          status: 400,
          headers: CORS_HEADERS,
        });
      }

      const upstreamRes = await fetchFn(upstream, {
        method: 'POST',
        headers: {
          'content-type': 'application/dns-message',
          accept: 'application/dns-message',
        },
        body,
      });

      const resBody = await upstreamRes.arrayBuffer();
      return new Response(resBody, {
        status: upstreamRes.status,
        headers: {
          ...CORS_HEADERS,
          'content-type':
            upstreamRes.headers.get('content-type') || 'application/dns-message',
          'cache-control': upstreamRes.headers.get('cache-control') || 'no-cache',
        },
      });
    }

    if (request.method === 'GET') {
      const dnsParam = reqUrl.searchParams.get('dns');
      const nameParam = reqUrl.searchParams.get('name');
      const accept = (request.headers.get('accept') || '').toLowerCase();

      if (dnsParam) {
        const target = new URL(upstream);
        target.searchParams.set('dns', dnsParam);
        const upstreamRes = await fetchFn(target.toString(), {
          method: 'GET',
          headers: { accept: 'application/dns-message' },
        });
        const resBody = await upstreamRes.arrayBuffer();
        return new Response(resBody, {
          status: upstreamRes.status,
          headers: {
            ...CORS_HEADERS,
            'content-type':
              upstreamRes.headers.get('content-type') || 'application/dns-message',
            'cache-control': upstreamRes.headers.get('cache-control') || 'no-cache',
          },
        });
      }

      if (accept.includes('application/dns-json') || nameParam) {
        if (!nameParam) {
          return new Response(JSON.stringify({ error: 'Missing "name" query parameter.' }), {
            status: 400,
            headers: {
              ...CORS_HEADERS,
              'content-type': 'application/dns-json; charset=utf-8',
            },
          });
        }

        const target = new URL(upstream);
        target.searchParams.set('name', nameParam);
        const typeParam = reqUrl.searchParams.get('type');
        if (typeParam) target.searchParams.set('type', typeParam);
        const cdParam = reqUrl.searchParams.get('cd');
        if (cdParam) target.searchParams.set('cd', cdParam);
        const doParam = reqUrl.searchParams.get('do');
        if (doParam) target.searchParams.set('do', doParam);

        const upstreamRes = await fetchFn(target.toString(), {
          method: 'GET',
          headers: { accept: 'application/dns-json' },
        });
        const resText = await upstreamRes.text();
        return new Response(resText, {
          status: upstreamRes.status,
          headers: {
            ...CORS_HEADERS,
            'content-type': 'application/dns-json; charset=utf-8',
            'cache-control': upstreamRes.headers.get('cache-control') || 'no-cache',
          },
        });
      }

      return new Response('Missing "dns" or "name" query parameter.', {
        status: 400,
        headers: CORS_HEADERS,
      });
    }

    return new Response('Method Not Allowed.', {
      status: 405,
      headers: { ...CORS_HEADERS, allow: 'GET, POST, OPTIONS' },
    });
  } catch (err) {
    return new Response(
      `Upstream DoH error: ${err instanceof Error ? err.message : 'Request failed'}`,
      { status: 502, headers: CORS_HEADERS },
    );
  }
}
