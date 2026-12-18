import type { CamouflageTemplate, PanelSettings } from '../shared/types';

const BLOG_TEMPLATE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Edge Systems &amp; Distributed Computing Notes</title>
  <style>
    :root { color-scheme: light dark; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 740px; margin: 0 auto; padding: 2.5rem 1.25rem; line-height: 1.7; color: #1e293b; background: #f8fafc; }
    header { margin-bottom: 2.5rem; border-bottom: 1px solid #cbd5e1; padding-bottom: 1rem; }
    header h1 { margin: 0 0 0.25rem; font-size: 1.75rem; }
    header p { margin: 0; opacity: 0.75; }
    article { background: #ffffff; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 10px; padding: 1.5rem; margin-bottom: 1.5rem; }
    article h2 { margin-top: 0; font-size: 1.25rem; }
    .meta { font-size: 0.85rem; opacity: 0.7; margin-bottom: 0.75rem; }
    footer { margin-top: 3rem; font-size: 0.85rem; opacity: 0.65; text-align: center; }
    @media (prefers-color-scheme: dark) {
      body { color: #e2e8f0; background: #0f172a; }
      header { border-bottom-color: #334155; }
      article { background: #1e293b; color: #e2e8f0; border-color: #334155; }
      a { color: #38bdf8; }
    }
  </style>
</head>
<body>
  <header>
    <h1>Edge Systems Journal</h1>
    <p>Field notes on HTTP/3, QUIC transport tuning, and resilient CDN topologies.</p>
  </header>
  <main>
    <article>
      <h2>Reducing Tail Latency Across Anycast Points of Presence</h2>
      <div class="meta">Published October 14 · 6 min read</div>
      <p>Modern edge compute platforms execute lightweight stateless workloads directly within milliseconds of end users. By keeping serialization overhead minimal and relying on streaming Web APIs, p99 latency stays consistently predictable even under sudden bursts.</p>
    </article>
    <article>
      <h2>Understanding TLS 1.3 Session Resumption &amp; ALPN Negotiation</h2>
      <div class="meta">Published September 28 · 4 min read</div>
      <p>Zero round-trip handshakes dramatically improve first-byte timing for mobile networks with elevated packet loss. Careful cipher preference ordering ensures compatibility across browsers and embedded clients alike.</p>
    </article>
  </main>
  <footer>&copy; Edge Systems Journal. All rights reserved.</footer>
</body>
</html>`;

const MAINTENANCE_TEMPLATE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Scheduled Maintenance</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #0f172a; color: #f1f5f9; }
    .card { max-width: 480px; text-align: center; padding: 2.5rem; border-radius: 12px; background: #1e293b; border: 1px solid #334155; box-shadow: 0 20px 50px rgba(0,0,0,0.35); }
    h1 { margin: 0 0 0.75rem; font-size: 1.5rem; }
    p { margin: 0; color: #94a3b8; line-height: 1.6; }
    .badge { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 999px; background: #334155; color: #38bdf8; font-size: 0.8rem; margin-bottom: 1rem; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">STATUS 503</div>
    <h1>We&rsquo;ll Be Right Back</h1>
    <p>This service is currently undergoing scheduled infrastructure upgrades. Please check back shortly.</p>
  </div>
</body>
</html>`;

const NGINX_TEMPLATE_HTML = `<!DOCTYPE html>
<html>
<head>
<title>Welcome to nginx!</title>
<style>
html { color-scheme: light dark; }
body { width: 35em; margin: 0 auto; font-family: Tahoma, Verdana, Arial, sans-serif; }
</style>
</head>
<body>
<h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and
working. Further configuration is required.</p>
<p>For online documentation and support please refer to
<a href="http://nginx.org/">nginx.org</a>.<br/>
Commercial support is available at
<a href="http://nginx.com/">nginx.com</a>.</p>
<p><em>Thank you for using nginx.</em></p>
</body>
</html>`;

export function renderCamouflageTemplate(template: CamouflageTemplate): Response {
  if (template === 'maintenance') {
    return new Response(MAINTENANCE_TEMPLATE_HTML, {
      status: 503,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'retry-after': '3600',
        'cache-control': 'no-store',
      },
    });
  }

  if (template === 'nginx') {
    return new Response(NGINX_TEMPLATE_HTML, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        server: 'nginx/1.26.2',
      },
    });
  }

  return new Response(BLOG_TEMPLATE_HTML, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=300',
    },
  });
}

export async function handleCamouflage(
  request: Request,
  settings: PanelSettings,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  const { mode, templateName, fallbackUrl } = settings.camouflage;

  if (mode === 'reverse-proxy' && fallbackUrl.trim()) {
    try {
      const targetBase = new URL(fallbackUrl.trim());
      if (targetBase.protocol === 'http:' || targetBase.protocol === 'https:') {
        const incomingUrl = new URL(request.url);
        const proxyUrl = new URL(
          incomingUrl.pathname + incomingUrl.search,
          targetBase.origin,
        );

        const outboundHeaders = new Headers();
        const safeHeaders = ['accept', 'accept-language', 'user-agent', 'range'];
        for (const h of safeHeaders) {
          const val = request.headers.get(h);
          if (val) outboundHeaders.set(h, val);
        }
        outboundHeaders.set('host', targetBase.host);

        const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
        const upstreamRes = await fetchFn(proxyUrl.toString(), {
          method,
          headers: outboundHeaders,
          redirect: 'manual',
        });

        const cleanHeaders = new Headers(upstreamRes.headers);
        cleanHeaders.delete('set-cookie');
        cleanHeaders.delete('content-security-policy');

        return new Response(upstreamRes.body, {
          status: upstreamRes.status,
          statusText: upstreamRes.statusText,
          headers: cleanHeaders,
        });
      }
    } catch {
      // Fall back to static template if upstream reverse-proxy fails
    }
  }

  return renderCamouflageTemplate(templateName);
}
