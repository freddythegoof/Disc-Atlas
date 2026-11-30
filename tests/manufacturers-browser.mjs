import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir, readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assets = new URL('../dist/workers-public/', import.meta.url);
const catalog = JSON.parse(await readFile(new URL('data.json', assets), 'utf8'));
const expectedBrands = [...new Set(catalog.discs.map(disc => disc.brand))].sort();
const history = JSON.parse(await readFile(new URL('manufacturer-history.json', assets), 'utf8'));
for (const [brand, profile] of Object.entries(history)) {
  assert.ok(expectedBrands.includes(brand), `Unknown brand: ${brand}`);
  for (const era of profile.productionTimeline) {
    assert.ok(era.years?.trim() && era.producer?.trim() && era.source?.label?.trim(), brand);
    assert.equal(new URL(era.source.url).protocol, 'https:');
  }
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
const server = createServer(async (request, response) => {
  const {pathname} = new URL(request.url, 'http://localhost');
  const filename = pathname === '/' ? 'index.html' : pathname.slice(1);
  try {
    const contents = await readFile(new URL(filename, assets));
    response.writeHead(200, {'Content-Type': mimeTypes[path.extname(filename)] || 'application/octet-stream'});
    response.end(contents);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const index = `${base}/manufacturers.html`;
  const getBrand = brand => `${index}?${new URLSearchParams({brand})}`;
  const sparseBrand = 'DiscPro ';
  await page.goto(base);
  await page.locator('#listTab').click();
  await page.getByRole('link', {name: 'Manufacturers', exact: true}).click();
  const rows = page.locator('#manufacturer-index [data-brand]');
  await rows.first().waitFor();
  const actualBrands = await rows.evaluateAll(entries => entries.map(entry => entry.dataset.brand).sort());
  assert.deepEqual(actualBrands, expectedBrands);
  console.log(`PASS: ${expectedBrands.length} exact brand keys appear once in the index.`);

  await page.getByRole('link', {name: 'Discmania', exact: true}).click();
  await page.getByRole('heading', {name: 'Discmania', exact: true, level: 1}).waitFor();
  assert.deepEqual(
    await page.locator('.manufacturer-era time').allTextContents(),
    ['2006–2020', '2019–2021 (documented)', '2019', '2021–present'],
  );
  assert.ok(await page.getByRole('link', {name: 'Innova', exact: true}).isVisible());
  await page.goto(getBrand('Innova'));
  await page.getByRole('link', {name: 'Discmania', exact: true}).waitFor();
  console.log('PASS: sourced eras are ordered and manufacturer links work in both directions.');

  await page.goto(getBrand(sparseBrand));
  await page.getByText('Production history not yet documented.', {exact: true}).waitFor();
  await page.getByRole('link', {name: 'Browse discs in Directory'}).click();
  await page.waitForFunction(brand =>
    document.body.dataset.view === 'list' && selectedBrands.has(brand) && filtered.length > 0 &&
    filtered.every(disc => disc.brand === brand), sparseBrand);
  console.log('PASS: sparse profile links to the existing Directory using the exact brand key.');

  const captures = process.env.MANUFACTURER_CAPTURE_DIR;
  if (captures) await mkdir(captures, {recursive: true});
  for (const [size, viewport] of [['desktop', {width: 1440, height: 960}], ['phone', {width: 390, height: 844}]]) {
    await page.setViewportSize(viewport);
    for (const [name, url] of [['index', index], ['discmania', getBrand('Discmania')], ['sparse', getBrand(sparseBrand)]]) {
      await page.goto(url);
      await page.locator('#manufacturer-content[data-loaded]').waitFor();
      await page.locator('h1').waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      if (captures) await page.screenshot({path: path.join(captures, `${name}-${size}.png`), fullPage: name !== 'index'});
    }
  }
  console.log('PASS: index and profiles have visible headings and fit desktop and phone viewports.');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
