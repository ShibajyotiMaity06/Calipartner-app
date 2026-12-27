import { afterEach, expect, it } from 'vitest';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {
  authReturnScript,
  buildPublicSite,
  renderPage,
  storeConfig,
} from '../../../scripts/build-public-site.mts';
import { pages } from '../../../scripts/site/pages';
import listing from '../../../scripts/site/store-listing.json';
import { handleCloudflareRequest } from '../../../scripts/cloudflare-worker.ts';
import { publicSite as copy } from '../i18n/publicSite';

let temp: string | undefined;
afterEach(async () => {
  if (temp) await rm(temp, { recursive: true, force: true });
  temp = undefined;
});

it('keeps store fields within official limits and copy within delivered capabilities', () => {
  for (const [text, limit] of [
    [listing.apple.name, 30],
    [listing.apple.subtitle, 30],
    [listing.apple.keywords, 100],
    [listing.apple.promotionalText, 170],
    [listing.google.name, 30],
    [listing.google.shortDescription, 80],
    [listing.description, 4000],
  ] as const)
    expect(
      Buffer.byteLength(text, 'utf8') <= limit || (limit !== 100 && [...text].length <= limit),
    ).toBe(true);
  expect(listing.apple.keywords).not.toContain(', ');
  expect(listing.description).toContain('monthly progress reviews');
  expect(listing.description).toContain('Personal tracking is free forever');
  expect(listing.description).not.toMatch(
    /150\+|weekly growth|300 photo|900|focus session|partner finder/i,
  );
});

it('renders meaningful crawlable pages with unique metadata and no invented ratings', () => {
  expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
  expect(new Set(pages.map((p) => p.description)).size).toBe(pages.length);
  for (const page of pages) {
    const html = renderPage(page);
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toContain(`${copy.origin}${page.path === '/' ? '/' : page.path}`);
    expect(html).toContain('summary_large_image');
    expect(html).toContain('maximum-scale=5');
    expect(html).not.toMatch(/aggregateRating|YOUR_APP_ID|REAL_VALUE/);
    const data = JSON.parse(
      html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1]!,
    );
    expect(data.some((v: { '@type': string }) => v['@type'] === 'Organization')).toBe(true);
    expect(data.some((v: { '@type': string }) => v['@type'] === 'SoftwareApplication')).toBe(
      ['/', '/about', '/download'].includes(page.path),
    );
    expect(data.some((v: { '@type': string }) => v['@type'] === 'MobileApplication')).toBe(
      ['/', '/about', '/download'].includes(page.path),
    );
  }
});

it('publishes the approved upfront terms without advertising a trial or monthly plan', () => {
  const html = renderPage(pages.find((page) => page.path === '/pricing')!);
  for (const price of [
    '\u20b91,499 for 1 year',
    '\u20b9999 for 6 months',
    '$56.99 for 1 year',
    '$36.99 for 6 months',
    '$20.99 for 3 months',
    '\u20b9599 for 3 months',
  ])
    expect(html).toContain(price);
  expect(html).toContain('Personal tracking is free forever.');
  expect(html).not.toContain('Plus');
  expect(html).not.toMatch(/cardless|free trial|\$4\.99 monthly|\$9\.99 monthly/i);
});

it('only publishes store links and banners with real configured availability', () => {
  const download = pages.find((p) => p.path === '/download')!;
  expect(renderPage(download)).not.toContain('apps.apple.com');
  expect(renderPage(download)).not.toContain('play.google.com');
  expect(storeConfig({ EXPO_PUBLIC_APPLE_APP_ID: 'YOUR_APP_ID' }).appleId).toBe('');
  const html = renderPage(download, {
    EXPO_PUBLIC_APPLE_APP_ID: '123456789',
    EXPO_PUBLIC_GOOGLE_PLAY_AVAILABLE: 'true',
  });
  expect(html).toContain('app-id=123456789');
  expect(html).toContain('id=app.calipartner.mobile');
});

it.each([
  ['?code=oauth-code', '', undefined, '/launch?code=oauth-code'],
  [
    '',
    '#access_token=example&refresh_token=example',
    undefined,
    '/launch#access_token=example&refresh_token=example',
  ],
  ['?error=access_denied', '', undefined, '/launch?error=access_denied'],
  ['?utm_source=search', '', undefined, undefined],
  ['?utm_source=search', '', 'www.calipartner.site', undefined],
  ['', '', 'app.calipartner.site', '/launch'],
  ['?tab=today', '', 'preview-123.workers.dev', '/launch?tab=today'],
  ['?tab=today', '', 'preview-123.pages.dev', '/launch?tab=today'],
])(
  'preserves OAuth returns while launching app hosts directly into the Expo shell: %s %s',
  (search, hash, hostname, expected) => {
    let target: string | undefined;
    vm.runInNewContext(authReturnScript, {
      URLSearchParams,
      location: {
        search,
        hash,
        hostname,
        replace: (value: string) => {
          target = value;
        },
      },
    });
    expect(target).toBe(expected);
  },
);

it('builds actual static HTML, a separate private app shell, sitemap and share image', async () => {
  temp = await mkdtemp(path.join(tmpdir(), 'calipartner-seo-'));
  await writeFile(
    path.join(temp, 'index.html'),
    '<html><head><title>Expo</title></head><body><script src="/bundle.js"></script></body></html>',
  );
  await writeFile(path.join(temp, 'manifest.json'), '{}');
  await buildPublicSite(temp, {});
  expect(await readFile(path.join(temp, 'app-shell.html'), 'utf8')).toContain('noindex,nofollow');
  expect(await readFile(path.join(temp, 'app-shell.html'), 'utf8')).toContain(
    'data-website-id="8e8f88b2-636c-458d-8a81-3b0819e5c26d"',
  );
  expect(await readFile(path.join(temp, 'app-shell.html'), 'utf8')).toContain('/bundle.js');
  expect(await readFile(path.join(temp, 'index.html'), 'utf8')).toContain('site-home');
  expect(await readFile(path.join(temp, 'index.html'), 'utf8')).toContain(
    'data-website-id="8e8f88b2-636c-458d-8a81-3b0819e5c26d"',
  );
  expect(await readFile(path.join(temp, 'about.html'), 'utf8')).toContain('site-home');
  expect(await readFile(path.join(temp, 'privacy.html'), 'utf8')).toContain(
    'AI processing and consent',
  );
  expect(await readFile(path.join(temp, 'delete-account.html'), 'utf8')).toContain(
    'mailto:shibajyoti.maity06@gmail.com',
  );
  const download = await readFile(path.join(temp, 'download.html'), 'utf8');
  expect(download).not.toMatch(/coming soon|apps\.apple\.com\/app|play\.google\.com\/store/i);
  const sitemap = await readFile(path.join(temp, 'sitemap.xml'), 'utf8');
  expect(sitemap.match(/<url>/g)).toHaveLength(9);
  expect(sitemap).not.toMatch(/launch|auth|404|today/);
  expect((await readFile(path.join(temp, 'social-card.png'))).length).toBeGreaterThan(1000);
  const robots = await readFile(path.join(temp, 'robots.txt'), 'utf8');
  expect(robots.match(/^Sitemap:.+$/gm)).toEqual([
    'Sitemap: https://www.calipartner.site/sitemap.xml',
  ]);
  expect(robots).toContain('User-agent: OAI-SearchBot');
  expect(robots).toContain('User-agent: ChatGPT-User');
  expect(await readFile(path.join(temp, 'b8f9a2e64c1d30587e9b0a2f4c6d8e1a.txt'), 'utf8')).toBe(
    'b8f9a2e64c1d30587e9b0a2f4c6d8e1a',
  );
  await buildPublicSite(temp, {});
  expect(await readFile(path.join(temp, 'app-shell.html'), 'utf8')).toContain('/bundle.js');

  const fakeAssets = {
    fetch: async (req: { url: string }) => {
      const { pathname } = new URL(req.url);
      if (
        pathname === '/index.html' ||
        pathname === '/app-shell.html' ||
        pathname === '/pricing.html' ||
        pathname === '/404.html' ||
        pathname === '/robots.txt'
      ) {
        return new Response(`asset:${pathname}`, { status: 200 });
      }
      return new Response('missing', { status: 404 });
    },
  };

  const alias = await handleCloudflareRequest(
    new Request('https://calipartner.site/features/?ref=friend'),
    { ASSETS: fakeAssets },
  );
  expect(alias.headers.get('Location')).toBe('https://www.calipartner.site/features?ref=friend');
  const homeRes = await handleCloudflareRequest(new Request('https://www.calipartner.site/'), {
    ASSETS: fakeAssets,
  });
  expect(await homeRes.text()).toBe('asset:/index.html');
  expect(homeRes.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
  expect(homeRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

  const appHostRes = await handleCloudflareRequest(new Request('https://app.calipartner.site/'), {
    ASSETS: fakeAssets,
  });
  expect(await appHostRes.text()).toBe('asset:/app-shell.html');
  expect(appHostRes.headers.get('Cache-Control')).toBe('no-store');
  expect(appHostRes.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  expect(appHostRes.headers.get('Strict-Transport-Security')).toBe('max-age=31536000');
  expect(appHostRes.headers.get('X-Frame-Options')).toBe('DENY');
  const chat = await handleCloudflareRequest(
    new Request('https://app.calipartner.site/messages/example'),
    { ASSETS: fakeAssets },
  );
  expect(await chat.text()).toBe('asset:/app-shell.html');
  expect(chat.headers.get('Cache-Control')).toBe('no-store');
  const appPaths = [
    '/discover?tab=squads',
    '/messages/demo',
    '/room',
    '/paywall',
    '/me',
    '/companions',
    '/settings',
    '/coach',
    '/today',
    '/progress',
  ];
  await Promise.all(
    Array.from({ length: 100 }, async (_, i) => {
      const path = appPaths[i % appPaths.length];
      const response = await handleCloudflareRequest(
        new Request('https://app.calipartner.site' + path),
        { ASSETS: fakeAssets },
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.text()).toBe('asset:/app-shell.html');
    }),
  );
  expect(appHostRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');

  const redirectRes = await handleCloudflareRequest(
    new Request('https://www.calipartner.site/pricing.html'),
    { ASSETS: fakeAssets },
  );
  expect(redirectRes.status).toBe(301);
  expect(redirectRes.headers.get('Location')).toBe('/pricing');

  const pricingRes = await handleCloudflareRequest(
    new Request('https://www.calipartner.site/pricing'),
    { ASSETS: fakeAssets },
  );
  expect(await pricingRes.text()).toBe('asset:/pricing.html');

  const spaRes = await handleCloudflareRequest(new Request('https://www.calipartner.site/today'), {
    ASSETS: fakeAssets,
  });
  expect(await spaRes.text()).toBe('asset:/app-shell.html');
  expect(spaRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');

  const notFoundRes = await handleCloudflareRequest(
    new Request('https://www.calipartner.site/does-not-exist'),
    { ASSETS: fakeAssets },
  );
  expect(notFoundRes.status).toBe(404);
  expect(await notFoundRes.text()).toBe('asset:/404.html');
}, 20000);
