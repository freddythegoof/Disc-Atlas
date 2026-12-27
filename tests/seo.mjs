import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {buildCatalog, sitemapUrls} from '../workers/disc-pages.mjs';

const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve('wrangler/package.json'));
const {build} = wranglerRequire('esbuild');
const {Miniflare} = wranglerRequire('miniflare');

const output = new URL('../dist/workers-public/', import.meta.url);
const read = (name) => readFileSync(new URL(name, output), 'utf8');
const origin = 'https://discatlas.net';
const publicPages = {
  '/': 'index.html',
  '/about': 'about.html',
  '/privacy': 'privacy.html',
  '/terms': 'terms.html',
  '/catalog': 'catalog.html',
};
const discCatalog = buildCatalog(JSON.parse(read('data.json')));
// Worker-rendered pages that must stay indexable: the directory, one brand and one disc.
const discPages = ['/discs', '/discs/kastaplast', '/discs/kastaplast/berg'];

test('each public page has unique metadata and canonicals to the apex', () => {
  const titles = new Set();
  const descriptions = new Set();
  for (const [path, file] of Object.entries(publicPages)) {
    const head = read(file).split('</head>')[0];
    const title = head.match(/<title>([^<]+)<\/title>/g);
    const description = head.match(/<meta name="description" content="[^\"]+">/g);
    assert.equal(title?.length, 1, file);
    assert.equal(description?.length, 1, file);
    titles.add(title[0]);
    descriptions.add(description[0]);
    assert.doesNotMatch(head, /noindex/i, file);
    assert.ok(head.includes(`<link rel="canonical" href="${origin}${path}">`), file);
    assert.ok(head.includes(`<meta property="og:url" content="${origin}${path}">`), file);
    assert.match(head, /<meta property="og:title" content="[^\"]+">/);
    assert.equal((head.match(/<meta property="og:site_name" content="Disc Atlas">/g) ?? []).length, 1, file);
    assert.match(head, /<link rel="icon" type="image\/svg\+xml" sizes="any" href="\/favicon\.svg\?v=navy-mark">/);
    assert.match(head, /<link rel="icon" type="image\/png" sizes="96x96" href="\/favicon-96\.png">/);
    assert.match(head, /<meta property="og:description" content="[^\"]+">/);
    const [, shareImage] = head.match(/<meta property="og:image" content="https:\/\/discatlas\.net\/([^\"]+)">/);
    assert.ok(readFileSync(new URL(shareImage, output)).length > 0);
    assert.match(head, /<meta name="twitter:card" content="summary">/);
  }
  assert.equal(titles.size, 5);
  assert.equal(descriptions.size, 5);
  const [, structuredData] = read('index.html').match(/<script type="application\/ld\+json">([^<]+)<\/script>/);
  assert.deepEqual(JSON.parse(structuredData)['@graph'].map((entity) => entity['@type']), ['WebSite', 'Organization']);
});

test('the sitemap lists public pages and disc pages, and robots excludes private paths and Bag queries', () => {
  const urls = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);
  const discUrls = sitemapUrls(discCatalog).map((path) => origin + path);
  assert.ok(discUrls.length > 1000, `${discUrls.length} disc URLs`);
  assert.deepEqual(urls.sort(), [...Object.keys(publicPages).map((path) => origin + path), ...discUrls].sort());
  assert.equal(new Set(urls).size, urls.length);
  for (const url of urls) assert.ok(url.startsWith(`${origin}/`), url);
  const robots = read('robots.txt').trim().split(/\r?\n/);
  assert.ok(robots.includes(`Sitemap: ${origin}/sitemap.xml`));
  assert.ok(robots.includes(`Sitemap: ${origin}/sitemap-discs.xml`));
  assert.ok(robots.includes('Allow: /'));
  assert.ok(!robots.includes('Disallow: /'));
  for (const path of ['/api/', '/auth/', '/signin', '/profile', '/account-settings', '/account-page', '/*?bag=1', '/*?*&bag=1']) {
    assert.ok(robots.includes(`Disallow: ${path}`), path);
  }
  assert.match(read('account-page.html').split('</head>')[0], /noindex/);
});

test('the catalog starts on Directory and the home page links to it', () => {
  const catalog = read('catalog.html');
  assert.match(catalog, /<body data-view="list">/);
  assert.match(catalog, /<button id="listTab" class="active">Directory/);
  assert.match(catalog, /<div id="mapWrap" hidden>/);
  assert.match(catalog, /<div id="directory">/);
  assert.match(read('index.html'), /<body data-view="map">/);
  assert.match(read('index.html'), /href="\/catalog"/);
});

test('the public legal page title and footer links use approved wording', () => {
  assert.match(read('privacy.html'), /<title>Privacy notice — Disc Atlas<\/title>/);
  for (const file of ['index.html', 'about.html']) {
    assert.match(read(file), /href="\/terms\.html">Terms<\/a>/, file);
  }
});

async function startWorker() {
  const config = JSON.parse(readFileSync('wrangler.public.jsonc', 'utf8'));
  const bundle = await build({entryPoints: [config.main], bundle: true, format: 'esm', write: false, external: ['cloudflare:*']});
  return new Miniflare({
    compatibilityDate: config.compatibility_date,
    modulesRoot: process.cwd(),
    modules: [{type: 'ESModule', path: resolve(config.main), contents: bundle.outputFiles[0].text}],
    assets: {
      directory: config.assets.directory,
      binding: config.assets.binding,
      routerConfig: {has_user_worker: true, invoke_user_worker_ahead_of_assets: config.assets.run_worker_first},
    },
  });
}

test('the raw HTML of the home page and Directory links to /discs and to real Featured disc pages', async () => {
  const ranking = {window: {}};
  runInNewContext(readFileSync('public/featured.js', 'utf8'), ranking);
  const featured = ranking.window.DiscAtlasFeatured.slice(0, 12).map(({id}) => discCatalog.records.get(id).path);
  const runtime = await startWorker();
  try {
    for (const page of ['/', '/catalog']) {
      const html = await (await runtime.dispatchFetch(origin + page)).text();
      const [, section] = html.match(/<section id="discPageLinks"[^>]*>(.*?)<\/section>/s);
      const links = [...section.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>(.*?)<\/a>/g)];
      assert.deepEqual(links.map(([, href]) => href), [...featured, '/discs'], page);
      for (const [link, href, text] of links) {
        assert.doesNotMatch(link, /nofollow/, `${page} ${href}`);
        assert.ok(text.replace(/<[^>]+>/g, '').trim(), `${page} ${href} has link text`);
        const response = await runtime.dispatchFetch(origin + href, {redirect: 'manual'});
        assert.equal(response.status, 200, `${page} ${href}`);
        assert.ok((await response.text()).includes(`<link rel="canonical" href="${origin}${href}">`), `${page} ${href}`);
      }
    }
  } finally {
    await runtime.dispose();
  }
});

test('the built Worker serves public metadata and noindexes account and Bag views on both hosts', async () => {
  const runtime = await startWorker();
  try {
    for (const host of ['discatlas.net', 'disc-atlas-public.example.workers.dev']) {
      for (const path of ['/signin', '/profile', '/account-settings', '/account-page', '/?bag=1', '/catalog?from=home&bag=1']) {
        const response = await runtime.dispatchFetch(`https://${host}${path}`);
        assert.equal(response.status, 200, `${host}${path}`);
        assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow', `${host}${path}`);
        await response.text();
      }
      for (const path of [...Object.keys(publicPages), ...discPages]) {
        const response = await runtime.dispatchFetch(`https://${host}${path}`);
        assert.equal(response.status, 200, `${host}${path}`);
        assert.equal(response.headers.get('X-Robots-Tag'), null, `${host}${path}`);
        const html = await response.text();
        assert.ok(html.includes(`<link rel="canonical" href="${origin}${path}">`), `${host}${path}`);
        assert.doesNotMatch(html.split('</head>')[0], /noindex/i, `${host}${path}`);
      }
      for (const file of ['robots.txt', 'sitemap.xml']) {
        const response = await runtime.dispatchFetch(`https://${host}/${file}`);
        assert.equal(response.status, 200, `${host}/${file}`);
        assert.equal(await response.text(), read(file));
      }
      const discSitemap = await runtime.dispatchFetch(`https://${host}/sitemap-discs.xml`);
      assert.equal(discSitemap.status, 200, `${host}/sitemap-discs.xml`);
      const discLocs = [...(await discSitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);
      assert.deepEqual(discLocs, sitemapUrls(discCatalog).map((path) => origin + path));
    }
  } finally {
    await runtime.dispose();
  }
});
