import {cpSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import './check-catalog-rights.mjs';
import {buildCatalog, displayName, sitemapEntries} from '../workers/disc-pages.mjs';

// Package only public assets and the atlas entry, never environment or server files.
const output = new URL('../dist/workers-public/', import.meta.url);
rmSync(output, {recursive: true, force: true});
mkdirSync(output, {recursive: true});
cpSync(new URL('../public/', import.meta.url), output, {recursive: true});

const origin = 'https://discatlas.net';
const siteName = 'Disc Atlas';
const escapeHtml = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const discCatalog = buildCatalog(JSON.parse(readFileSync(new URL('../public/data.json', import.meta.url), 'utf8')));
// Plain links into the disc pages for / and /catalog: the first discs of the Directory's Featured order
// (public/featured.js, an editorial list) and the /discs index. Added here, not in web/index.html, because
// only this Worker serves /discs. A featured ID without a disc page stops the build.
const FEATURED_LINKS = 12;
const ranking = {window: {}};
runInNewContext(readFileSync(new URL('../public/featured.js', import.meta.url), 'utf8'), ranking);
const discLinks = ranking.window.DiscAtlasFeatured.slice(0, FEATURED_LINKS).map(({id, name}) => {
 const record = discCatalog.records.get(id);
 if (!record) throw new Error(`Featured disc ${name} (${id}) has no disc page`);
 return `<li><a href="${record.path}">${escapeHtml(displayName(record.disc))} <small>${escapeHtml(record.disc.brand)}</small></a></li>`;
}).join('');
const footer = '<footer><span>DISC ATLAS';
const source = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
if (source.split(footer).length !== 2) throw new Error('web/index.html needs exactly one page footer to place the disc page links before');
const atlas = source.replace(footer, `<section id="discPageLinks" class="disc-page-links" aria-labelledby="discPageLinksTitle"><h2 id="discPageLinksTitle">Featured discs</h2><ul>${discLinks}</ul><a class="disc-page-index" href="/discs">All discs by manufacturer</a></section>${footer}`);
const catalog = atlas
 .replace('<body data-view="map">', '<body data-view="list">')
 .replace('<button id="mapTab" class="active">', '<button id="mapTab">')
 .replace('<button id="listTab">', '<button id="listTab" class="active">')
 .replace('<h2 id="viewTitle">Find your line.</h2>', '<h2 id="viewTitle">Every mold. Every maker.</h2>')
 .replace('<div id="mapWrap">', '<div id="mapWrap" hidden>')
 .replace('<div id="directory" hidden>', '<div id="directory">');
const pages = [
 {path: '/', file: 'index.html', title: 'Disc Atlas — Explore disc golf flights', description: 'Explore PDGA-approved discs in an interactive flight atlas. Compare flight numbers, stability, and illustrative flight paths.', html: atlas.replace('<a href="/about.html">About</a>', '<a href="/about.html">About</a> · <a href="/catalog">Disc Directory</a>')},
 {path: '/about', file: 'about.html', title: 'About Disc Atlas', description: 'Learn how Disc Atlas brings together disc approvals, flight ratings, and original artwork in an interactive flight map.'},
 {path: '/privacy', file: 'privacy.html', title: 'Privacy notice — Disc Atlas', description: 'Learn how Disc Atlas handles account information, saved bags, disc requests, and Atlas Coach usage.'},
 {path: '/terms', file: 'terms.html', title: 'Terms of service — Disc Atlas', description: 'Read the terms for using Disc Atlas, its interactive flight map, and its account features.'},
 {path: '/catalog', file: 'catalog.html', title: 'Disc golf disc directory — Disc Atlas', description: 'Browse the Disc Atlas directory of PDGA-approved discs. Search by disc or manufacturer and compare flight ratings.', html: catalog},
];
for (const {path, file, title, description, html} of pages) {
 const canonical = origin + path;
 const meta = [
  `<title>${escapeHtml(title)}</title>`,
  `<meta name="description" content="${escapeHtml(description)}">`,
  `<link rel="canonical" href="${canonical}">`,
  `<meta property="og:title" content="${escapeHtml(title)}">`,
  `<meta property="og:site_name" content="${siteName}">`,
  `<meta property="og:description" content="${escapeHtml(description)}">`,
  `<meta property="og:url" content="${canonical}">`,
  `<meta property="og:image" content="${origin}/art/disc-base.png">`,
  '<meta property="og:type" content="website">',
  '<meta name="twitter:card" content="summary">',
 ];
 if (path === '/') {
  const site = {
   '@context': 'https://schema.org',
   '@graph': ['WebSite', 'Organization'].map((type) => ({'@type': type, name: siteName, url: canonical})),
  };
  meta.push(`<script type="application/ld+json">${JSON.stringify(site)}</script>`);
 }
 const target = new URL(file, output);
 // Apply generated metadata when packaging the pages, alongside the approved legal copy.
 const source = html ?? readFileSync(target, 'utf8');
 const page = source
  .replace(/<title>[^<]*<\/title>/gi, '')
  .replace(/<meta\b[^>]*\bname=["'](?:robots|description)["'][^>]*>/gi, '')
  .replace(/<meta\b[^>]*\bproperty=["']og:site_name["'][^>]*>/gi, '')
  .replace('</head>', `\n${meta.join('\n')}\n</head>`);
 writeFileSync(target, page);
}
// The Worker renders the disc pages from data.json at request time (workers/disc-pages.mjs); the
// sitemap lists them too, from the same catalog index, so crawlers find every page from one file.
const urls = [...pages.map(({path}) => `  <url><loc>${origin}${path}</loc></url>`), ...sitemapEntries(discCatalog)].join('\n');
writeFileSync(new URL('sitemap.xml', output), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
console.log(`Disc pages: ${discCatalog.records.size} disc pages, ${discCatalog.brands.size} brand pages, 1 directory page (/discs), ${discCatalog.redirects.size} redirects`);

for (const name of ['bag-plastics', 'bag-models']) {
 cpSync(new URL(`../source-data/${name}.json`, import.meta.url), new URL(`${name}.json`, output));
}
console.log(`Public atlas built at ${fileURLToPath(output)}`);
