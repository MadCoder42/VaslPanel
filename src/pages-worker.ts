import { handleRequest, type UiProvider } from './router';
import type { Env } from './shared/types';

function isStaticAssetPath(pathname: string): boolean {
  return (
    pathname.startsWith('/assets/') ||
    pathname === '/favicon.ico' ||
    pathname === '/favicon.svg' ||
    pathname === '/manifest.webmanifest'
  );
}

function createPagesUiProvider(env: Env): UiProvider {
  return {
    async servePanel(request: Request, url: URL) {
      if (!env.ASSETS) {
        return new Response('Cloudflare Pages ASSETS binding is not available.', {
          status: 500,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        });
      }
      const indexUrl = new URL('/index.html', url.origin);
      const assetRequest = new Request(indexUrl.toString(), {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: request.headers,
      });
      const response = await env.ASSETS.fetch(assetRequest);
      const headers = new Headers(response.headers);
      headers.set('x-robots-tag', 'noindex, nofollow');
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    },
    async serveStaticAsset(request: Request, url: URL) {
      if (!env.ASSETS || !isStaticAssetPath(url.pathname)) {
        return null;
      }
      const res = await env.ASSETS.fetch(request);
      if (res.status === 404) {
        return null;
      }
      return res;
    },
  };
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    return handleRequest(request, env, createPagesUiProvider(env));
  },
};
