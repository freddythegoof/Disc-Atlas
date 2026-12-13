import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve as resolvePath} from 'node:path';
import test from 'node:test';
import {
  ORIGIN, buildCatalog, createDiscPages, flightPath, renderBrand, renderDisc, renderIndex, renderSitemap,
  resolve, sitemapUrls, slugify,
} from '../workers/disc-pages.mjs';
import worker from '../workers/public.mjs';

const text = readFileSync(new URL('../public/data.json', import.meta.url), 'utf8');
const data = JSON.parse(text);
const catalog = buildCatalog(data);
const head = (html) => html.split('</head>')[0];
const titleOf = (html) => head(html).match(/<title>([^<]*)<\/title>/)[1];
const canonicalOf = (html) => head(html).match(/<link rel="canonical" href="([^"]+)">/)?.[1];
const ldOf = (html) => [...html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)].map((m) => JSON.parse(m[1]));
const unescape = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const pages = createDiscPages({loadData: async () => text});
const get = (path, init) => pages.fetch(new Request(ORIGIN + path, init), {});

test('slugs are lowercase words and keep +/- molds apart', () => {
  assert.equal(slugify('Berg X'), 'berg-x');
  assert.equal(slugify('Burl+'), 'burl-plus');
  assert.equal(slugify('Burl-'), 'burl-minus');
  assert.equal(slugify('D Model US++'), 'd-model-us-plus-plus');
  assert.equal(slugify('Løft Discs'), 'loft-discs');
  assert.equal(slugify('Disctroyer OÜ'), 'disctroyer-ou');
  assert.equal(slugify('Fú Sāng'), 'fu-sang');
  // No catalog name may lose a letter to a dropped non-ASCII character.
  for (const d of data.discs) for (const name of [d.brand, d.name, d.catalogName]) {
    if (name && !/[　-鿿＀-￯]/.test(name)) assert.ok(slugify(name).replace(/-/g, '').length >= name.replace(/[^\p{L}\p{N}]/gu, '').length, name);
  }
  assert.equal(slugify('Wham-O, Inc.'), 'wham-o-inc');
  assert.equal(slugify('Mid-Range'), 'mid-range');
});

test('every record gets one unique canonical page and every sitemap URL is a page', () => {
  assert.equal(catalog.records.size, data.discs.length);
  const paths = new Set([...catalog.records.values()].map((r) => r.path));
  assert.equal(paths.size, data.discs.length);
  const urls = sitemapUrls(catalog);
  assert.equal(urls.length, 1 + catalog.brands.size + data.discs.length);
  assert.equal(new Set(urls).size, urls.length);
  for (const path of urls) {
    assert.match(path, /^\/discs(\/[a-z0-9-]+){0,2}$/, path);
    assert.notEqual(resolve(catalog, path).kind, 'redirect', path);
    assert.notEqual(resolve(catalog, path).kind, 'missing', path);
  }
  const xml = renderSitemap(catalog);
  assert.equal([...xml.matchAll(/<loc>/g)].length, urls.length);
  assert.ok(xml.includes(`<loc>${ORIGIN}/discs/kastaplast/berg</loc>`));
});

test('Kastaplast Berg renders its title, canonical and structured flight numbers and specs', () => {
  const record = catalog.byPath.get('/discs/kastaplast/berg');
  assert.ok(record);
  const html = renderDisc(catalog, record);
  assert.equal(titleOf(html), 'Kastaplast Berg flight numbers: 1 / 1 / 0 / 2 | Disc Atlas');
  assert.equal(canonicalOf(html), `${ORIGIN}/discs/kastaplast/berg`);
  assert.match(head(html), /<meta name="description" content="Kastaplast Berg flight numbers: 1 \/ 1 \/ 0 \/ 2 \(speed, glide, turn, fade\)\. Overstable putter\. PDGA approved Mar 27, 2015\./);
  assert.match(head(html), /<meta property="og:url" content="https:\/\/discatlas\.net\/discs\/kastaplast\/berg">/);
  assert.equal([...html.matchAll(/<h1[ >]/g)].length, 1);
  assert.match(html, /<h1>Kastaplast Berg<\/h1>/);
  assert.match(html, /illustrative, not measured/);
  assert.match(html, /<path class="disc-flight-route" d="M125 155 C125 125 125 65 125 49 S116 27 101 19"\/>/);
  assert.match(html, /href="\/\?disc=683fcbcd529c" rel="nofollow">Open in Atlas/);
  assert.match(html, /href="\/discs\/kastaplast">All \d+ Kastaplast discs/);
  assert.match(html, /Similar flights/);
  assert.doesNotMatch(html, /noindex/);
  const [ld] = ldOf(html);
  assert.equal(ld['@context'], 'https://schema.org');
  const page = ld['@graph'].find((n) => n['@type'] === 'WebPage');
  assert.ok(page, 'the disc page emits WebPage structured data');
  assert.equal(page.name, 'Kastaplast Berg');
  assert.equal(page.url, `${ORIGIN}/discs/kastaplast/berg`);
  assert.match(page.description, /Kastaplast Berg flight numbers: 1 \/ 1 \/ 0 \/ 2/);
  assert.ok(page.mentions.every((p) => p['@type'] === 'PropertyValue'));
  const props = Object.fromEntries(page.mentions.map((p) => [p.name, p.value]));
  assert.equal(props.Brand, 'Kastaplast');
  assert.equal(props['Disc type'], 'Disc golf putter');
  assert.deepEqual([props.Speed, props.Glide, props.Turn, props.Fade], [1, 1, 0, 2]);
  assert.equal(props.Stability, 'Overstable');
  assert.equal(props['PDGA certification'], '15-35');
  assert.equal(props['PDGA approval date'], '2015-03-27');
  assert.deepEqual(page.mentions.find((p) => p.name === 'Diameter'),
    {'@type': 'PropertyValue', name: 'Diameter', value: 21.1, unitCode: 'CMT'});
  assert.deepEqual(page.mentions.find((p) => p.name === 'Max weight'),
    {'@type': 'PropertyValue', name: 'Max weight', value: 175.1, unitCode: 'GRM'});
  assert.deepEqual(ld['@graph'].find((n) => n['@type'] === 'BreadcrumbList').itemListElement.map((i) => i.name), ['Disc Atlas', 'Discs', 'Kastaplast', 'Berg']);
});

test('the flight sketch matches the atlas detail panel at RHBH and full power', () => {
  // public/app.js path() with hand RHBH, power 100.
  const atlas = (d) => { const t = -d.turn * 12, f = d.fade * 12, end = 125 + (t * 0.55 - f); return `M125 155 C125 125 ${125 + t} 65 ${125 + t * 0.65} 49 S${end + 15} 27 ${end} 19`; };
  for (const d of data.discs.filter((x) => x.speed != null && Number.isInteger(x.turn) && Number.isInteger(x.fade)).slice(0, 50)) {
    assert.equal(flightPath(d), atlas(d).replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n) * 100) / 100)));
  }
});

test('every disc page is unique, self-canonical and free of Product, ratings, reviews and offers markup', () => {
  const titles = new Set(), descriptions = new Set();
  for (const record of catalog.records.values()) {
    const html = renderDisc(catalog, record);
    const title = titleOf(html), description = head(html).match(/<meta name="description" content="([^"]*)">/)[1];
    assert.ok(!titles.has(title), `duplicate title ${title}`);
    titles.add(title); descriptions.add(description);
    assert.equal(canonicalOf(html), ORIGIN + record.path);
    assert.ok(unescape(description).length <= 160, `${record.path} description is ${description.length} chars`);
    const ld = ldOf(html);
    assert.equal(ld.length, 1);
    assert.doesNotMatch(JSON.stringify(ld), /"@type":(?:"Product"|\[[^\]]*"Product")/, record.path);
    assert.doesNotMatch(JSON.stringify(ld), /aggregateRating|"review|ratingValue|"offers"/i, record.path);
    const page = ld[0]['@graph'].find((n) => n['@type'] === 'WebPage');
    assert.equal(page?.url, ORIGIN + record.path, record.path);
    assert.ok(ld[0]['@graph'].some((n) => n['@type'] === 'BreadcrumbList'), record.path);
    if (record.disc.speed == null) {
      assert.match(title, /: PDGA approval and specs \| Disc Atlas$/);
      assert.doesNotMatch(html, /disc-flight-route/);
      assert.ok(!page.mentions.some((p) => ['Speed', 'Glide', 'Turn', 'Fade', 'Stability'].includes(p.name)), record.path);
    } else {
      assert.match(title, / flight numbers: -?[\d.]+ \/ -?[\d.]+ \/ -?[\d.]+ \/ -?[\d.]+ \| Disc Atlas$/);
      assert.match(html, /illustrative, not measured/);
    }
  }
  assert.equal(titles.size, catalog.records.size);
  assert.equal(descriptions.size, catalog.records.size);
});

test('brand and directory pages link to every mold and brand', () => {
  const brand = catalog.brands.get('kastaplast');
  const html = renderBrand(catalog, brand);
  assert.match(titleOf(html), /^Kastaplast discs: flight numbers for \d+ molds \| Disc Atlas$/);
  assert.equal(canonicalOf(html), `${ORIGIN}/discs/kastaplast`);
  for (const r of brand.discs) assert.ok(html.includes(`href="${r.path}"`), r.path);
  const index = renderIndex(catalog);
  assert.equal(titleOf(index), `Disc golf flight numbers by brand: ${catalog.brands.size} manufacturers | Disc Atlas`);
  assert.equal(canonicalOf(index), `${ORIGIN}/discs`);
  for (const b of catalog.brands.values()) assert.ok(index.includes(`href="${b.path}"`), b.path);
  const titles = new Set([...catalog.brands.values()].map((b) => titleOf(renderBrand(catalog, b))));
  assert.equal(titles.size, catalog.brands.size);
});

test('old and alternate URLs resolve to one canonical page', () => {
  const cases = {
    '/disc/683fcbcd529c': '/discs/kastaplast/berg',
    '/discs/683fcbcd529c': '/discs/kastaplast/berg',
    '/discs/Kastaplast/Berg': '/discs/kastaplast/berg',
    '/discs/kastaplast/berg/': '/discs/kastaplast/berg',
    '/discs/kastaplast/Berg%20X': '/discs/kastaplast/berg-x',
    '/discs/innova-champion-discs': '/discs/innova',
    '/discs/innova-champion-discs/destroyer': '/discs/innova/destroyer',
    '/discs/': '/discs',
    '/disc': '/discs',
  };
  for (const [from, to] of Object.entries(cases)) assert.deepEqual(resolve(catalog, from), {kind: 'redirect', location: to}, from);
  // A PDGA record name that differs from the atlas name redirects to the atlas-name page.
  const renamed = [...catalog.records.values()].find((r) => r.disc.catalogName && slugify(r.disc.catalogName) !== slugify(r.disc.name) && r.slug === slugify(r.disc.catalogName));
  assert.deepEqual(resolve(catalog, `${renamed.brand.path}/${slugify(renamed.disc.name)}`), {kind: 'redirect', location: renamed.path});
  // Retired IDs follow meta.idAliases.
  for (const [oldId, newId] of Object.entries(data.meta.idAliases || {})) assert.equal(resolve(catalog, `/disc/${oldId}`).location, catalog.byId.get(newId).path);
  assert.equal(resolve(catalog, '/discs/kastaplast/not-a-disc').kind, 'missing');
});

test('the handler sends cacheable HTML, 301s, 304s, HEAD, 404s and sitemaps', async () => {
  const page = await get('/discs/kastaplast/berg');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('Content-Type'), 'text/html; charset=utf-8');
  assert.match(page.headers.get('Cache-Control'), /^public, max-age=\d+/);
  assert.equal(page.headers.get('X-Robots-Tag'), null);
  assert.equal(page.headers.get('Strict-Transport-Security'), 'max-age=31536000');
  assert.equal(page.headers.get('X-Frame-Options'), 'DENY');
  const tag = page.headers.get('ETag');
  assert.match(tag, /^W\/"[0-9a-f]{16}-/);
  assert.match(await page.text(), /<h1>Kastaplast Berg<\/h1>/);
  assert.equal((await get('/discs/kastaplast/berg', {headers: {'If-None-Match': tag}})).status, 304);
  const headOnly = await get('/discs/kastaplast', {method: 'HEAD'});
  assert.equal(headOnly.status, 200);
  assert.equal(await headOnly.text(), '');
  const moved = await get('/disc/683fcbcd529c');
  assert.equal(moved.status, 301);
  assert.equal(moved.headers.get('Location'), `${ORIGIN}/discs/kastaplast/berg`);
  const missing = await get('/discs/kastaplast/not-a-disc');
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('X-Robots-Tag'), 'noindex');
  assert.match(await missing.text(), /<meta name="robots" content="noindex">/);
  assert.equal((await get('/discs', {method: 'POST'})).status, 405);
  const sitemap = await get('/sitemap-discs.xml');
  assert.equal(sitemap.headers.get('Content-Type'), 'application/xml; charset=utf-8');
  assert.equal([...(await sitemap.text()).matchAll(/<url>/g)].length, sitemapUrls(catalog).length);
  const unavailable = await createDiscPages({loadData: async () => { throw new Error('down'); }}).fetch(new Request(`${ORIGIN}/discs`), {});
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('Cache-Control'), 'no-store');
});

test('the public Worker routes disc paths without touching other routes', async () => {
  // No ASSETS binding here: disc pages report the catalog unavailable, other paths keep their behavior.
  assert.equal((await worker.fetch(new Request(`${ORIGIN}/discs/kastaplast/berg`))).status, 503);
  assert.equal((await worker.fetch(new Request(`${ORIGIN}/missing`))).status, 404);
  const www = await worker.fetch(new Request('https://www.discatlas.net/discs/kastaplast/berg'));
  assert.equal(www.status, 301);
  assert.equal(www.headers.get('Location'), `${ORIGIN}/discs/kastaplast/berg`);
});

const built = new URL('../dist/workers-public/', import.meta.url);
test('the built Worker serves disc pages from the packaged data.json', {skip: !existsSync(new URL('data.json', built)) && 'run node scripts/build-workers.mjs first'}, async () => {
  assert.equal(readFileSync(new URL('data.json', built), 'utf8'), text, 'the build packages data.json unchanged');
  assert.ok(existsSync(new URL('discs.css', built)));
  const require = createRequire(import.meta.url);
  const wranglerRequire = createRequire(require.resolve('wrangler/package.json'));
  const {build} = wranglerRequire('esbuild');
  const {Miniflare} = wranglerRequire('miniflare');
  const config = JSON.parse(readFileSync(new URL('../wrangler.public.jsonc', import.meta.url), 'utf8'));
  const bundle = await build({entryPoints: [config.main], bundle: true, format: 'esm', write: false, external: ['cloudflare:*']});
  const runtime = new Miniflare({
    compatibilityDate: config.compatibility_date,
    modulesRoot: process.cwd(),
    modules: [{type: 'ESModule', path: resolvePath(config.main), contents: bundle.outputFiles[0].text}],
    assets: {directory: config.assets.directory, binding: config.assets.binding, routerConfig: {has_user_worker: true, invoke_user_worker_ahead_of_assets: config.assets.run_worker_first}},
  });
  try {
    const host = 'https://discatlas.net';
    const berg = await runtime.dispatchFetch(`${host}/discs/kastaplast/berg`);
    assert.equal(berg.status, 200);
    const html = await berg.text();
    assert.equal(titleOf(html), 'Kastaplast Berg flight numbers: 1 / 1 / 0 / 2 | Disc Atlas');
    assert.equal(canonicalOf(html), `${ORIGIN}/discs/kastaplast/berg`);
    for (const path of ['/discs', '/discs/kastaplast', '/sitemap-discs.xml', '/discs.css', '/data.json']) {
      const response = await runtime.dispatchFetch(host + path);
      assert.equal(response.status, 200, path);
      await response.arrayBuffer();
    }
    const moved = await runtime.dispatchFetch(`${host}/disc/683fcbcd529c`, {redirect: 'manual'});
    assert.equal(moved.status, 301);
    assert.equal(moved.headers.get('Location'), `${host}/discs/kastaplast/berg`);
    await moved.arrayBuffer();
  } finally {
    await runtime.dispose();
  }
});
