// Crawlable disc pages: server-rendered HTML for every mold, brand and the brand list, built from the
// same public/data.json the atlas loads. Nothing here writes data; the catalog pipeline stays untouched.
// Routes: /discs, /discs/<brand>, /discs/<brand>/<disc>, /sitemap-discs.xml, /sitemap-index.xml.
// Old or alternate URLs (/disc/<id>, /discs/<id>, manufacturer names, PDGA record names, aliases,
// capitals, trailing slashes) answer 301 to the one canonical URL. See docs/seo-disc-pages.md.

export const ORIGIN = 'https://discatlas.net';
// Bump when the markup changes so browsers holding an ETag fetch the new page.
const RENDER_VERSION = 'dp1';
const SHARE_IMAGE = '/art/disc-base.png';
const HTML_CACHE = 'public, max-age=3600, stale-while-revalidate=86400';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// JSON-LD sits inside <script>: keep "<" out of it so a name can never close the tag.
const jsonLd = (value) => `<script type="application/ld+json">${JSON.stringify(value).replace(/</g, '\\u003c')}</script>`;

// Letters NFKD cannot split into a base letter and an accent ("L\u00f8ft" would otherwise become "l-ft").
const LETTERS = {'\u00f8': 'o', '\u00d8': 'O', '\u00e6': 'ae', '\u00c6': 'AE', '\u0153': 'oe', '\u0152': 'OE', '\u00f0': 'd', '\u00d0': 'D', '\u00fe': 'th', '\u00de': 'TH', '\u00df': 'ss', '\u0142': 'l', '\u0141': 'L', '\u0111': 'd', '\u0110': 'D'};
// "Burl+" and "Burl-" are different molds: spell the signs out so they keep different URLs.
export function slugify(text) {
  return String(text ?? '').trim()
    .replace(/\+/g, ' plus ')
    .replace(/-+\s*$/, ' minus')
    .replace(/[\u00f8\u00d8\u00e6\u00c6\u0153\u0152\u00f0\u00d0\u00fe\u00de\u00df\u0142\u0141\u0111\u0110]/g, (c) => LETTERS[c])
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// The atlas's own rules (public/app.js typeOf/score/stability), so a page never disagrees with the map.
export const score = (d) => d.speed == null ? null : Math.max(0, Math.min(100, 50 + 10 * (d.turn + d.fade)));
export const stability = (d) => { const s = score(d); return s == null ? 'Not rated' : s < 40 ? 'Understable' : s > 60 ? 'Overstable' : 'Neutral'; };
const atlasClass = (d) => d.speed == null ? 'unknown' : d.category === 'Putter' ? 'putter' : d.category === 'Midrange' ? 'mid' : d.category === 'Control Driver' ? 'fairway' : d.category === 'Distance Driver' ? 'distance' : d.speed <= 3 ? 'putter' : d.speed <= 5 ? 'mid' : d.speed <= 9 ? 'fairway' : 'distance';
const CLASS_LABEL = {putter: 'Putter', mid: 'Midrange', fairway: 'Fairway driver', distance: 'Distance driver', unknown: 'Not yet rated'};
const CLASS_ORDER = ['distance', 'fairway', 'mid', 'putter', 'unknown'];
const CATEGORY_NOUN = {'Putter': 'putter', 'Midrange': 'midrange', 'Fairway Driver': 'fairway driver', 'Distance Driver': 'distance driver', 'Control Driver': 'control driver', 'Hybrid Driver': 'hybrid driver', 'Approach Discs': 'approach disc'};
const rated = (d) => d.speed != null;
const numbers = (d) => [d.speed, d.glide, d.turn, d.fade].join(' / ');
const displayName = (d) => d.catalogName || d.name;
// "Kastaplast Berg", but not "Prodigy Prodigy NERF Putter" or "Torch Discs Torch".
export function fullName(d) {
  const name = displayName(d), core = d.brand.replace(/,?\s+(inc\.?|disc golf|golf discs|discs?|sports)$/i, '').trim();
  const lower = name.toLowerCase(), prefix = core.toLowerCase();
  return lower === prefix || lower.startsWith(prefix + ' ') ? name : `${d.brand} ${name}`;
}
function typeLabel(d) {
  if (d.category) return d.category;
  return rated(d) ? `${CLASS_LABEL[atlasClass(d)]} (by speed)` : 'Not classified';
}
function typeNoun(d) {
  if (CATEGORY_NOUN[d.category]) return CATEGORY_NOUN[d.category];
  return rated(d) ? CLASS_LABEL[atlasClass(d)].toLowerCase() : 'disc';
}
// The atlas's production wording (public/app.js productionLabel), without the "recent" window.
function productionLabel(d) {
  const p = d.production || {};
  if (p.status === 'active') return 'Active · manufacturer confirmed';
  if (p.status === 'catalog_listed') return 'Catalog-listed · production unverified';
  if (p.status === 'retired') return `Retirement announced ${p.retirementAnnouncedAt || '(date unknown)'}`;
  if (p.status === 'retired_date_unknown') return 'Out of production · retirement date unknown';
  return 'Production status unknown';
}
const MONTHS = {Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12'};
// "Mar 27, 2015" or "December 1, 2026" -> "2015-03-27"; anything else -> null.
export function isoDate(text) {
  const m = /^([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (\d{4})$/.exec(String(text ?? '').trim());
  return m && MONTHS[m[1]] ? `${m[3]}-${MONTHS[m[1]]}-${m[2].padStart(2, '0')}` : null;
}

// One pass over the catalog: canonical paths, brand groups and every alternate path that redirects.
export function buildCatalog(data) {
  const discs = data.discs, meta = data.meta || {};
  const brands = new Map(), byPath = new Map(), byId = new Map();
  for (const d of discs) {
    const slug = slugify(d.brand) || `brand-${slugify(d.manufacturer) || 'unknown'}`;
    if (!brands.has(slug)) brands.set(slug, {slug, name: d.brand, path: `/discs/${slug}`, discs: [], alternates: new Set()});
    const brand = brands.get(slug);
    brand.discs.push(d);
    const alt = slugify(d.manufacturer);
    if (alt && alt !== slug) brand.alternates.add(alt);
  }
  // Disc slugs follow the name the atlas shows. Molds that share it (New MD1, MD1 (Midrange Driver))
  // fall back to their PDGA record names, then to their IDs, so every slug is stable and unique.
  const entries = [];
  for (const brand of brands.values()) {
    const groups = new Map();
    for (const d of brand.discs) {
      const key = slugify(displayName(d)) || d.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(d);
    }
    const taken = new Set();
    for (const [key, members] of groups) {
      if (members.length === 1) { taken.add(key); entries.push([brand, members[0], key]); continue; }
      for (const d of members) {
        let slug = slugify(d.name);
        if (!slug || slug === key || groups.has(slug) || taken.has(slug) || members.some((o) => o !== d && slugify(o.name) === slug)) slug = `${key}-${d.id.slice(0, 6)}`;
        taken.add(slug);
        // Two pages must not share a title: these name themselves by their PDGA records instead.
        entries.push([brand, {...d, catalogName: null}, slug]);
      }
    }
  }
  const records = new Map();
  for (const [brand, d, slug] of entries) {
    const record = {disc: d, brand, slug, path: `${brand.path}/${slug}`};
    records.set(d.id, record);
    byPath.set(record.path, record);
    byId.set(d.id, record);
  }
  for (const brand of brands.values()) brand.discs = brand.discs.map((d) => records.get(d.id)).sort(byName);
  const sortedBrands = [...brands.values()].sort((a, b) => collate.compare(a.name, b.name));
  let redirects = null;
  // Redirects are only needed for URLs that miss a canonical page, so they are built on the first miss.
  return {meta, records, byPath, byId, brands, sortedBrands, rated: [...records.values()].filter((r) => rated(r.disc)),
    get redirects() { return redirects ??= alternatePaths(meta, brands, records, byPath); }};
}
// Alternates only redirect when exactly one mold claims them and no canonical page lives there.
function alternatePaths(meta, brands, records, byPath) {
  const redirects = new Map();
  const claims = new Map();
  const claim = (path, target) => {
    if (byPath.has(path) || brandPath(brands, path)) return;
    if (!claims.has(path)) claims.set(path, new Set());
    claims.get(path).add(target);
  };
  for (const brand of brands.values()) for (const alt of brand.alternates) claim(`/discs/${alt}`, brand.path);
  for (const record of records.values()) {
    const d = record.disc, brandSlugs = [record.brand.slug, ...record.brand.alternates];
    const names = new Set([record.slug, slugify(d.name), slugify(d.catalogName), ...(d.aliases || []).map(slugify)].filter(Boolean));
    for (const b of brandSlugs) for (const n of names) claim(`/discs/${b}/${n}`, record.path);
    claim(`/discs/${d.id}`, record.path);
    claim(`/disc/${d.id}`, record.path);
  }
  for (const [oldId, newId] of Object.entries(meta.idAliases || {})) {
    const record = records.get(newId);
    if (record) { claim(`/discs/${oldId}`, record.path); claim(`/disc/${oldId}`, record.path); }
  }
  for (const [path, targets] of claims) if (targets.size === 1) redirects.set(path, [...targets][0]);
  return redirects;
}
const brandPath = (brands, path) => { const m = /^\/discs\/([^/]+)$/.exec(path); return m ? brands.get(m[1]) : null; };
const collate = new Intl.Collator('en', {sensitivity: 'base', numeric: true});
const byName = (a, b) => collate.compare(displayName(a.disc), displayName(b.disc)) || (a.disc.id < b.disc.id ? -1 : a.disc.id > b.disc.id ? 1 : 0);

// Nearest flights in the same atlas class: speed weighs most, then turn and fade, then glide.
export function similarDiscs(catalog, record, limit = 6) {
  const d = record.disc;
  if (!rated(d)) return [];
  const kind = atlasClass(d);
  return catalog.rated
    .filter((r) => r !== record && atlasClass(r.disc) === kind && !(r.brand === record.brand && displayName(r.disc) === displayName(d)))
    .map((r) => ({r, distance: Math.abs(r.disc.speed - d.speed) * 1.5 + Math.abs(r.disc.turn - d.turn) + Math.abs(r.disc.fade - d.fade) + Math.abs(r.disc.glide - d.glide) * 0.5}))
    .sort((a, b) => a.distance - b.distance || byName(a.r, b.r))
    .slice(0, limit).map(({r}) => r);
}
function sameBrand(record, limit = 12) {
  const others = record.brand.discs.filter((r) => r !== record);
  // Rated molds first (they carry the comparison), then the rest, both by name.
  return [...others.filter((r) => rated(r.disc)), ...others.filter((r) => !rated(r.disc))].slice(0, limit);
}

// ---------- markup ----------

// Same header as the information pages (public/about.html): theme toggle, site menu, account link.
const HEADER = '<header><div class="header-identity"><a class="logo" href="/" aria-label="Disc Atlas home"><svg class="atlas-logo" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><use href="/brand/symbols.svg?v=tilted-disc#mark" width="64" height="64"/></svg><span class="wordmark brand-wordmark"><svg viewBox="0 0 290 46" aria-hidden="true" focusable="false"><use href="/brand/symbols.svg?v=tilted-disc#wordmark" width="290" height="46"/></svg><span class="brand-sr-only">Disc Atlas</span></span></a></div><div class="header-actions"><a id="accountButton" class="quiet" href="/signin">Sign in</a><button class="theme-toggle icon-button" data-theme-toggle type="button" aria-label="Switch to dark mode"><svg class="theme-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></svg><svg class="theme-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.1A8.6 8.6 0 0 1 9.9 3.5 8.6 8.6 0 1 0 20.5 14.1Z"/></svg></button><div id="atlasInfo" class="atlas-info"><button id="siteMenuButton" class="site-menu-button" type="button" aria-label="Site menu" aria-haspopup="menu" aria-expanded="false" aria-controls="siteMenu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h14M5 12h14M5 18h14"/></svg></button><div id="siteMenu" class="site-menu" role="menu" aria-label="Site information" hidden><div class="site-menu-account" role="group" aria-label="Account"><a role="menuitem" tabindex="-1" href="/signin" data-auth-signed-out>Sign in</a><a role="menuitem" tabindex="-1" href="/profile" data-auth-signed-in hidden>Profile</a><a role="menuitem" tabindex="-1" href="/account-settings" data-auth-signed-in hidden>Account settings</a><button type="button" role="menuitem" tabindex="-1" data-auth-signed-in data-account-signout hidden>Sign out</button></div><a role="menuitem" tabindex="-1" href="/discs">All discs</a><a role="menuitem" tabindex="-1" href="/about">About</a><a role="menuitem" tabindex="-1" href="/privacy">Privacy</a><a role="menuitem" tabindex="-1" href="/terms">Terms</a><div class="site-menu-themes" role="group" aria-labelledby="siteMenuThemeLabel"><span id="siteMenuThemeLabel" class="site-menu-theme-label">Theme</span>'
  + ['light', 'paper', 'midnight', 'charcoal', 'dusk', 'black'].map((t) => `<button type="button" role="menuitemradio" tabindex="-1" data-theme-choice="${t}" aria-checked="false">${t[0].toUpperCase() + t.slice(1)}<span class="theme-choice-check" aria-hidden="true">&#10003;</span></button>`).join('')
  + '</div></div></div></div></header>';

function page({title, description, path, type = 'website', structured, body, robots}) {
  const url = ORIGIN + path;
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + `<title>${esc(title)}</title><meta name="description" content="${esc(description)}">`
    + (robots ? `<meta name="robots" content="${robots}">` : `<link rel="canonical" href="${esc(url)}">`)
    + `<meta property="og:site_name" content="Disc Atlas"><meta property="og:type" content="${type}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${ORIGIN}${SHARE_IMAGE}"><meta name="twitter:card" content="summary">`
    + '<meta name="theme-color" content="#0c1424"><script src="/theme.js"></script><script src="/account.js" defer></script>'
    + '<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/cosmic.css"><link rel="stylesheet" href="/dropdown-indicator.css"><link rel="stylesheet" href="/discs.css"><link rel="icon" type="image/svg+xml" href="/favicon.svg?v=tilted-disc"><link rel="stylesheet" href="/brand/site.css?v=tilted-disc">'
    + (structured ? jsonLd(structured) : '')
    + `</head><body class="info-page disc-pages">${HEADER}<main>${body}</main></body></html>`;
}
const crumbs = (trail) => `<nav class="disc-crumbs" aria-label="Breadcrumb"><ol>${trail.map(([name, path], i) => i === trail.length - 1 ? `<li aria-current="page">${esc(name)}</li>` : `<li><a href="${esc(path)}">${esc(name)}</a></li>`).join('')}</ol></nav>`;
const breadcrumbLd = (trail) => ({'@type': 'BreadcrumbList', itemListElement: trail.map(([name, path], i) => ({'@type': 'ListItem', position: i + 1, name, item: ORIGIN + path}))});
const flightCells = (d) => rated(d) ? ['speed', 'glide', 'turn', 'fade'].map((k) => `<td>${d[k]}</td>`).join('') : '<td colspan="4" class="disc-unrated">Not yet rated</td>';
const discLink = (r) => `<a href="${esc(r.path)}">${esc(displayName(r.disc))}</a>`;
function discCard(r) {
  const d = r.disc;
  return `<li><a class="disc-card" href="${esc(r.path)}" style="--disc-tone:var(--${atlasClass(d) === 'unknown' ? 'muted' : atlasClass(d)})"><strong>${esc(displayName(d))}</strong><small>${esc(d.brand)}</small><span class="disc-card-numbers">${rated(d) ? `${numbers(d)} · ${stability(d)}` : 'Not yet rated'}</span></a></li>`;
}

// The detail panel's flight sketch (public/app.js path()), fixed at RHBH and full power.
export function flightPath(d) {
  const t = -d.turn * 12, f = d.fade * 12, end = 125 + (t * 0.55 - f);
  const n = (v) => Math.round(v * 100) / 100;
  return `M125 155 C125 125 ${n(125 + t)} 65 ${n(125 + t * 0.65)} 49 S${n(end + 15)} 27 ${n(end)} 19`;
}
function flightSketch(d) {
  return `<figure class="disc-flight" style="--disc-tone:var(--${atlasClass(d)})"><svg viewBox="0 0 250 175" role="img" aria-label="Illustrative right-hand backhand flight sketch for ${esc(fullName(d))}"><path class="disc-flight-grid" d="M125 155V12 M25 50H225 M25 100H225 M25 150H225"/><path class="disc-flight-route" d="${flightPath(d)}"/><circle class="disc-flight-release" cx="125" cy="155" r="4"/><text x="15" y="166">RELEASE</text><text x="180" y="166">RHBH</text></svg><figcaption>Flight sketch · RHBH · flat release · calm air · illustrative, not measured</figcaption></figure>`;
}

function ratingNotes(d) {
  let out = '';
  if (d.confidenceLabel) out += `<p class="micro">${esc(d.confidenceLabel)} confidence match${d.flightMatchNote ? ': ' + esc(d.flightMatchNote) : ''}</p>`;
  if (d.catalogNote) out += `<p class="micro">${esc(d.catalogNote)}</p>`;
  if (d.ratingBasis === 'retailer_catalog') out += '<p class="micro">Infinite Discs catalog ratings; may reflect player reviews rather than manufacturer flight numbers.</p>';
  if (d.ratingBasis === 'atlas_adjusted' && d.manufacturerNumbers) out += `<p class="micro">Atlas-adjusted from ${['speed', 'glide', 'turn', 'fade'].map((k) => esc(d.manufacturerNumbers[k])).join(' / ')}. ${esc(d.flightNote)}</p>`;
  return out;
}

export function discDescription(d) {
  const name = fullName(d), noun = typeNoun(d);
  const approved = d.approved === false ? '' : ` PDGA approved${d.date ? ' ' + d.date : ''}.`;
  const [text, tail] = rated(d)
    ? [`${name} flight numbers: ${numbers(d)} (speed, glide, turn, fade). ${stability(d)} ${noun}.${approved}`, ' Flight sketch, specs and similar discs.']
    : [`${name}: ${noun === 'disc' ? 'PDGA-approved disc' : noun}.${approved}`, ' PDGA dimensions and certification; flight numbers not yet rated.'];
  const base = text.replace(/\s+/g, ' ').trim();
  // The closing clause is a bonus: long names keep the facts and drop it.
  return base.length + tail.length <= 160 ? base + tail : clamp(base);
}
// Search results show about 160 characters; cut long names at a word, never mid-word.
const clamp = (text, max = 160) => text.length <= max ? text : text.slice(0, text.lastIndexOf(' ', max - 1)).replace(/[\s,.:;(]+$/, '') + '…';
export function discTitle(d) {
  return rated(d) ? `${fullName(d)} flight numbers: ${numbers(d)} | Disc Atlas` : `${fullName(d)}: PDGA approval and specs | Disc Atlas`;
}

export function renderDisc(catalog, record) {
  const d = record.disc, name = fullName(d), isRated = rated(d);
  const trail = [['Disc Atlas', '/'], ['Discs', '/discs'], [d.brand, record.brand.path], [displayName(d), record.path]];
  const description = discDescription(d);
  const s = score(d);
  const lede = isRated
    ? `The ${esc(name)} is a ${esc(typeNoun(d))} from ${esc(d.brand)} with flight numbers <strong>${numbers(d)}</strong> (speed / glide / turn / fade). On the Disc Atlas shared stability index it reads as ${stability(d).toLowerCase()} (${s} / 100, provisional).`
    : `The ${esc(name)} is ${d.approved === false ? 'a catalog entry' : 'a PDGA-approved ' + esc(typeNoun(d))} from ${esc(d.brand)}. Flight ratings have not been confidently matched for this approval record, so its stability and flight path are left unknown.`;
  const facts = [
    ['Brand', `<a href="${esc(record.brand.path)}">${esc(d.brand)}</a>${d.manufacturer && d.manufacturer !== d.brand ? ` <span class="micro">(PDGA manufacturer: ${esc(d.manufacturer)})</span>` : ''}`],
    ['Type', esc(typeLabel(d))],
    ['Stability', isRated ? `${stability(d)} · ${s} / 100 <span class="micro">shared stability index, provisional</span>` : 'Not rated'],
    ['PDGA status', d.approved === false ? 'Catalog entry' : `Approved${d.date ? ` <time datetime="${isoDate(d.date) || ''}">${esc(d.date)}</time>` : ''}${d.certification ? ` · certification ${esc(d.certification)}` : ''}${d.url ? ` · <a href="${esc(d.url)}" rel="noopener" target="_blank">PDGA record ↗</a>` : ''}`],
    ['Production', `${esc(productionLabel(d))}${d.production?.source ? ` · <a href="${esc(d.production.source)}" rel="noopener nofollow" target="_blank">Source ↗</a>` : ''}`],
  ];
  if (d.catalogName && d.catalogName !== d.name) facts.push(['PDGA record name', esc(d.name)]);
  if (d.thumbtrack) facts.push(['Thumbtrack', esc(d.thumbtrack[0].toUpperCase() + d.thumbtrack.slice(1))]);
  const similar = similarDiscs(catalog, record), siblings = sameBrand(record);
  const specs = d.specs ? Object.entries(d.specs) : [];
  const body = crumbs(trail)
    + `<p class="eyebrow">${esc(typeLabel(d).toUpperCase())} · ${esc(d.brand.toUpperCase())}</p><h1>${esc(name)}</h1>`
    + `<p class="disc-lede">${lede}</p>`
    + '<section class="disc-hero" aria-labelledby="flightNumbers"><div><h2 id="flightNumbers" class="disc-section-label">Flight numbers</h2>'
    + `<div class="numbers disc-numbers">${['speed', 'glide', 'turn', 'fade'].map((k) => `<div><strong>${d[k] ?? '—'}</strong><small>${k.toUpperCase()}</small></div>`).join('')}</div>`
    + (isRated ? `<div class="index-row"><span>${stability(d)}</span><b>${s} <span class="muted">/ 100</span></b></div><div class="index-track"><i style="left:calc(${s}% - 5px)"></i></div><p class="micro">Shared stability index · provisional</p>` : '')
    + ratingNotes(d)
    + `<p><a class="disc-open" href="/?disc=${esc(d.id)}" rel="nofollow">Open in Atlas</a></p></div>`
    + (isRated ? flightSketch(d) : '')
    + '</section>'
    + `<section aria-labelledby="discFacts"><h2 id="discFacts">At a glance</h2><dl class="disc-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>`
    + (specs.length ? `<section aria-labelledby="discSpecs"><h2 id="discSpecs">PDGA dimensions</h2><dl class="disc-facts disc-specs">${specs.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)} ${k === 'Max weight' ? 'g' : 'cm'}</dd></div>`).join('')}</dl></section>` : '')
    + (similar.length ? `<section aria-labelledby="discSimilar"><h2 id="discSimilar">Similar flights</h2><p class="micro">Nearest flight numbers among rated ${esc(CLASS_LABEL[atlasClass(d)].toLowerCase())}s.</p><ul class="disc-cards">${similar.map(discCard).join('')}</ul></section>` : '')
    + (siblings.length ? `<section aria-labelledby="discBrand"><h2 id="discBrand">More from ${esc(d.brand)}</h2><ul class="disc-cards">${siblings.map(discCard).join('')}</ul><p><a href="${esc(record.brand.path)}">All ${record.brand.discs.length} ${esc(d.brand)} discs →</a></p></section>` : '')
    + `<section class="disc-sources" aria-labelledby="discSources"><h2 id="discSources">Sources</h2><ul>${d.url ? `<li><a href="${esc(d.url)}" rel="noopener" target="_blank">PDGA approval record ↗</a></li>` : ''}${isRated ? `<li><a href="${esc(d.flightSource || 'https://discit-api.fly.dev/disc')}" rel="noopener nofollow" target="_blank">Flight data: ${esc(d.flightSourceLabel || 'DiscIt / Marshall Street')} ↗</a></li>` : ''}</ul><p class="micro">Registry snapshot ${esc(catalog.meta.date || '')}. ${esc(catalog.meta.note || '')}</p></section>`;
  const product = {
    '@type': 'Product', '@id': `${ORIGIN}${record.path}#disc`, name, url: ORIGIN + record.path, description,
    brand: {'@type': 'Brand', name: d.brand}, category: `Disc golf ${typeNoun(d)}`,
    additionalProperty: [
      ...(isRated ? ['speed', 'glide', 'turn', 'fade'].map((k) => ({'@type': 'PropertyValue', name: k[0].toUpperCase() + k.slice(1), value: d[k]})) : []),
      ...(isRated ? [{'@type': 'PropertyValue', name: 'Stability', value: stability(d), description: `Disc Atlas shared stability index ${s} / 100 (provisional)`}] : []),
      ...(d.certification ? [{'@type': 'PropertyValue', name: 'PDGA certification', value: d.certification}] : []),
      ...(isoDate(d.date) ? [{'@type': 'PropertyValue', name: 'PDGA approval date', value: isoDate(d.date)}] : []),
      ...specs.map(([k, v]) => ({'@type': 'PropertyValue', name: k, value: Number(v), unitCode: k === 'Max weight' ? 'GRM' : 'CMT'})).filter((p) => Number.isFinite(p.value)),
    ],
  };
  return page({title: discTitle(d), description, path: record.path, type: 'product', body, structured: {'@context': 'https://schema.org', '@graph': [product, breadcrumbLd(trail)]}});
}

export function renderBrand(catalog, brand) {
  const ratedCount = brand.discs.filter((r) => rated(r.disc)).length, count = brand.discs.length;
  const trail = [['Disc Atlas', '/'], ['Discs', '/discs'], [brand.name, brand.path]];
  const title = ratedCount ? `${brand.name} discs: flight numbers for ${ratedCount} ${ratedCount === 1 ? 'mold' : 'molds'} | Disc Atlas` : `${brand.name} discs: ${count} PDGA-approved ${count === 1 ? 'mold' : 'molds'} | Disc Atlas`;
  const examples = brand.discs.filter((r) => rated(r.disc)).slice(0, 3).map((r) => `${displayName(r.disc)} ${numbers(r.disc)}`).join(', ');
  const description = clamp(`${count} ${brand.name} ${count === 1 ? 'mold' : 'molds'} in the PDGA registry snapshot, ${ratedCount} with flight numbers${examples ? `: ${examples}` : ''}. Compare stability and specs on Disc Atlas.`);
  const groups = CLASS_ORDER.map((kind) => [kind, brand.discs.filter((r) => atlasClass(r.disc) === kind)]).filter(([, list]) => list.length);
  const body = crumbs(trail)
    + `<p class="eyebrow">MANUFACTURER</p><h1>${esc(brand.name)} discs</h1>`
    + `<p class="disc-lede">${count} ${esc(brand.name)} ${count === 1 ? 'mold appears' : 'molds appear'} in the PDGA approved-disc registry snapshot. ${ratedCount ? `${ratedCount} ${ratedCount === 1 ? 'has' : 'have'} matched flight numbers.` : 'None has matched flight numbers yet.'}</p>`
    + groups.map(([kind, list]) => `<section aria-labelledby="class-${kind}"><h2 id="class-${kind}">${CLASS_LABEL[kind]}s <span class="muted">${list.length}</span></h2><div class="disc-table-wrap"><table class="disc-table"><thead><tr><th scope="col">Disc</th><th scope="col">Speed</th><th scope="col">Glide</th><th scope="col">Turn</th><th scope="col">Fade</th><th scope="col">Stability</th></tr></thead><tbody>${list.map((r) => `<tr><th scope="row">${discLink(r)}</th>${flightCells(r.disc)}<td>${rated(r.disc) ? stability(r.disc) : ''}</td></tr>`).join('')}</tbody></table></div></section>`).join('')
    + `<p><a href="/discs">All manufacturers →</a></p><p class="micro">Registry snapshot ${esc(catalog.meta.date || '')}. Flight numbers are incomplete; unrated molds keep their PDGA approval details.</p>`;
  const list = {'@type': 'CollectionPage', '@id': `${ORIGIN}${brand.path}#page`, name: `${brand.name} discs`, url: ORIGIN + brand.path, description,
    mainEntity: {'@type': 'ItemList', numberOfItems: count, itemListElement: brand.discs.map((r, i) => ({'@type': 'ListItem', position: i + 1, url: ORIGIN + r.path, name: fullName(r.disc)}))}};
  return page({title, description, path: brand.path, body, structured: {'@context': 'https://schema.org', '@graph': [list, breadcrumbLd(trail)]}});
}

export function renderIndex(catalog) {
  const brands = catalog.sortedBrands, total = catalog.records.size, ratedTotal = catalog.rated.length;
  const trail = [['Disc Atlas', '/'], ['Discs', '/discs']];
  const title = `Disc golf flight numbers by brand: ${brands.length} manufacturers | Disc Atlas`;
  const description = `Browse ${total.toLocaleString('en-US')} PDGA-approved disc golf molds from ${brands.length} manufacturers, ${ratedTotal.toLocaleString('en-US')} with flight numbers, stability and specs.`;
  const letters = new Map();
  for (const b of brands) {
    const first = b.name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')[0]?.toUpperCase() || '#';
    const key = /[A-Z]/.test(first) ? first : '#';
    if (!letters.has(key)) letters.set(key, []);
    letters.get(key).push(b);
  }
  const keys = [...letters.keys()].sort((a, b) => (a === '#') - (b === '#') || a.localeCompare(b));
  const body = crumbs(trail)
    + `<p class="eyebrow">DISC DIRECTORY</p><h1>Disc golf discs by manufacturer</h1>`
    + `<p class="disc-lede">${total.toLocaleString('en-US')} molds from the PDGA approved-disc registry snapshot, ${ratedTotal.toLocaleString('en-US')} with matched flight numbers. Pick a manufacturer to compare its molds, or <a href="/">explore them all on the flight map</a>.</p>`
    + `<nav class="disc-letters" aria-label="Jump to letter">${keys.map((k) => `<a href="#letter-${k === '#' ? 'other' : k}">${k}</a>`).join('')}</nav>`
    + keys.map((k) => `<section aria-labelledby="letter-${k === '#' ? 'other' : k}"><h2 id="letter-${k === '#' ? 'other' : k}">${k}</h2><ul class="disc-brands">${letters.get(k).map((b) => { const n = b.discs.length, r = b.discs.filter((x) => rated(x.disc)).length; return `<li><a href="${esc(b.path)}">${esc(b.name)}</a> <span class="micro">${n} ${n === 1 ? 'mold' : 'molds'}${r ? ` · ${r} rated` : ''}</span></li>`; }).join('')}</ul></section>`).join('')
    + `<p class="micro">Registry snapshot ${esc(catalog.meta.date || '')}. ${esc(catalog.meta.note || '')}</p>`;
  const list = {'@type': 'CollectionPage', '@id': `${ORIGIN}/discs#page`, name: 'Disc golf discs by manufacturer', url: `${ORIGIN}/discs`, description,
    mainEntity: {'@type': 'ItemList', numberOfItems: brands.length, itemListElement: brands.map((b, i) => ({'@type': 'ListItem', position: i + 1, url: ORIGIN + b.path, name: b.name}))}};
  return page({title, description, path: '/discs', body, structured: {'@context': 'https://schema.org', '@graph': [list, breadcrumbLd(trail)]}});
}

function renderMissing() {
  const body = crumbs([['Disc Atlas', '/'], ['Discs', '/discs'], ['Not found', '']])
    + '<h1>Disc not found</h1><p class="disc-lede">No disc lives at this address. Browse <a href="/discs">every manufacturer</a> or search the <a href="/">flight map</a>.</p>';
  return page({title: 'Disc not found | Disc Atlas', description: 'This Disc Atlas page does not exist.', path: '/discs', body, robots: 'noindex'});
}

// ---------- sitemaps ----------

export function sitemapUrls(catalog) {
  return ['/discs', ...catalog.sortedBrands.map((b) => b.path), ...catalog.sortedBrands.flatMap((b) => b.discs.map((r) => r.path))];
}
export function renderSitemap(catalog) {
  const lastmod = isoDate(catalog.meta.date);
  const urls = sitemapUrls(catalog).map((path) => `<url><loc>${esc(ORIGIN + path)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
// The index points at the site's page sitemap (/sitemap.xml, from the SEO basics) and the disc sitemap.
export function renderSitemapIndex(catalog) {
  const lastmod = isoDate(catalog.meta.date);
  const maps = ['/sitemap.xml', '/sitemap-discs.xml'].map((path) => `<sitemap><loc>${ORIGIN}${path}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</sitemap>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${maps.join('\n')}\n</sitemapindex>\n`;
}

// ---------- routing ----------

export const isDiscPagePath = (path) => path === '/discs' || path.startsWith('/discs/') || path.startsWith('/disc/') || path === '/disc' || path === '/sitemap-discs.xml' || path === '/sitemap-index.xml';

// Resolve a pathname to {kind, ...}: page, redirect or missing. Pure, so tests can walk every URL.
export function resolve(catalog, rawPath) {
  let path = rawPath;
  try { path = decodeURIComponent(rawPath); } catch { /* keep the raw path */ }
  if (path === '/sitemap-discs.xml') return {kind: 'sitemap'};
  if (path === '/sitemap-index.xml') return {kind: 'sitemap-index'};
  const normal = path.toLowerCase().replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
  if (normal === '/disc') return {kind: 'redirect', location: '/discs'};
  const here = (target) => target === rawPath ? null : {kind: 'redirect', location: target};
  if (normal === '/discs') return here('/discs') || {kind: 'index'};
  const brand = brandPath(catalog.brands, normal);
  if (brand) return here(brand.path) || {kind: 'brand', brand};
  const record = catalog.byPath.get(normal);
  if (record) return here(record.path) || {kind: 'disc', record};
  const target = catalog.redirects.get(normal);
  if (target) return {kind: 'redirect', location: target};
  // Slugified forms of a URL typed by hand ("/discs/Kastaplast/Berg X") get one more chance.
  const parts = normal.split('/').slice(2).map(slugify);
  const slugged = `/discs/${parts.join('/')}`;
  if (slugged !== normal && (catalog.byPath.has(slugged) || brandPath(catalog.brands, slugged) || catalog.redirects.has(slugged))) {
    return {kind: 'redirect', location: catalog.redirects.get(slugged) || slugged};
  }
  return {kind: 'missing'};
}

async function digest(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// options.loadData(request, env) -> catalog JSON text; defaults to the deployed public/data.json asset.
export function createDiscPages(options = {}) {
  let loaded = null;
  const loadData = options.loadData || (async (request, env) => {
    if (!env.ASSETS) throw new Error('No asset binding');
    const response = await env.ASSETS.fetch(new Request(new URL('/data.json', request.url)));
    if (!response.ok) throw new Error(`Catalog unavailable (${response.status})`);
    return response.text();
  });
  // One parse per isolate: data.json only changes with a deploy, and a deploy starts new isolates.
  const catalogFor = (request, env) => {
    loaded ??= loadData(request, env).then(async (text) => ({catalog: buildCatalog(JSON.parse(text)), tag: `W/"${await digest(text)}-${RENDER_VERSION}"`}));
    loaded.catch(() => { loaded = null; });
    return loaded;
  };
  return {
    async fetch(request, env = {}) {
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', {status: 405, headers: {Allow: 'GET, HEAD'}});
      const url = new URL(request.url);
      let state;
      try { state = await catalogFor(request, env); } catch {
        return new Response('The disc catalog is unavailable. Try again shortly.', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60'}});
      }
      const {catalog, tag} = state;
      const route = resolve(catalog, url.pathname);
      if (route.kind === 'redirect') {
        return new Response(null, {status: 301, headers: {Location: new URL(route.location, url.origin).href, 'Cache-Control': 'public, max-age=86400'}});
      }
      const headers = new Headers({'Cache-Control': HTML_CACHE, 'X-Content-Type-Options': 'nosniff', ETag: tag, Vary: 'Accept-Encoding'});
      let body, status = 200;
      if (route.kind === 'missing') {
        status = 404; body = renderMissing();
        headers.set('Cache-Control', 'public, max-age=300'); headers.delete('ETag');
        headers.set('X-Robots-Tag', 'noindex');
      } else if (route.kind === 'sitemap' || route.kind === 'sitemap-index') {
        body = route.kind === 'sitemap' ? renderSitemap(catalog) : renderSitemapIndex(catalog);
        headers.set('Content-Type', 'application/xml; charset=utf-8');
      } else {
        body = route.kind === 'index' ? renderIndex(catalog) : route.kind === 'brand' ? renderBrand(catalog, route.brand) : renderDisc(catalog, route.record);
      }
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'text/html; charset=utf-8');
      if (status === 200 && request.headers.get('If-None-Match')?.split(',').map((t) => t.trim()).includes(tag)) return new Response(null, {status: 304, headers});
      return new Response(request.method === 'HEAD' ? null : body, {status, headers});
    },
  };
}
