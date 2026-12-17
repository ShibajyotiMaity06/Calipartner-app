export interface WorkerHeaders {
  get(name: string): string | null;
  forEach(callback: (value: string, key: string) => void): void;
}

export interface WorkerRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: WorkerHeaders;
}

export interface WorkerResponse {
  readonly status: number;
  readonly statusText: string;
  readonly headers: WorkerHeaders;
  readonly body?: unknown;
  text(): Promise<string>;
}

export interface AssetFetcher {
  fetch(request: WorkerRequest): Promise<WorkerResponse>;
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
  'discover',
  'settings',
  'companions',
  'fasting',
  'onboarding',
  'recipes',
  'shop',
  'avatar',
  'coach',
]);

const APP_PREFIX_ROUTE =
  /^\/(auth|squad|invite|referral|feed|profile|shop|avatar|notifications|onboarding|messages|dev|\(tabs\))\/.*/;

function headersToPairs(
  source: WorkerHeaders,
  extraHeaders?: Record<string, string>,
): [string, string][] {
  const map = new Map<string, [string, string]>();
  const setCookies: string[] = [];
  source.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') {
      setCookies.push(value);
    } else {
      map.set(key.toLowerCase(), [key, value]);
    }
  });
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      map.set(key.toLowerCase(), [key, value]);
    }
  }
  const pairs = Array.from(map.values());
  for (const cookie of setCookies) {
    pairs.push(['Set-Cookie', cookie]);
  }
  return pairs;
}

const securityHeaders = {
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  'Strict-Transport-Security': 'max-age=31536000',
};
function withSecurityHeaders(
  response: WorkerResponse,
  extraHeaders?: Record<string, string>,
  statusOverride?: number,
): WorkerResponse {
  const headers = headersToPairs(response.headers, {
    ...securityHeaders,
    ...extraHeaders,
  });
  return new Response(response.body as ConstructorParameters<typeof Response>[0], {
    status: statusOverride ?? response.status,
    statusText: response.statusText,
    headers,
  });
}

function redirect301(location: string): WorkerResponse {
  return new Response(null, {
    status: 301,
    headers: {
      Location: location,
      ...securityHeaders,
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
  request: WorkerRequest,
): Promise<WorkerResponse> {
  const target = new URL(pathname, url.origin);
  return env.ASSETS.fetch(
    new Request(target.toString(), {
      method: request.method,
      headers: headersToPairs(request.headers),
    }),
  );
}

export async function handleCloudflareRequest(
  request: WorkerRequest,
  env: CloudflareEnv,
): Promise<WorkerResponse> {
  const url = new URL(request.url);
  const { pathname } = url;

  // Keep OAuth callbacks and authenticated app routes on their original host.
  const publicPath = pathname
    .replace(/\.html$/, '')
    .replace(/\/$/, '')
    .slice(1);
  const canonicalPage = PUBLIC_PAGES.has(publicPath);
  if (
    (request.method === 'GET' || request.method === 'HEAD') &&
    !url.searchParams.has('code') &&
    !url.searchParams.has('error')
  ) {
    if (
      (url.hostname === 'calipartner.site' &&
        (canonicalPage || pathname === '/' || pathname === '/index.html')) ||
      (url.hostname === 'app.calipartner.site' && canonicalPage) ||
      (url.hostname === 'www.calipartner.site' && canonicalPage && pathname.endsWith('/'))
    ) {
      return redirect301(
        'https://www.calipartner.site/' + (canonicalPage ? publicPath : '') + url.search,
      );
    }
  }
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
  fetch(request: WorkerRequest, env: CloudflareEnv): Promise<WorkerResponse> {
    return handleCloudflareRequest(request, env);
  },
};
