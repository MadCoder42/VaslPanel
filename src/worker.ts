import { EMBEDDED_UI_HTML } from './generated/ui-bundle';
import { handleRequest, type UiProvider } from './router';
import type { Env } from './shared/types';

const workerUiProvider: UiProvider = {
  servePanel() {
    return new Response(EMBEDDED_UI_HTML, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-cache',
        'x-robots-tag': 'noindex, nofollow',
      },
    });
  },
};

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    return handleRequest(request, env, workerUiProvider);
  },
};
