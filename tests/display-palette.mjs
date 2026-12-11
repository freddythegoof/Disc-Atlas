// Display customization, no browser: the curated catalog, its design discipline and persistence.
// Run with `node --test tests/display-palette.mjs`. The rendered-token and colorblind checks live in
// tests/palette.mjs (default and every pack labeled colorblind-safe) and the browser suite.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/display-palette.js', import.meta.url), 'utf8');

// A minimal page for the before-paint script: a root with a theme, a head, storage and events.
export function loadPalette({stored = null, theme = 'light', storage = true} = {}) {
  const store = new Map(stored == null ? [] : [['disc-atlas-display', stored]]);
  const events = [], head = [];
  const element = () => ({id: '', textContent: '', get isConnected() { return head.includes(this); }, remove() { head.splice(head.indexOf(this), 1); }});
  const window = {
    dispatchEvent: event => events.push(event),
    localStorage: storage ? {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)} :
      {getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); }}
  };
  const document = {documentElement: {dataset: {theme}}, createElement: element, head: {append: node => head.push(node)}};
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } }
  vm.runInNewContext(source, {window, document, localStorage: window.localStorage, CustomEvent, JSON, Object});
  return {palette: window.DisplayPalette, store, events, head, document};
}

// Color science shared with tests/palette.mjs: Machado full-severity matrices on linear sRGB, OKLab distance.
export const MATRICES = {normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], protanopia: [[.152286, 1.052583, -.204868], [.114503, .786281, .099216], [-.003882, -.048116, 1.051998]], deuteranopia: [[.367322, .860646, -.227968], [.280085, .672501, .047413], [-.01182, .04294, .968881]]};
const linear = hex => hex.match(/[a-f\d]{2}/gi).map(c => { const v = parseInt(c, 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
const simulate = (rgb, m) => m.map(row => Math.max(0, Math.min(1, row.reduce((s, v, i) => s + v * rgb[i], 0))));
const lab = ([r, g, b]) => {
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
};
export const distance = (a, b, matrix = MATRICES.normal) => Math.hypot(...lab(simulate(linear(a), matrix)).map((v, i) => v - lab(simulate(linear(b), matrix))[i]));
export const minDistance = (hexes, matrix) => { let min = Infinity; for (let i = 0; i < hexes.length; i++) for (let j = 0; j < i; j++) min = Math.min(min, distance(hexes[i], hexes[j], matrix)); return min; };
const oklch = hex => { const [L, a, b] = lab(linear(hex)); return {L, C: Math.hypot(a, b), H: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360}; };
const luminance = hex => { const [r, g, b] = linear(hex); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);

const {palette} = loadPalette();
const {catalog} = palette;
const row = key => catalog.classes.find(c => c.key === key).swatches;

test('Classic is today\'s Plan 06C palette, value for value, read from cosmic.css', () => {
  const css = fs.readFileSync(new URL('../public/cosmic.css', import.meta.url), 'utf8');
  const block = selector => css.slice(css.indexOf(selector + ' {')).split('}')[0];
  const hue = {putter: 'purple', mid: 'green', fairway: 'blue', distance: 'orange'};
  assert.match(css, /--putter:var\(--palette-purple\);--mid:var\(--palette-green\);--fairway:var\(--palette-blue\);--distance:var\(--palette-orange\)/);
  for (const [theme, tone] of Object.entries(catalog.tones)) {
    const text = block(theme === 'light' ? ':root' : `:root[data-theme="${theme}"]`);
    for (const [key, name] of Object.entries(hue)) {
      // A theme that sets no palette of its own (Paper) inherits the :root (Light) values.
      const own = text.match(new RegExp(`--palette-${name}:(#[0-9a-f]{6})`)), value = (own || block(':root').match(new RegExp(`--palette-${name}:(#[0-9a-f]{6})`)))[1];
      assert.equal(row(key)[0].id, 'classic', `${key}: Classic leads the row`);
      assert.equal(row(key)[0][tone], value, `${theme}: Classic ${key} is ${value}`);
    }
  }
  assert.equal(catalog.accents[0].id, 'lime');
  assert.equal(catalog.accents[0].light, null, 'Lime writes nothing: the Stitch tokens stay as they are');
});

test('Untouched, the palette writes nothing and saves nothing', () => {
  const {palette, store, head, events} = loadPalette();
  assert.equal(palette.css(palette.get()), '');
  assert.equal(head.length, 0, 'no style element');
  assert.equal(palette.isDefault(), true);
  assert.equal(store.size, 0);
  assert.equal(events.length, 0);
});

test('Rows are curated: 8 to 13 designed swatches each, valid and unique', () => {
  // 13 since the bottom-row packs (docs/bottom-row-packs-variety.md): under 560 px a row wraps to two lines at full size.
  for (const c of catalog.classes) {
    assert.ok(c.swatches.length >= 8 && c.swatches.length <= 13, `${c.key}: ${c.swatches.length} swatches`);
    assert.equal(new Set(c.swatches.map(s => s.id)).size, c.swatches.length);
    for (const s of c.swatches) for (const v of [s.light, s.dark]) assert.match(v, /^#[0-9a-f]{6}$/);
  }
  assert.ok(catalog.accents.length >= 8 && catalog.accents.length <= 12);
  assert.equal(new Set(catalog.accents.map(a => a.id)).size, catalog.accents.length);
});

test('Shared lightness and chroma discipline, and the 06C dark-theme lift, per swatch', () => {
  const sectors = {distance: [25, 95], fairway: [205, 270], mid: [120, 185], putter: [295, 360]};
  // The neutral grays have no hue to keep, and the bottom-row pack swatches keep their pack's anchor, not the row's
  // sector; each is held to its own discipline below.
  for (const c of catalog.classes) for (const s of c.swatches.filter(s => !s.neutral && !s.pack)) {
    const light = oklch(s.light), dark = oklch(s.dark), name = `${c.key}/${s.id}`;
    assert.ok(light.L >= .43 && light.L <= .77, `${name}: light L ${light.L.toFixed(3)}`);
    assert.ok(light.C >= .045 && light.C <= .21, `${name}: light C ${light.C.toFixed(3)}`);
    // Dark themes lift (or hold) lightness by at most .08 at about the same chroma, as 06C's set does.
    assert.ok(dark.L - light.L >= -.001 && dark.L - light.L <= .08, `${name}: dark lift ${(dark.L - light.L).toFixed(3)}`);
    assert.ok(Math.abs(dark.C - light.C) <= .025, `${name}: dark chroma drift ${(dark.C - light.C).toFixed(3)}`);
    const [from, to] = sectors[c.key], h = light.H < 20 ? light.H + 360 : light.H;
    assert.ok(h >= from && h <= to, `${name}: hue ${light.H.toFixed(0)} stays in the ${c.key} sector`);
  }
});

test('Neutral grays: one per row, last, a lightness ladder at the same L range and dark lift', () => {
  const ladder = catalog.classes.map(c => {
    const neutrals = c.swatches.filter(s => s.neutral);
    assert.equal(neutrals.length, 1, `${c.key}: one neutral`);
    assert.equal(c.swatches.at(-1), neutrals[0], `${c.key}: the neutral comes after the hued swatches`);
    const s = neutrals[0], light = oklch(s.light), dark = oklch(s.dark);
    for (const v of [s.light, s.dark]) assert.match(v, /^#([0-9a-f]{2})\1\1$/, `${c.key}/${s.id}: a true gray`);
    assert.ok(light.C < .001 && dark.C < .001, `${c.key}/${s.id}: no hue at all`);
    assert.ok(light.L >= .43 && light.L <= .77, `${c.key}/${s.id}: light L ${light.L.toFixed(3)}`);
    assert.ok(dark.L - light.L >= -.001 && dark.L - light.L <= .08, `${c.key}/${s.id}: dark lift ${(dark.L - light.L).toFixed(3)}`);
    return {light: light.L, dark: dark.L};
  });
  // Driver darkest to Putter lightest, in the sheet's row order, at least .1 L apart in both tones.
  for (let i = 1; i < ladder.length; i++) for (const tone of ['light', 'dark'])
    assert.ok(ladder[i][tone] - ladder[i - 1][tone] >= .1, `${catalog.classes[i].key} ${tone}: a full step above ${catalog.classes[i - 1].key}`);
});

// The bottom-row packs' Black anchors (docs/bottom-row-packs-variety.md), as briefed. Three sat closer to an existing
// swatch than a row's own 0.03 floor allows, so the pack uses that swatch instead (recorded in the doc): Jewel's
// Midrange is Bluish green, Jewel's accent Gold, Pastel's accent Pink.
const ANCHORS = {
  neon: {distance: '#ffea00', fairway: '#00e5ff', mid: '#00ff85', putter: '#ff00c8', accent: '#ff5c00'},
  pastel: {distance: '#ffd0a6', fairway: '#a8d8ff', mid: '#b4ebc8', putter: '#d9c2ff', accent: '#ffb7d5'},
  vintage: {distance: '#b33a2b', fairway: '#3e6b7e', mid: '#7a7e46', putter: '#d9a441', accent: '#e8dcc3'},
  jewel: {distance: '#d0003c', fairway: '#0b5ed7', mid: '#00a676', putter: '#7b2cbf', accent: '#ffb703'}
};
const REUSED = {'jewel/mid': 'classic', 'jewel/accent': 'gold', 'pastel/accent': 'pink'};
const packById = id => catalog.packs.find(p => p.id === id);
const valueOf = (pack, slot, tone = 'dark') => slot === 'accent' ? catalog.accents.find(a => a.id === pack.accent).chip : row(slot).find(s => s.id === pack.classes[slot])[tone];

test('Bottom-row pack swatches: Black wears the anchor exactly, Light and Paper a deepened value at the same hue', t => {
  for (const [id, anchors] of Object.entries(ANCHORS)) {
    const pack = packById(id);
    for (const [slot, anchor] of Object.entries(anchors)) {
      const reused = REUSED[`${id}/${slot}`];
      const chosen = slot === 'accent' ? pack.accent : pack.classes[slot];
      if (reused) {
        assert.equal(chosen, reused, `${id}/${slot}: reuses ${reused}`);
        const d = distance(anchor, valueOf(pack, slot));
        assert.ok(d < .03, `${id}/${slot}: the anchor sits ${d.toFixed(3)} from ${reused}, under a row's own floor`);
        t.diagnostic(`${id}/${slot}: anchor ${anchor} -> existing ${reused} ${valueOf(pack, slot)} (OKLab ${d.toFixed(3)})`);
        continue;
      }
      if (slot === 'accent') { assert.equal(catalog.accents.find(a => a.id === chosen).chip, anchor, `${id}/accent: the anchor`); continue; }
      const s = row(slot).find(s => s.id === chosen);
      assert.equal(s.pack, id, `${id}/${slot}: ${s.id} was added for ${id}`);
      assert.equal(s.dark, anchor, `${id}/${slot}: Black wears the anchor`);
      const light = oklch(s.light), dark = oklch(s.dark);
      // The light band of the catalog, deepened: L .43-.75, C .045-.21, never lighter than the dark value.
      // (.428 and .752: the band's ends after rounding to a hex value.)
      assert.ok(light.L >= .428 && light.L <= .752, `${id}/${slot}: light L ${light.L.toFixed(3)}`);
      assert.ok(light.C >= .045 && light.C <= .211, `${id}/${slot}: light C ${light.C.toFixed(3)}`);
      assert.ok(dark.L - light.L >= .029, `${id}/${slot}: deepened by ${(dark.L - light.L).toFixed(3)} L`);
      const dh = Math.abs(((light.H - dark.H + 540) % 360) - 180);
      assert.ok(dh <= 2, `${id}/${slot}: hue held (moved ${dh.toFixed(1)} deg)`);
    }
  }
  // Every pack swatch belongs to one of the four recolored packs, and each is used by its pack.
  for (const c of catalog.classes) for (const s of c.swatches.filter(s => s.pack))
    assert.equal(packById(s.pack).classes[c.key], s.id, `${c.key}/${s.id}: worn by ${s.pack}`);
});

test('Bottom-row brief: Vintage Driver reads red, Ruby stands apart from it, Pastel and Vintage keep pink out', t => {
  const H = hex => oklch(hex).H;
  // OKLCH hue 29 is sRGB red; orange starts past 45 (Ember sits at 47, Classic orange at 71).
  for (const tone of ['light', 'dark']) assert.ok(H(valueOf(packById('vintage'), 'distance', tone)) < 35, `Barn red reads red (${tone})`);
  for (const tone of ['light', 'dark']) {
    const d = distance(valueOf(packById('jewel'), 'distance', tone), valueOf(packById('vintage'), 'distance', tone));
    assert.ok(d >= .065, `Ruby and Barn red are ${d.toFixed(3)} apart (${tone})`);
    t.diagnostic(`Ruby vs Barn red (${tone}): ${d.toFixed(3)}`);
  }
  // Pink: hue 330-20 at real chroma. Pastel keeps it to its accent; Vintage has none at all.
  const pink = hex => { const {H: h, C} = oklch(hex); return C > .04 && (h >= 330 || h <= 20); };
  for (const id of ['pastel', 'vintage']) for (const c of catalog.classes) for (const tone of ['light', 'dark'])
    assert.ok(!pink(valueOf(packById(id), c.key, tone)), `${id}/${c.key} (${tone}) is not pink`);
  assert.ok(!pink(catalog.accents.find(a => a.id === packById('vintage').accent).chip), 'Vintage accent is not pink');
  // Neon's sign yellow and green stay apart at marker size, so the green is not deepened.
  for (const tone of ['light', 'dark']) {
    const d = distance(valueOf(packById('neon'), 'distance', tone), valueOf(packById('neon'), 'mid', tone));
    assert.ok(d >= .1, `Neon yellow and green ${d.toFixed(3)} apart (${tone})`);
    t.diagnostic(`Neon Volt vs Spring (${tone}): ${d.toFixed(3)}`);
  }
});

test('Mix and match: hue-locked rows keep the 06C floor; the full catalog floor is re-measured and recorded', t => {
  // 06C's own floor, applied to every combination of the hue-locked swatches (06C set, Oct 20 rows, neutrals). The
  // bottom-row pack swatches leave their row's hue sector by design, so some combinations that use them sit closer
  // than the floor (a Mustard putter beside the orange Driver, say). The number is recorded, not hidden: it is pinned
  // so a change to it cannot pass unnoticed.
  const scan = filter => {
    let worst = {d: Infinity}, count = 0, below = 0;
    const r = key => row(key).filter(filter);
    for (const a of r('distance')) for (const b of r('fairway')) for (const c of r('mid')) for (const d of r('putter')) {
      count++;
      for (const tone of ['light', 'dark']) {
        const min = minDistance([a, b, c, d].map(s => s[tone]));
        if (min < .065) below++;
        if (min < worst.d) worst = {d: min, tone, ids: [a.id, b.id, c.id, d.id]};
      }
    }
    return {...worst, count, below};
  };
  const locked = scan(s => !s.pack), all = scan(() => true);
  assert.equal(locked.count, 9 ** 4);
  assert.ok(locked.d >= .065, `hue-locked: closest ${locked.ids} (${locked.tone}) at ${locked.d.toFixed(3)}`);
  assert.equal(locked.d.toFixed(3), '0.072', 'the Oct 20 floor is unchanged');
  assert.equal(all.count, row('distance').length * row('fairway').length * row('mid').length * row('putter').length);
  assert.equal(all.d.toFixed(3), '0.021', `full catalog: closest ${all.ids} (${all.tone})`);
  t.diagnostic(`hue-locked: ${locked.count} combinations; closest ${locked.ids} (${locked.tone}) at ${locked.d.toFixed(3)}`);
  t.diagnostic(`full catalog: ${all.count} combinations; closest ${all.ids} (${all.tone}) at ${all.d.toFixed(3)}; ${all.below} of ${all.count * 2} combination-tones under .065`);
  // Every curated pack still keeps its own four classes over the floor, in both tones.
  for (const p of catalog.packs) for (const tone of ['light', 'dark']) {
    const min = minDistance(catalog.classes.map(c => valueOf(p, c.key, tone)));
    assert.ok(min >= .065, `${p.id} (${tone}): its classes ${min.toFixed(3)} apart`);
  }
});

test('Within a row, every swatch is its own color', () => {
  for (const c of catalog.classes) for (const tone of ['light', 'dark'])
    assert.ok(minDistance(c.swatches.map(s => s[tone])) >= .03, `${c.key} ${tone}`);
});

test('Accent swatches keep today\'s contrast in both tones', () => {
  for (const a of catalog.accents.slice(1)) {
    assert.ok(contrast(a.light.lime, '#ffffff') >= 4.5, `${a.id}: light accent ink on white`);
    assert.ok(contrast(a.light.fill, a.light.ink) >= 4.5, `${a.id}: light button ink on fill`);
    assert.ok(contrast(a.dark.fill, a.dark.ink) >= 4.5, `${a.id}: dark button ink on fill`);
    for (const panel of ['#0c111a', '#18191c', '#0a0a0a']) assert.ok(contrast(a.dark.lime, panel) >= 4.5, `${a.id}: dark accent on ${panel}`);
    assert.ok(oklch(a.light.soft).L > .93 && oklch(a.dark.soft).L < .3, `${a.id}: tints stay tints`);
  }
});

test('Choices persist like the theme: one key, applied before paint, unknown values fall back', () => {
  const first = loadPalette({theme: 'midnight'});
  first.palette.setClass('distance', 'ember');
  first.palette.setAccent('violet');
  const saved = first.store.get('disc-atlas-display');
  assert.deepEqual(JSON.parse(saved), {classes: {distance: 'ember', fairway: 'classic', mid: 'classic', putter: 'classic'}, accent: 'violet', stamp: {ink: 'auto', finish: 'flat'}});
  assert.equal(first.events.at(-1).type, 'atlas-palette-change');
  assert.equal(first.palette.classColor('distance'), '#e06b39', 'midnight wears the dark value');
  assert.equal(first.palette.classColor('distance', 'light'), '#cc5824');

  const again = loadPalette({stored: saved, theme: 'light'});
  assert.equal(again.head.length, 1, 'a returning visitor gets the style before first paint');
  const css = again.head[0].textContent;
  assert.match(css, /html:root\[data-theme="light"\],html:root\[data-theme="paper"\]\{--distance:#cc5824\}/);
  assert.match(css, /html:root\[data-theme="midnight"\],html:root\[data-theme="charcoal"\],html:root\[data-theme="dusk"\],html:root\[data-theme="black"\]\{--distance:#e06b39\}/);
  for (const scope of catalog.scope) assert.ok(css.includes(`html:root[data-theme="light"] ${scope}`), `accent reaches ${scope}`);
  assert.ok(!/html:root\[data-theme="light"\]\{[^}]*--lime/.test(css), 'the accent never lands on the root, so the atlas and directory keep their lime');
  // The top bar follows the accent (docs/accent-follows-appearance.md): the page's own header only, not a dialog's or a sheet's.
  assert.ok(catalog.scope.includes('body>header') && !catalog.scope.includes('header'), 'the top bar is in scope by its exact place');
  // So is the Appearance sheet's Done button, and nothing else in the sheet.
  assert.deepEqual([...catalog.scope].filter(scope => scope.includes('appearanceDialog')), ['#appearanceDialog [data-appearance-close].primary'], 'only the sheet\'s Done button');

  const edited = loadPalette({stored: JSON.stringify({classes: {distance: 'neon', mid: 'jade'}, accent: '#ff00ff'})});
  assert.deepEqual(edited.palette.get(), {classes: {distance: 'classic', fairway: 'classic', mid: 'jade', putter: 'classic'}, accent: 'lime', stamp: {ink: 'auto', finish: 'flat'}});
  assert.equal(loadPalette({stored: '{not json'}).palette.isDefault(), true);

  first.palette.reset();
  assert.equal(first.store.has('disc-atlas-display'), false, 'Reset to defaults forgets the setting');
  assert.equal(first.head.length, 0, 'and removes the style');
});

test('No free color input: setters accept catalog ids only', () => {
  const {palette} = loadPalette();
  palette.setClass('putter', '#ff00ff');
  palette.setAccent('rgb(1,2,3)');
  palette.set({classes: {fairway: '#123456'}, accent: 'chartreuse'});
  assert.equal(palette.isDefault(), true);
});

test('Storage disabled still applies the choice for the session', () => {
  const {palette, head} = loadPalette({storage: false});
  palette.setClass('mid', 'teal');
  assert.equal(palette.get().classes.mid, 'teal');
  assert.equal(head.length, 1);
});

test('Packs: four or five designed starting points, Classic first and equal to the defaults', () => {
  const first = catalog.packs.filter(p => p.row === 1);
  assert.ok(first.length >= 4 && first.length <= 5);
  assert.deepEqual(catalog.packs.slice(0, first.length), first, 'the first row comes first');
  assert.equal(new Set(catalog.packs.map(p => p.id)).size, catalog.packs.length);
  assert.equal(new Set(catalog.packs.map(p => p.label)).size, catalog.packs.length);
  assert.deepEqual({id: catalog.packs[0].id, classes: {...catalog.packs[0].classes}, accent: catalog.packs[0].accent, safe: catalog.packs[0].colorblindSafe},
    {id: 'classic', classes: palette.defaults.classes, accent: 'lime', safe: true});
  for (const p of catalog.packs) {
    for (const c of catalog.classes) assert.ok(c.swatches.some(s => s.id === p.classes[c.key]), `${p.id}: ${c.key} is a real swatch`);
    assert.ok(catalog.accents.some(a => a.id === p.accent), `${p.id}: accent is a real swatch`);
  }
});

test('The original five packs are exactly as they shipped', () => {
  // docs/display-customization.md, Part 2. The variety row is additive: none of these may move.
  assert.deepEqual(JSON.parse(JSON.stringify(catalog.packs.filter(p => p.row === 1).map(p => [p.id, p.label, p.classes, p.accent, p.colorblindSafe]))), [
    ['classic', 'Classic', {distance: 'classic', fairway: 'classic', mid: 'classic', putter: 'classic'}, 'lime', true],
    ['harbor', 'Harbor', {distance: 'coral', fairway: 'navy', mid: 'teal', putter: 'lavender'}, 'aqua', true],
    ['sunset', 'Sunset', {distance: 'marigold', fairway: 'cobalt', mid: 'jade', putter: 'raspberry'}, 'coral', true],
    ['field', 'Field', {distance: 'rust', fairway: 'steel', mid: 'moss', putter: 'mauve'}, 'gold', false],
    ['floodlight', 'Floodlight', {distance: 'ember', fairway: 'glacier', mid: 'lime', putter: 'violet'}, 'violet', true]
  ]);
});

test('The bottom row: four recolored packs, each from its own swatches, and no Grayscale pack', t => {
  const more = catalog.packs.filter(p => p.row === 2);
  assert.equal(more.map(p => p.id).join(), 'neon,pastel,vintage,jewel', 'Grayscale left; the freed tile is "+ Your pack"');
  assert.deepEqual(catalog.packs.slice(-more.length), more, 'the second row follows the first');
  assert.equal(new Set(catalog.packs.map(p => JSON.stringify([p.classes, p.accent]))).size, catalog.packs.length, 'no two packs are the same mix');
  // The grays stay selectable swatches (a saved Grayscale mix still loads), but no pack uses them.
  for (const p of catalog.packs) assert.equal(catalog.classes.filter(c => row(c.key).find(s => s.id === p.classes[c.key]).neutral).length, 0, `${p.id}: no neutrals`);
  for (const c of catalog.classes) assert.equal(row(c.key).at(-1).neutral, true, `${c.key}: its gray is still there`);
  // Between-pack variety: a bottom-row pack shares no class swatch with any other pack, except Jewel's reused Midrange.
  for (const p of more) for (const q of catalog.packs.filter(q => q !== p)) for (const c of catalog.classes)
    if (p.classes[c.key] === q.classes[c.key]) assert.equal(`${p.id}/${c.key}/${q.id}`, 'jewel/mid/classic', `${p.id} and ${q.id} share ${c.key}`);
  // And no two packs are near each other: mean per-class distance, worse tone.
  let closest = {d: Infinity};
  for (let i = 0; i < catalog.packs.length; i++) for (let j = 0; j < i; j++) for (const tone of ['light', 'dark']) {
    const [p, q] = [catalog.packs[i], catalog.packs[j]];
    const d = catalog.classes.reduce((sum, c) => sum + distance(valueOf(p, c.key, tone), valueOf(q, c.key, tone)), 0) / 4;
    if (d < closest.d) closest = {d, pair: `${p.id}/${q.id}`, tone};
    if (p.row === 2 || q.row === 2) assert.ok(d >= .1, `${p.id} and ${q.id} (${tone}) only ${d.toFixed(3)} apart per class`);
  }
  t.diagnostic(`closest two packs: ${closest.pair} (${closest.tone}) at ${closest.d.toFixed(3)} per class`);
});

test('Per-class distinctness, per pack (normal vision, worse tone)', t => {
  for (const p of catalog.packs) {
    const pairs = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) {
      const [a, b] = [catalog.classes[i].key, catalog.classes[j].key];
      pairs.push([Math.min(...['light', 'dark'].map(tone => distance(valueOf(p, a, tone), valueOf(p, b, tone)))), `${b}/${a}`]);
    }
    pairs.sort((x, y) => x[0] - y[0]);
    assert.ok(pairs[0][0] >= .065, `${p.id}: ${pairs[0][1]} at ${pairs[0][0].toFixed(3)}`);
    t.diagnostic(`${p.id}: ${pairs.map(([d, name]) => `${name} ${d.toFixed(3)}`).join(', ')}`);
  }
});

test('Every pack resolves on all six themes, light and dark values in their places', () => {
  for (const p of catalog.packs) {
    const {palette, head} = loadPalette();
    palette.applyPack(p.id);
    assert.equal(palette.pack(), p.id, `${p.id}: applied, and recognized as itself`);
    const css = head[0]?.textContent ?? '';
    for (const [theme, tone] of Object.entries(catalog.tones)) for (const c of catalog.classes) {
      const swatch = c.swatches.find(s => s.id === p.classes[c.key]);
      assert.equal(palette.classColor(c.key, theme), swatch[tone], `${p.id}: ${c.key} on ${theme}`);
      // Classic swatches write nothing (cosmic.css already holds them); every other value is written per tone.
      if (swatch.id !== 'classic') assert.match(css, new RegExp(`html:root\\[data-theme="${theme}"\\][^{]*\\{[^}]*--${c.key}:${swatch[tone]}`), `${p.id}: ${c.key} written for ${theme}`);
    }
    if (p.accent !== 'lime') for (const theme of Object.keys(catalog.tones)) assert.ok(css.includes(`html:root[data-theme="${theme}"] #myBagView`), `${p.id}: accent on ${theme}`);
  }
});

test('A pack is labeled colorblind-safe if, and only if, it clears the 06C simulation floor', t => {
  for (const p of catalog.packs) {
    let min = Infinity, normal = Infinity;
    for (const tone of ['light', 'dark']) {
      const hexes = catalog.classes.map(c => c.swatches.find(s => s.id === p.classes[c.key])[tone]);
      for (const vision of ['protanopia', 'deuteranopia']) min = Math.min(min, minDistance(hexes, MATRICES[vision]));
      normal = Math.min(normal, minDistance(hexes));
    }
    assert.equal(p.colorblindSafe, min >= .065, `${p.id}: closest simulated pair ${min.toFixed(3)}, labeled ${p.colorblindSafe}`);
    t.diagnostic(`${p.id}: row ${p.row}, normal ${normal.toFixed(3)}, protan/deutan ${min.toFixed(3)}, ${p.colorblindSafe ? 'labeled' : 'unlabeled'}`);
  }
});

test('A mix saved before the variety row loads, and paints, exactly as it did', () => {
  // Saved by the October 20 build (a Harbor tweak, gold foil stamps); the CSS is what that build wrote for it.
  const saved = '{"classes":{"distance":"coral","fairway":"navy","mid":"leaf","putter":"lavender"},"accent":"aqua","stamp":{"ink":"gold","finish":"foil"}}';
  const {palette, head} = loadPalette({stored: saved});
  assert.equal(JSON.stringify(palette.get()), saved);
  assert.equal(palette.pack(), null, 'still your own mix');
  assert.equal(head[0].textContent.split('\n')[0], 'html:root[data-theme="light"],html:root[data-theme="paper"]{--distance:#e2856c;--fairway:#1c548d;--mid:#4a9c42;--putter:#ae96da}');
  assert.equal(head[0].textContent.split('\n')[2], 'html:root[data-theme="midnight"],html:root[data-theme="charcoal"],html:root[data-theme="dusk"],html:root[data-theme="black"]{--distance:#f6987e;--fairway:#255d96;--mid:#5caf54;--putter:#c1a9ee}');
  // The stored shape is unchanged: a variety pack saves the same four ids and an accent.
  const next = loadPalette();
  next.palette.applyPack('neon');
  assert.deepEqual(JSON.parse(next.store.get('disc-atlas-display')), {classes: {distance: 'volt', fairway: 'cyan', mid: 'spring', putter: 'fuchsia'}, accent: 'blaze', stamp: {ink: 'auto', finish: 'flat'}});
  assert.deepEqual([...next.store.keys()], ['disc-atlas-display'], 'a curated pack writes nothing else');
});

test('Mixes saved before the recolor (old Jewel, old Grayscale, a personal tweak) load and paint byte for byte', () => {
  // The CSS lines are what the f4613cb build wrote for these settings (docs/bottom-row-packs-variety.md has the
  // side-by-side run of both builds). The recolored packs no longer match them, so they are the player's own mix.
  const cases = [
    ['{"classes":{"distance":"brick","fairway":"cobalt","mid":"pine","putter":"plum"},"accent":"gold","stamp":{"ink":"auto","finish":"flat"}}',
      '{--distance:#a64736;--fairway:#2c5dbd;--mid:#237356;--putter:#8f4d89}', '{--distance:#ba5947;--fairway:#3566c7;--mid:#388567;--putter:#a15e9c}'],
    ['{"classes":{"distance":"ember","fairway":"cobalt","mid":"pine","putter":"plum"},"accent":"gold","stamp":{"ink":"silver","finish":"rainbow"}}',
      '{--distance:#cc5824;--fairway:#2c5dbd;--mid:#237356;--putter:#8f4d89}', '{--distance:#e06b39;--fairway:#3566c7;--mid:#388567;--putter:#a15e9c}'],
    ['{"classes":{"distance":"graphite","fairway":"pewter","mid":"ash","putter":"pearl"},"accent":"silver","stamp":{"ink":"auto","finish":"flat"}}',
      '{--distance:#515151;--fairway:#6f6f6f;--mid:#929292;--putter:#b2b2b2}', '{--distance:#5c5c5c;--fairway:#7a7a7a;--mid:#a4a4a4;--putter:#c5c5c5}']
  ];
  for (const [saved, light, dark] of cases) {
    const {palette, head, store} = loadPalette({stored: saved});
    assert.equal(JSON.stringify(palette.get()), saved, 'the setting is exactly as saved');
    assert.equal(palette.pack(), null, 'your own mix now');
    assert.equal(palette.personal.active(), null);
    const lines = head[0].textContent.split('\n');
    assert.equal(lines[0], 'html:root[data-theme="light"],html:root[data-theme="paper"]' + light);
    assert.equal(lines[2], 'html:root[data-theme="midnight"],html:root[data-theme="charcoal"],html:root[data-theme="dusk"],html:root[data-theme="black"]' + dark);
    assert.deepEqual([...store.keys()], ['disc-atlas-display'], 'loading writes nothing');
    assert.equal(store.get('disc-atlas-display'), saved);
  }
});

test('Your pack: five slots, each one of the curated packs, nothing else', () => {
  const {palette} = loadPalette();
  const mine = palette.personal;
  // (Arrays made inside the page's context are compared as text: node's deepEqual checks the realm's prototype.)
  assert.equal(mine.slots.join(), 'distance,fairway,mid,putter,accent');
  const curated = catalog.packs.map(p => p.id).join();
  assert.equal(curated, 'classic,harbor,sunset,field,floodlight,neon,pastel,vintage,jewel');
  for (const slot of mine.slots) {
    const options = mine.options(slot);
    assert.equal(options.map(o => o.pack).join(), curated, `${slot}: one choice per curated pack`);
    for (const o of options) {
      assert.equal(o.label, packById(o.pack).label, `${slot}: labeled with its source pack`);
      // Slot-locked: the Driver slot offers only Driver swatches, the accent slot only accents.
      if (slot === 'accent') assert.equal(o.swatch, packById(o.pack).accent);
      else { assert.equal(o.swatch, packById(o.pack).classes[slot]); assert.ok(row(slot).some(s => s.id === o.swatch)); }
    }
  }
  assert.equal(mine.options('stamp').length, 0);
  // A slot holds a pack id. A hex, a swatch id, another slot's color or a removed pack falls back to Classic's.
  const look = mine.resolve({distance: 'neon', fairway: '#ff0000', mid: 'volt', putter: 'grayscale', accent: 'vintage'});
  assert.equal(JSON.stringify(look), JSON.stringify({classes: {distance: 'volt', fairway: 'classic', mid: 'classic', putter: 'classic'}, accent: 'parchment'}));
});

test('Your pack: save, apply in one tap, tweak without touching it, edit, delete', () => {
  const {palette, store, events} = loadPalette({theme: 'black'});
  const mine = palette.personal;
  assert.equal(mine.defaultName(), 'My pack');
  assert.equal(store.size, 0);
  // Mixed from four curated packs, one of them recolored.
  const slots = {distance: 'vintage', fairway: 'harbor', mid: 'neon', putter: 'jewel', accent: 'sunset'};
  const saved = mine.save({name: '  Sunday   doubles ', slots});
  assert.equal(saved.name, 'Sunday doubles');
  assert.match(saved.id, /^p[a-z0-9]+$/);
  assert.deepEqual(saved.slots, slots, 'the slots keep their source packs, not colors');
  assert.deepEqual(JSON.parse(store.get('disc-atlas-packs')), {packs: [{id: saved.id, name: 'Sunday doubles', slots}], applied: null});
  assert.equal(store.has('disc-atlas-display'), false, 'saving does not change the colors');
  assert.equal(events.at(-1).type, 'atlas-packs-change');
  assert.equal(mine.defaultName(), 'My pack', 'the default name is free until a pack takes it');
  mine.save({slots: {}});
  assert.equal(mine.list().at(-1).name, 'My pack');
  assert.equal(mine.defaultName(), 'My pack 2');
  mine.remove(mine.list().at(-1).id);

  // One tap: all five settings, active, and the curated packs show none.
  mine.apply(saved.id);
  assert.deepEqual(palette.get(), {classes: {distance: 'barn', fairway: 'navy', mid: 'spring', putter: 'amethyst'}, accent: 'coral', stamp: {ink: 'auto', finish: 'flat'}});
  assert.equal(mine.active(), saved.id);
  assert.equal(palette.pack(), null);
  assert.equal(palette.classColor('distance'), '#b33a2b', 'Black wears the Vintage anchor');
  assert.equal(palette.classColor('distance', 'paper'), '#9e2518', 'Paper the deepened value: the theme variant flows through');
  assert.deepEqual(Object.keys(JSON.parse(store.get('disc-atlas-display'))), ['classes', 'accent', 'stamp'], 'the setting keeps its shape');

  // Away and back.
  palette.applyPack('jewel');
  assert.equal(mine.active(), null);assert.equal(palette.pack(), 'jewel');
  mine.apply(saved.id);
  assert.equal(mine.active(), saved.id);

  // A tweak is the player's own mix; the saved pack does not move.
  palette.setClass('mid', 'leaf');
  assert.equal(mine.active(), null);
  assert.deepEqual(mine.list()[0].slots, slots, 'the saved pack is unmutated');
  assert.equal(mine.list()[0].classes.mid, 'spring');
  mine.apply(saved.id);
  assert.equal(palette.get().classes.mid, 'spring');

  // Edit one slot in place.
  const edited = mine.save({id: saved.id, name: 'Sunday doubles', slots: {...slots, mid: 'pastel'}});
  assert.equal(edited.id, saved.id);assert.equal(mine.list().length, 1);
  assert.equal(edited.classes.mid, 'seafoam');
  assert.equal(mine.active(), null, 'an edit is not applied until the pack is');
  mine.apply(saved.id);
  assert.equal(palette.get().classes.mid, 'seafoam');

  // Delete the active pack: the colors stay on as a mix.
  const before = store.get('disc-atlas-display');
  assert.equal(mine.remove(saved.id), true);
  assert.equal(mine.active(), null);
  assert.equal(store.get('disc-atlas-display'), before, 'the colors are untouched');
  assert.equal(store.has('disc-atlas-packs'), false, 'the last pack gone, its key is gone');
  assert.equal(mine.remove(saved.id), false);
});

test('Your packs persist per browser, tolerate edits, and never carry the colorblind label', () => {
  const first = loadPalette();
  const a = first.palette.personal.save({name: 'A', slots: {distance: 'classic', fairway: 'classic', mid: 'classic', putter: 'classic', accent: 'classic'}});
  first.palette.personal.apply(a.id);
  const packs = first.store.get('disc-atlas-packs'), display = first.store.get('disc-atlas-display') ?? null;
  assert.equal(display, null, 'all-Classic is the default, so the setting stays unsaved');
  const again = loadPalette({stored: display});
  // (loadPalette seeds only the setting; carry the packs key over by hand.)
  const source = fs.readFileSync(new URL('../public/display-palette.js', import.meta.url), 'utf8');
  const store = new Map([['disc-atlas-packs', packs]]), window = {dispatchEvent() {}, localStorage: {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)}};
  vm.runInNewContext(source, {window, document: {documentElement: {dataset: {theme: 'light'}}, createElement: () => ({}), head: {append() {}}}, localStorage: window.localStorage, CustomEvent: class {}, JSON, Object});
  assert.equal(window.DisplayPalette.personal.list()[0].name, 'A');
  assert.equal(window.DisplayPalette.personal.active(), a.id, 'the applied pack is still on after a reload');
  assert.equal(again.palette.personal.list().length, 0, 'another browser has none');
  // An edited store keeps what it can: bad ids and duplicates drop, bad slots take Classic's, names are cleaned.
  const edited = new Map([['disc-atlas-packs', JSON.stringify({packs: [{id: 'pok', name: 'x'.repeat(80), slots: {distance: '#123456', accent: 'jewel'}}, {id: 'pok', name: 'dup'}, {id: '../evil', name: 'bad'}, null], applied: 'nope'})]]);
  const w2 = {dispatchEvent() {}, localStorage: {getItem: k => edited.get(k) ?? null, setItem: (k, v) => edited.set(k, String(v)), removeItem: k => edited.delete(k)}};
  vm.runInNewContext(source, {window: w2, document: {documentElement: {dataset: {theme: 'light'}}, createElement: () => ({}), head: {append() {}}}, localStorage: w2.localStorage, CustomEvent: class {}, JSON, Object});
  const list = w2.DisplayPalette.personal.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].name.length, 32);
  assert.deepEqual(list[0].slots, {distance: 'classic', fairway: 'classic', mid: 'classic', putter: 'classic', accent: 'jewel'});
  assert.equal(w2.DisplayPalette.personal.active(), null);
  assert.ok(list.every(p => !('colorblindSafe' in p)), 'no personal pack carries the label');
  assert.equal(loadPalette({storage: false}).palette.personal.save({name: 'Session', slots: {}}).name, 'Session', 'storage off: a session-only pack');
});

test('Reset puts the colors back and keeps the player\'s packs', () => {
  const {palette, store} = loadPalette();
  const p = palette.personal.save({slots: {distance: 'neon', fairway: 'neon', mid: 'neon', putter: 'neon', accent: 'neon'}});
  palette.personal.apply(p.id);
  assert.equal(palette.pack(), 'neon', 'all five from Neon resolve to Neon itself');
  assert.equal(palette.personal.active(), p.id, 'and the personal pack is the one shown on');
  palette.reset();
  assert.equal(palette.isDefault(), true);
  assert.equal(palette.personal.active(), null);
  assert.equal(palette.personal.list().length, 1);
  assert.equal(JSON.parse(store.get('disc-atlas-packs')).applied, null);
});

test('One tap applies a pack; a tweak afterwards leaves it as your own mix', () => {
  const {palette, store, events} = loadPalette();
  assert.equal(palette.pack(), 'classic', 'the defaults are Classic');
  palette.applyPack('harbor');
  assert.deepEqual(palette.get(), {classes: {distance: 'coral', fairway: 'navy', mid: 'teal', putter: 'lavender'}, accent: 'aqua', stamp: {ink: 'auto', finish: 'flat'}});
  assert.equal(palette.pack(), 'harbor');
  assert.equal(events.length, 1, 'one change, one event');
  palette.setClass('mid', 'leaf');
  assert.equal(palette.pack(), null);
  assert.equal(JSON.parse(store.get('disc-atlas-display')).classes.mid, 'leaf');
  palette.applyPack('classic');
  assert.equal(store.has('disc-atlas-display'), false, 'Classic is the default, so nothing is saved');
  palette.applyPack('no-such-pack');
  assert.equal(palette.pack(), 'classic');
});

test('Stamps: curated inks and finishes; untouched, every stamp is today\'s', () => {
  const {palette} = loadPalette();
  assert.equal(catalog.inks[0].id, 'auto');assert.equal(catalog.inks[0].hex, null, 'Auto is today\'s ink, chosen by the plastic');
  assert.ok(catalog.inks.length >= 8 && catalog.inks.length <= 12);
  for (const ink of catalog.inks.slice(1)) assert.match(ink.hex, /^#[0-9a-f]{6}$/);
  assert.equal(catalog.finishes.map(f => f.id).join(), 'flat,foil,rainbow,shatter,spin');
  assert.equal(Object.keys(catalog.finishes[0]).sort().join(), 'id,label', 'Flat carries no material change');
  for (const f of catalog.finishes.slice(1)) {
    assert.equal(f.metalness, 1, `${f.id}: a foil is metal`);
    assert.ok(f.roughness > 0 && f.roughness < .5, `${f.id}: polished to satin`);
    assert.ok(f.still > 0, `${f.id}: has a still strength for atlas markers`);
  }
  assert.ok(catalog.finishes.filter(f => f.iridescence).length >= 3, 'a rainbow family');
  assert.ok(catalog.finishes.filter(f => f.pattern).length >= 2, 'patterned foils');
  assert.equal(palette.stampStyle(), null, 'default: nothing to restyle');
});

test('Stamp choices persist with the rest, ignore anything uncurated, and leave packs alone', () => {
  const {palette, store} = loadPalette();
  palette.setStamp({ink: 'gold', finish: 'foil'});
  const style = palette.stampStyle();
  assert.equal(style.ink, '#d6a83a');assert.equal(style.inkId, 'gold');assert.equal(style.finish.id, 'foil');
  assert.deepEqual(JSON.parse(store.get('disc-atlas-display')).stamp, {ink: 'gold', finish: 'foil'});
  palette.setStamp({ink: '#ff00ff', finish: 'chrome'});
  assert.deepEqual(palette.get().stamp, {ink: 'gold', finish: 'foil'}, 'no free ink, no invented finish');
  palette.applyPack('sunset');
  assert.deepEqual(palette.get().stamp, {ink: 'gold', finish: 'foil'}, 'a pack sets colors, not stamps');
  assert.equal(palette.pack(), 'sunset');
  palette.setStamp({ink: 'auto'});
  assert.equal(palette.stampStyle().ink, null, 'Auto ink under a foil keeps the plastic-chosen ink');
  assert.equal(palette.css(palette.get()).includes('stamp'), false, 'stamps write no CSS');
  palette.reset();
  assert.equal(palette.stampStyle(), null);
  assert.equal(store.has('disc-atlas-display'), false);
});

test('Every theme in theme.js wears a swatch tone, and the same one theme.js gives it', () => {
  const source = fs.readFileSync(new URL('../public/theme.js', import.meta.url), 'utf8');
  const themes = Object.fromEntries([...source.matchAll(/(\w+): Object\.freeze\(\{label: '[^']+', tone: '(light|dark)'/g)].map(m => [m[1], m[2]]));
  assert.deepEqual(Object.keys(themes), ['light', 'paper', 'midnight', 'charcoal', 'dusk', 'black']);
  assert.equal(JSON.stringify(catalog.tones), JSON.stringify(themes));
});
