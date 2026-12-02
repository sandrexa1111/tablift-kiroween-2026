import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

export function approvedOrigin(value: string): URL {
  const url = new URL(value);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (!local || !['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Supply the approved loopback origin without credentials, route, or query.');
  }
  return url;
}

export function approvedTarget(origin: URL, route: string): URL {
  if (!/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(route)
    || route.split('/').some(part => part === '.' || part === '..')) {
    throw new Error('Supply a literal approved route.');
  }
  return new URL(route, origin);
}

export async function openBrowserSession(target: URL, signal?: AbortSignal): Promise<{
  browser: Browser;
  context: BrowserContext;
  page: Page;
  close: () => Promise<void>;
}> {
  signal?.throwIfAborted();
  const browser = await chromium.launch({ headless: true, timeout: 10_000 });
  const abort = () => { void browser.close().catch(() => {}); };
  signal?.addEventListener('abort', abort, { once: true });
  const close = async () => {
    signal?.removeEventListener('abort', abort);
    await browser.close().catch(() => {});
  };
  try {
    signal?.throwIfAborted();
    const context = await browser.newContext({
      serviceWorkers: 'block',
      acceptDownloads: false,
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    context.setDefaultTimeout(3_000);
    await context.routeWebSocket('**/*', socket => void socket.close().catch(() => {}));
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const matches = url.origin === target.origin && ['GET', 'HEAD'].includes(request.method())
        && (!request.isNavigationRequest() || url.href === target.href)
        && !request.redirectedFrom();
      if (!matches) {
        await route.abort('blockedbyclient');
        return;
      }
      try {
        const response = await route.fetch({ maxRedirects: 0, maxRetries: 0, timeout: 3500 });
        if (response.status() >= 300 && response.status() < 400) {
          await route.abort('blockedbyclient');
        } else {
          await route.fulfill({ response });
        }
        await response.dispose();
      } catch {
        await route.abort('failed').catch(() => {});
      }
    });
    const page = await context.newPage();
    return { browser, context, page, close };
  } catch (error) {
    await close();
    throw error;
  }
}
