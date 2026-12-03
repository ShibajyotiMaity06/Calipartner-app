export interface AssetFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface CloudflareEnv {
  ASSETS: AssetFetcher;
}

const PUBLIC_PAGES = new Set([
  'about',
  'features',
  'pricing',
  'download',
  'privacy',
  'terms',
  'support',
  'delete-account',
]);

const APP_SINGLE_ROUTES = new Set([
  'launch',
  'welcome',
  'founders',
  'weekly-plan',
  'wallet',
  'pair-start',
  'plan-review',
  'paywall',
  'today',
  'room',
  'progress',
  'me',
  'log',
  'chat',
  'feed',
  'friends',
  'fasting',
  'onboarding',
  'recipes',
  'shop',
  'avatar',
  'coach',
]);

const APP_PREFIX_ROUTE =
  /^\/(auth|squad|invite|referral|feed|profile|shop|avatar|notifications|onboarding|dev|\(tabs\))\/.*/;

function withSecurityHeaders(
  response: Response,
  extraHeaders?: Record<string, string>,
  statusOverride?: number,
): Response {
  const headers = new Headers(response.headers);
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('X-Content-Type-Options', 'nosniff');
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers.set(key, value);
    }
  }
  return new Response(response.body as ConstructorParameters<typeof Response>[0], {
    status: statusOverride ?? response.status,
    statusText: response.statusText,
    headers,
  });
}

function redirect301(location: string): Response {
  return new Response(null, {
    status: 301,
    headers: {
      Location: location,
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function isAppHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'app.calipartner.site' || host.endsWith('.workers.dev') || host.endsWith('.pages.dev')
  );
}

async function fetchAsset(
  env: CloudflareEnv,
  url: URL,
  pathname: string,
  request: Request,
): Promise<Response> {
  const target = new URL(pathname, url.origin);
  return env.ASSETS.fetch(
    new Request(target.toString(), { method: request.method, headers: request.headers }),
  );
}

export async function handleCloudflareRequest(
  request: Request,
  env: CloudflareEnv,
): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;

  if (pathname === '/index.html') {
    return redirect301('/');
  }

  const htmlMatch =
    /^\/(about|features|pricing|download|privacy|terms|support|delete-account)\.html$/.exec(
      pathname,
    );
  if (htmlMatch) {
    return redirect301(`/${htmlMatch[1]}`);
  }

  if (pathname === '/') {
    if (isAppHost(url.hostname)) {
      const appShell = await fetchAsset(env, url, '/app-shell.html', request);
      return withSecurityHeaders(appShell, {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      });
    }
    const home = await fetchAsset(env, url, '/index.html', request);
    return withSecurityHeaders(home);
  }

  const trimmed = pathname.replace(/\/$/, '').slice(1);
  if (PUBLIC_PAGES.has(trimmed)) {
    const page = await fetchAsset(env, url, `/${trimmed}.html`, request);
    return withSecurityHeaders(page);
  }

  const assetResponse = await env.ASSETS.fetch(request);
  if (assetResponse.status !== 404) {
    return withSecurityHeaders(assetResponse);
  }

  if (APP_SINGLE_ROUTES.has(trimmed) || APP_PREFIX_ROUTE.test(pathname)) {
    const appShell = await fetchAsset(env, url, '/app-shell.html', request);
    return withSecurityHeaders(appShell, {
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    });
  }

  const notFound = await fetchAsset(env, url, '/404.html', request);
  return withSecurityHeaders(notFound, undefined, 404);
}

export default {
  fetch(request: Request, env: CloudflareEnv): Promise<Response> {
    return handleCloudflareRequest(request, env);
  },
};
