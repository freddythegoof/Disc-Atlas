// Display customization in the real site (docs/display-customization.md): the Appearance sheet, every
// class-color consumer agreeing with the palette module, the accent in the bag and the top bar, persistence like the
// theme, and the default left exactly as it was. Run with `node tests/display-customization-browser.mjs`.
import assert from 'node:assert/strict';
import {startHarness} from './display-harness.mjs';

const h = await startHarness();
const {page, base} = h;
const CLASSIC = {light: {distance: '#ce8a00', fairway: '#0072b2', mid: '#008c67', putter: '#bc719b'}, dark: {distance: '#e6a139', fairway: '#0072b2', mid: '#009e73', putter: '#cc79a7'}};
const settle = (ms = 400) => page.waitForTimeout(ms);
const tokens = () => page.evaluate(() => {
  const css = getComputedStyle(document.documentElement), read = n => css.getPropertyValue('--' + n).trim();
  return {root: {distance: read('distance'), fairway: read('fairway'), mid: read('mid'), putter: read('putter')}, colors: {...colors},
    style: document.getElementById('display-palette')?.textContent ?? null, stored: localStorage.getItem('disc-atlas-display')};
});
// Every class-colored surface, read back from the page: atlas markers, legend, chips, directory rows.
const consumers = () => page.evaluate(() => {
  const types = {Putter: 'putter', Midrange: 'mid', Fairway: 'fairway', Distance: 'distance'};
  const markers = [...document.querySelectorAll('.atlas-marker')].filter(n => n.discColor && !n.classList.contains('is-mine') && !n.classList.contains('brand-view'))
    .map(n => ({type: Object.entries(types).find(([label]) => (n.getAttribute('aria-label') || '').includes(label))?.[1], color: n.discColor})).filter(m => m.type);
  const rgb = value => { const probe = document.createElement('i'); probe.style.color = value; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; };
  const chip = type => getComputedStyle(document.querySelector(`#typeChips button[data-type="${type}"]`)).getPropertyValue('--chip-dot').trim();
  const legend = type => getComputedStyle(document.querySelector(`#legend .dot.${type}`)).backgroundColor;
  return {markers, chips: Object.fromEntries(Object.values(types).map(t => [t, rgb(chip(t))])), legend: Object.fromEntries(Object.values(types).map(t => [t, legend(t)])),
    expected: Object.fromEntries(Object.values(types).map(t => [t, rgb(DisplayPalette.classColor(t))]))};
});
const agree = async label => {
  const c = await consumers();
  assert.ok(c.markers.length >= 8, `${label}: markers to check`);
  for (const m of c.markers) assert.equal(m.color, await page.evaluate(t => DisplayPalette.classColor(t), m.type), `${label}: ${m.type} marker`);
  for (const t of Object.keys(c.expected)) {
    assert.equal(c.chips[t], c.expected[t], `${label}: ${t} type chip`);
    assert.equal(c.legend[t], c.expected[t], `${label}: ${t} legend dot`);
  }
};
const openSheet = async () => {
  await page.locator('#siteMenuButton').click();
  await page.locator('[data-appearance-open]').click();
  await page.locator('#appearanceDialog[open]').waitFor();
};
const pick = (row, id) => page.locator(`#appearanceDialog [data-row="${row}"] [data-swatch="${id}"]`).click();

try {
  // --- Signed out, untouched: exactly today's palette, nothing written, nothing saved.
  await page.goto(base + '/');
  await page.locator('.atlas-marker').first().waitFor();await settle(1200);
  let t = await tokens();
  assert.equal(t.style, null, 'untouched: no palette style at all');
  assert.equal(t.stored, null, 'untouched: nothing saved');
  assert.deepEqual(t.root, CLASSIC.light, 'untouched: Plan 06C tokens');
  assert.deepEqual({putter: t.colors.putter, mid: t.colors.mid, fairway: t.colors.fairway, distance: t.colors.distance}, CLASSIC.light, 'the atlas reads 06C');
  await agree('default');

  // --- The Appearance home: beside the theme, in the site menu.
  const menu = await page.evaluate(() => [...document.querySelectorAll('#siteMenu .site-menu-themes')][0].textContent);
  assert.match(menu, /Light.*Midnight.*Charcoal.*Black.*Appearance/s, 'Appearance sits right under the theme radios');
  await openSheet();
  const sheet = await page.evaluate(() => ({
    rows: [...document.querySelectorAll('#appearanceDialog [data-row]')].map(r => [r.dataset.row, r.querySelectorAll('[role="radio"]').length, r.querySelector('[aria-checked="true"]')?.dataset.swatch]),
    theme: document.querySelector('#appearanceDialog [data-theme-option][aria-checked="true"]')?.dataset.themeOption,
    inputs: document.querySelectorAll('#appearanceDialog input').length,
    reset: document.querySelector('[data-appearance-reset]').disabled
  }));
  assert.deepEqual(sheet.rows, [['distance', 13, 'classic'], ['fairway', 13, 'classic'], ['mid', 12, 'classic'], ['putter', 13, 'classic'], ['accent', 11, 'lime'], ['ink', 11, 'auto'], ['finish', 5, 'flat']]);
  assert.equal(sheet.theme, 'light');
  assert.equal(sheet.inputs, 0, 'no free color input anywhere');
  assert.equal(sheet.reset, true, 'Reset is idle at the defaults');

  // --- Mix and match: the atlas, legend, chips and directory follow at once.
  await pick('distance', 'ember');await pick('putter', 'lavender');await pick('accent', 'violet');
  t = await tokens();
  assert.deepEqual(t.root, {...CLASSIC.light, distance: '#cc5824', putter: '#ae96da'});
  assert.deepEqual(JSON.parse(t.stored), {classes: {distance: 'ember', fairway: 'classic', mid: 'classic', putter: 'lavender'}, accent: 'violet', stamp: {ink: 'auto', finish: 'flat'}});
  assert.equal(await page.locator('#appearanceDialog [data-row="distance"] output').innerText(), 'Ember');
  const preview = await page.evaluate(() => ({strip: getComputedStyle(document.querySelector('.appearance-strip .clean-disc')).getPropertyValue('--disc-color').trim(),
    fill: getComputedStyle(document.querySelector('.appearance-bag-add')).backgroundColor}));
  assert.equal(preview.fill, 'rgb(206, 192, 255)', 'the bag-glow preview wears the violet accent');
  // The sheet's Done button follows at once, with the sheet still open (past its .18s background transition); the
  // rest of the sheet keeps the root lime.
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#appearanceDialog [data-appearance-close].primary')).backgroundColor === 'rgb(206, 192, 255)', null, {timeout: 1000}).catch(() => {});
  assert.deepEqual(await page.evaluate(() => ({done: getComputedStyle(document.querySelector('#appearanceDialog [data-appearance-close].primary')).backgroundColor,
    sheet: getComputedStyle(document.getElementById('appearanceDialog')).getPropertyValue('--lime').trim()})), {done: 'rgb(206, 192, 255)', sheet: '#3f6212'});
  await page.keyboard.press('Escape');await settle(1200);
  await agree('mixed');
  // The accent reaches the bag and the top bar (docs/accent-follows-appearance.md); the atlas keeps the Disc Atlas lime.
  const accent = await page.evaluate(() => ({bag: getComputedStyle(document.getElementById('myBagView')).getPropertyValue('--lime').trim(),
    header: getComputedStyle(document.querySelector('body>header')).getPropertyValue('--lime').trim(),
    nav: getComputedStyle(document.querySelector('header nav button.active')).backgroundColor,
    root: getComputedStyle(document.documentElement).getPropertyValue('--lime').trim(), toolbar: getComputedStyle(document.getElementById('filtersToggle')).getPropertyValue('--lime').trim(),
    sheet: getComputedStyle(document.getElementById('bagModelDialog')).getPropertyValue('--accent-fill').trim()}));
  assert.deepEqual(accent, {bag: '#61489b', header: '#61489b', nav: 'rgb(206, 192, 255)', root: '#3f6212', toolbar: '#3f6212', sheet: '#cec0ff'});

  // The detail viewer: a catalog disc takes its class color, and follows a change while open.
  await page.evaluate(() => { window.syncs = []; const sync = Disc3D.sync; Disc3D.sync = (panel, d, props) => { syncs.push({id: d.id, color: props.color}); return sync(panel, d, props); }; });
  const destroyer = await page.evaluate(() => { const d = discs.find(d => d.name === 'Destroyer' && d.brand === 'Innova'); select(d); return d.id; });
  await settle(600);
  assert.equal((await page.evaluate(() => syncs.at(-1))).color, '#cc5824', 'the viewer opens in Ember');
  await page.evaluate(() => DisplayPalette.setClass('distance', 'marigold'));await settle(300);
  assert.deepEqual(await page.evaluate(() => syncs.at(-1)), {id: destroyer, color: '#d8aa32'}, 'and repaints when the palette changes');
  await page.evaluate(() => DisplayPalette.setClass('distance', 'ember'));

  // The directory rows bake their color in when they render; a change re-renders them.
  await page.locator('#listTab').click();await page.locator('#rows .directory-row').first().waitFor();
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#rows .disc-thumbnail')].slice(0, 40).map(n => [typeOf(discs.find(d => d.id === n.dataset.discThumbnail)), n.dataset.plateColor]));
  for (const [type, color] of await rows()) assert.equal(color, await page.evaluate(t => DisplayPalette.classColor(t), type), `directory ${type} row`);
  await page.evaluate(() => DisplayPalette.setClass('fairway', 'glacier'));
  for (const [type, color] of await rows()) assert.equal(color, await page.evaluate(t => DisplayPalette.classColor(t), type), `directory ${type} row after a change`);
  await page.evaluate(() => DisplayPalette.setClass('fairway', 'classic'));
  await page.locator('#mapTab').click();await settle(800);

  // --- Persistence, like the theme: applied before first paint on the next visit, per theme tone.
  await page.reload();await page.locator('.atlas-marker').first().waitFor();
  const early = await page.evaluate(() => {
    const style = document.getElementById('display-palette'), nodes = [...document.head.children];
    return {inHead: style?.parentNode === document.head, beforeSheets: nodes.indexOf(style) < nodes.findIndex(n => n.matches('link[href="cosmic.css"]'))};
  });
  assert.deepEqual(early, {inHead: true, beforeSheets: true}, 'the style is written during head parsing, before the stylesheets and first paint');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#appearanceDialog [data-appearance-close].primary')).backgroundColor), 'rgb(206, 192, 255)', 'Done keeps the accent after a reload');
  assert.deepEqual((await tokens()).root, {...CLASSIC.light, distance: '#cc5824', putter: '#ae96da'});
  await page.locator('#siteMenuButton').click();await page.locator('#siteMenu [data-theme-choice="midnight"]').click();await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'midnight' && !document.documentElement.classList.contains('theme-switching'));await settle(800);
  assert.deepEqual((await tokens()).root, {...CLASSIC.dark, distance: '#e06b39', putter: '#c1a9ee'}, 'Midnight wears each swatch\'s dark value');
  await agree('mixed, midnight');
  assert.equal(await page.evaluate(() => localStorage.getItem('disc-atlas-theme')), 'midnight', 'the theme keeps its own key');

  // --- Keyboard: arrows move the choice within a row, as native radios do. The sheet's theme control drives
  // the site menu's radios.
  await openSheet();
  assert.equal(await page.evaluate(() => document.querySelector('#appearanceDialog [data-theme-option="midnight"]').getAttribute('aria-checked')), 'true');
  await page.locator('#appearanceDialog [data-row="fairway"] [aria-checked="true"]').focus();
  await page.keyboard.press('ArrowRight');await settle(100);
  assert.equal(await page.evaluate(() => DisplayPalette.get().classes.fairway), 'sky');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.swatch), 'sky');
  await page.locator('#appearanceDialog [data-theme-option="charcoal"]').click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'charcoal' && localStorage.getItem('disc-atlas-theme') === 'charcoal');

  // --- Reset to defaults: 06C and today's lime again, the key forgotten.
  await page.locator('[data-appearance-reset]').click();await settle(200);
  t = await tokens();
  assert.equal(t.style, null);assert.equal(t.stored, null);
  assert.deepEqual(t.root, CLASSIC.dark);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('body>header')).getPropertyValue('--lime').trim()), '#a3e635', 'the top bar is lime again');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#appearanceDialog [data-appearance-close].primary')).backgroundColor), 'rgb(163, 230, 53)', 'and so is Done');
  assert.equal(await page.locator('[data-appearance-reset]').isDisabled(), true);
  await page.locator('#appearanceDialog [data-appearance-close].primary').click();
  await agree('reset');
  await page.locator('#siteMenuButton').click();await page.locator('#siteMenu [data-theme-choice="light"]').click();await page.keyboard.press('Escape');

  // --- Packs: one tap sets four classes and the accent; a tweak after it is the player's own mix.
  await openSheet();
  const packs = await page.evaluate(() => [...document.querySelectorAll('#appearanceDialog [data-pack]')].map(b => [b.dataset.pack, b.getAttribute('aria-checked'), !!b.querySelector('.appearance-pack-tag')]));
  assert.deepEqual(packs, [['classic', 'true', true], ['harbor', 'false', true], ['sunset', 'false', true], ['field', 'false', false], ['floodlight', 'false', true],
    ['neon', 'false', false], ['pastel', 'false', false], ['vintage', 'false', false], ['jewel', 'false', false]]);
  await page.locator('#appearanceDialog [data-pack="harbor"]').click();
  assert.deepEqual(await page.evaluate(() => DisplayPalette.get()), {classes: {distance: 'coral', fairway: 'navy', mid: 'teal', putter: 'lavender'}, accent: 'aqua', stamp: {ink: 'auto', finish: 'flat'}});
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#appearanceDialog [data-row] [aria-checked="true"]')].map(b => b.dataset.swatch)), ['coral', 'navy', 'teal', 'lavender', 'aqua', 'auto', 'flat'], 'the rows show what the pack chose, and stamps are untouched');
  assert.equal(await page.locator('#appearanceDialog [data-pack-name]').innerText(), 'Harbor');
  await pick('mid', 'leaf');
  assert.equal(await page.locator('#appearanceDialog [data-pack-name]').innerText(), 'Your mix');
  assert.equal(await page.locator('#appearanceDialog [data-pack][aria-checked="true"]').count(), 0);
  await page.locator('#appearanceDialog [data-pack="sunset"]').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(() => DisplayPalette.pack()), 'field', 'arrow keys move between packs');
  await page.keyboard.press('Escape');await settle(1200);
  await agree('Field pack');
  await page.evaluate(() => DisplayPalette.reset());await settle(300);

  // --- The bottom row (docs/bottom-row-packs-variety.md): four recolored packs under a plain caption, then "+ Your pack".
  await openSheet();
  const packRows = await page.evaluate(() => {
    const list = document.querySelector('#appearanceDialog [data-appearance-packs]'), caption = list.querySelector('[data-pack-row-caption]');
    const top = selector => Math.round(list.querySelector(selector).getBoundingClientRect().top), pack = id => top(`[data-pack="${id}"]`);
    return {caption: caption?.textContent, before: caption?.previousElementSibling?.dataset.pack, after: caption?.nextElementSibling?.dataset.pack,
      first: new Set(['classic', 'harbor', 'sunset', 'field', 'floodlight'].map(pack)).size,
      second: new Set([...['neon', 'pastel', 'vintage', 'jewel'].map(pack), top('[data-pack-new]')]).size,
      below: pack('neon') > pack('floodlight'), last: list.lastElementChild.matches('[data-pack-new]'), grayscale: !!list.querySelector('[data-pack="grayscale"]'),
      mine: document.querySelector('#appearanceDialog [data-appearance-mine]').hidden};
  });
  assert.deepEqual(packRows, {caption: 'More looks, chosen for variety. Any that are also colorblind-safe say so.', before: 'floodlight', after: 'neon', first: 1, second: 1, below: true, last: true, grayscale: false, mine: true},
    'two rows of five on desktop, the second ending in "+ Your pack"; no Grayscale; no "Your packs" until one exists');
  await page.locator('#appearanceDialog [data-pack="floodlight"]').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(() => DisplayPalette.pack()), 'neon', 'arrow keys cross into the second row');
  // Each recolored pack: one tap sets all five settings, the rows show them, and the root and atlas wear them.
  const RECOLORED = {
    neon: [{distance: 'volt', fairway: 'cyan', mid: 'spring', putter: 'fuchsia'}, 'blaze', {distance: '#c1b102', fairway: '#07c3da', mid: '#01d06b', putter: '#da49b1'}, 'rgb(255, 92, 0)'],
    pastel: [{distance: 'peach', fairway: 'powder', mid: 'seafoam', putter: 'lilac'}, 'pink', {distance: '#d9a16c', fairway: '#78b5e5', mid: '#7ac096', putter: '#ba9ee7'}, 'rgb(255, 175, 212)'],
    vintage: [{distance: 'barn', fairway: 'slate', mid: 'olive', putter: 'mustard'}, 'parchment', {distance: '#9e2518', fairway: '#2d5a6c', mid: '#696c35', putter: '#c5912a'}, 'rgb(232, 220, 195)'],
    jewel: [{distance: 'ruby', fairway: 'sapphire', mid: 'classic', putter: 'amethyst'}, 'gold', {distance: '#bf0136', fairway: '#0055cb', mid: '#008c67', putter: '#6a15aa'}, 'rgb(248, 194, 13)']
  };
  for (const [id, [classes, accent, root, fill]] of Object.entries(RECOLORED)) {
    await page.locator(`#appearanceDialog [data-pack="${id}"]`).click();
    assert.deepEqual(await page.evaluate(() => DisplayPalette.get()), {classes, accent, stamp: {ink: 'auto', finish: 'flat'}}, `${id}: all five settings`);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#appearanceDialog [data-row] [aria-checked="true"]')].map(b => b.dataset.swatch)), [...Object.values(classes), accent, 'auto', 'flat'], `${id}: shown in the rows`);
    assert.deepEqual((await tokens()).root, root, `${id}: Light wears the deepened values`);
    assert.equal(await page.locator('#appearanceDialog [data-pack-name]').innerText(), id[0].toUpperCase() + id.slice(1));
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.appearance-bag-add')).backgroundColor), fill, `${id}: the preview wears the accent`);
  }
  await page.locator('#appearanceDialog [data-pack="neon"]').click();
  await pick('putter', 'pearl');
  assert.equal(await page.locator('#appearanceDialog [data-pack-name]').innerText(), 'Your mix', 'a tweak makes it your own');
  assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('disc-atlas-display'))).classes.putter, 'pearl');
  await page.locator('#appearanceDialog [data-pack="vintage"]').click();
  await page.keyboard.press('Escape');await settle(1200);
  await agree('Vintage pack');
  // Black wears the anchors exactly.
  await page.locator('#siteMenuButton').click();await page.locator('#siteMenu [data-theme-choice="black"]').click();await page.keyboard.press('Escape');await settle(1200);
  assert.deepEqual((await tokens()).root, {distance: '#b33a2b', fairway: '#3e6b7e', mid: '#7a7e46', putter: '#d9a441'});
  await agree('Vintage pack, Black');
  await page.locator('#siteMenuButton').click();await page.locator('#siteMenu [data-theme-choice="light"]').click();await page.keyboard.press('Escape');
  await page.evaluate(() => DisplayPalette.reset());await settle(300);

  // --- Build your own pack (slot-locked), end to end.
  await openSheet();
  const rootNow = async () => ({...(await tokens()), colors: null});
  const untouched = await rootNow();
  await page.locator('#appearanceDialog [data-pack-new]').click();
  await page.locator('#packBuilderDialog[open]').waitFor();
  const builder = await page.evaluate(() => ({
    name: document.querySelector('#packBuilderDialog [data-builder-name]').value,
    slots: [...document.querySelectorAll('#packBuilderDialog [data-slot]')].map(f => [f.dataset.slot, [...f.querySelectorAll('[data-source]')].map(b => b.dataset.source).join()]),
    labels: [...document.querySelectorAll('#packBuilderDialog [data-slot="putter"] [data-source] span')].map(s => s.textContent).join(),
    colorInputs: document.querySelectorAll('#packBuilderDialog input:not([data-builder-name])').length
  }));
  const CURATED = 'classic,harbor,sunset,field,floodlight,neon,pastel,vintage,jewel';
  assert.deepEqual(builder, {name: 'My pack', slots: ['distance', 'fairway', 'mid', 'putter', 'accent'].map(s => [s, CURATED]),
    labels: 'Classic,Harbor,Sunset,Field,Floodlight,Neon,Pastel,Vintage,Jewel', colorInputs: 0}, 'five slots, each offering the nine curated packs by name, no free color');
  // Slot-locked: each choice in a slot is that slot's swatch from the named pack.
  const offered = await page.evaluate(() => [...document.querySelectorAll('#packBuilderDialog [data-slot]')].every(f => [...f.querySelectorAll('[data-source]')].every(b => {
    const pack = DisplayPalette.catalog.packs.find(p => p.id === b.dataset.source), slot = f.dataset.slot, tone = DisplayPalette.toneOf();
    const hex = slot === 'accent' ? DisplayPalette.catalog.accents.find(a => a.id === pack.accent).chip : DisplayPalette.catalog.classes.find(c => c.key === slot).swatches.find(s => s.id === pack.classes[slot])[tone];
    const probe = document.createElement('i'); probe.style.color = hex; document.body.append(probe); const want = getComputedStyle(probe).color; probe.remove();
    return getComputedStyle(b.querySelector('i')).backgroundColor === want;
  })));
  assert.equal(offered, true, 'every choice shows its own slot\'s color from its pack');
  const choose = (slot, source) => page.locator(`#packBuilderDialog [data-slot="${slot}"] [data-source="${source}"]`).click();
  // Cancel mid-build: the live preview moved, the appearance did not.
  await choose('distance', 'neon');await choose('putter', 'jewel');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#packBuilderDialog [data-builder-disc="distance"]')).getPropertyValue('--disc-color').trim()), '#c1b102', 'the builder previews Volt');
  await page.locator('#packBuilderDialog [data-builder-cancel].pill-button').click();
  assert.deepEqual(await rootNow(), untouched, 'Cancel leaves the appearance exactly as it was');
  assert.equal(await page.evaluate(() => localStorage.getItem('disc-atlas-packs')), null, 'and saves nothing');
  assert.equal(await page.evaluate(() => document.querySelector('#appearanceDialog [data-appearance-mine]').hidden), true);
  // Mix four curated packs (Vintage is recolored), name it, save: it is stored by source pack and applied.
  await page.locator('#appearanceDialog [data-pack-new]').click();
  await choose('distance', 'vintage');await choose('fairway', 'harbor');await choose('mid', 'neon');await choose('putter', 'jewel');await choose('accent', 'sunset');
  await page.locator('#packBuilderDialog [data-builder-name]').fill('Sunday doubles');
  await page.locator('#packBuilderDialog [data-builder-save]').click();
  const SLOTS = {distance: 'vintage', fairway: 'harbor', mid: 'neon', putter: 'jewel', accent: 'sunset'}, LOOK = {distance: 'barn', fairway: 'navy', mid: 'spring', putter: 'amethyst'};
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('disc-atlas-packs')));
  assert.deepEqual(stored.packs.map(p => [p.name, p.slots]), [['Sunday doubles', SLOTS]]);
  const mineId = stored.packs[0].id;
  assert.deepEqual(await page.evaluate(() => DisplayPalette.get()), {classes: LOOK, accent: 'coral', stamp: {ink: 'auto', finish: 'flat'}});
  const tile = await page.evaluate(() => ({hidden: document.querySelector('#appearanceDialog [data-appearance-mine]').hidden, tiles: [...document.querySelectorAll('#appearanceDialog [data-mine-pack]')].map(b => [b.textContent, b.getAttribute('aria-checked'), b.querySelectorAll('.appearance-pack-dots i').length, !!b.querySelector('.appearance-pack-tag')]),
    curatedOn: document.querySelectorAll('#appearanceDialog [data-pack][aria-checked="true"]').length, name: document.querySelector('#appearanceDialog [data-pack-name]').textContent, curated: document.querySelectorAll('#appearanceDialog [data-pack]').length}));
  assert.deepEqual(tile, {hidden: false, tiles: [['Sunday doubles', 'true', 5, false]], curatedOn: 0, name: 'Sunday doubles', curated: 9}, 'its own tile, on, no colorblind label; the curated rows unchanged');
  // The same personal pack on Black and on Paper, never rebuilt: each slot wears its source pack's value for the theme.
  const MINE_LIGHT = {distance: '#9e2518', fairway: '#1c548d', mid: '#01d06b', putter: '#6a15aa'};
  assert.deepEqual((await tokens()).root, MINE_LIGHT, 'Light: the deepened values');
  const theme = async id => { await page.locator('#siteMenuButton').click(); await page.locator(`#siteMenu [data-theme-choice="${id}"]`).click(); await page.keyboard.press('Escape'); await settle(1200); };
  await page.keyboard.press('Escape');await settle(300);
  await theme('black');
  assert.deepEqual((await tokens()).root, {distance: '#b33a2b', fairway: '#255d96', mid: '#00ff85', putter: '#7b2cbf'}, 'Black: the dark values (the anchors), same pack');
  assert.equal(await page.evaluate(() => DisplayPalette.personal.active()), mineId, 'still the pack on, on Black');
  await agree('personal pack, Black');
  await theme('paper');
  assert.deepEqual((await tokens()).root, MINE_LIGHT, 'Paper: the deepened values, same pack, not rebuilt');
  assert.equal(await page.evaluate(() => DisplayPalette.personal.active()), mineId, 'still the pack on, on Paper');
  await agree('personal pack, Paper');
  await theme('light');
  await openSheet();
  // Away and back, in one tap each.
  await page.locator('#appearanceDialog [data-pack="harbor"]').click();
  assert.equal(await page.evaluate(() => DisplayPalette.personal.active()), null);
  await page.locator(`#appearanceDialog [data-mine-pack="${mineId}"]`).click();
  assert.deepEqual((await page.evaluate(() => DisplayPalette.get())).classes, LOOK, 'one tap brings all five back');
  assert.equal(await page.locator(`#appearanceDialog [data-mine-pack="${mineId}"]`).getAttribute('aria-checked'), 'true');
  // Edit one slot: the builder opens on the pack, Save rewrites it and applies it.
  await page.locator(`#appearanceDialog [data-mine-edit="${mineId}"]`).click();
  assert.equal(await page.locator('#packBuilderDialog h2').innerText(), 'Edit your pack');
  assert.equal(await page.locator('#packBuilderDialog [data-slot="distance"] [aria-checked="true"]').getAttribute('data-source'), 'vintage');
  await choose('mid', 'pastel');
  await page.locator('#packBuilderDialog [data-builder-save]').click();
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('disc-atlas-packs'))).packs.map(p => [p.id, p.slots.mid]), [[mineId, 'pastel']], 'edited in place');
  assert.equal((await page.evaluate(() => DisplayPalette.get())).classes.mid, 'seafoam');
  // Tweak a swatch after applying: the player's own mix, and the saved pack does not move.
  await pick('distance', 'ember');
  assert.equal(await page.locator('#appearanceDialog [data-pack-name]').innerText(), 'Your mix');
  assert.equal(await page.locator(`#appearanceDialog [data-mine-pack="${mineId}"]`).getAttribute('aria-checked'), 'false');
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('disc-atlas-packs'))).packs[0].slots, {...SLOTS, mid: 'pastel'}, 'the saved pack is unmutated');
  // Reload: the pack is still there, and still applies.
  await page.keyboard.press('Escape');await page.reload();await page.locator('.atlas-marker').first().waitFor();
  await openSheet();
  await page.locator(`#appearanceDialog [data-mine-pack="${mineId}"]`).click();
  assert.equal(await page.locator('#appearanceDialog [data-pack-name]').innerText(), 'Sunday doubles');
  // Delete the active pack: it asks once; the colors stay on as a mix and the section goes.
  const applied = await rootNow();
  await page.locator(`#appearanceDialog [data-mine-delete="${mineId}"]`).click();
  assert.equal(await page.locator(`#appearanceDialog [data-mine="${mineId}"] [data-mine-confirm]`).isVisible(), true, 'Delete asks');
  await page.locator(`#appearanceDialog [data-mine="${mineId}"] [data-mine-delete-no]`).click();
  assert.equal(await page.evaluate(() => DisplayPalette.personal.list().length), 1, 'Keep keeps it');
  await page.locator(`#appearanceDialog [data-mine-delete="${mineId}"]`).click();
  await page.locator(`#appearanceDialog [data-mine-delete-yes="${mineId}"]`).click();
  const afterDelete = await rootNow();
  assert.deepEqual({root: afterDelete.root, stored: afterDelete.stored}, {root: applied.root, stored: applied.stored}, 'deleting the active pack leaves its colors on');
  assert.equal(await page.locator('#appearanceDialog [data-pack-name]').innerText(), 'Your mix');
  assert.equal(await page.evaluate(() => [document.querySelector('#appearanceDialog [data-appearance-mine]').hidden, localStorage.getItem('disc-atlas-packs')].join()), 'true,', 'no packs, no section, no key');
  await page.keyboard.press('Escape');await settle(1200);
  await agree('after deleting the active pack');
  await page.evaluate(() => DisplayPalette.reset());await settle(300);

  // --- Your packs by keyboard: every press applies a pack, and focus stays on that pack's tile (PR #101 review).
  await openSheet();
  const packIds = await page.evaluate(() => ['harbor', 'neon', 'jewel'].map((source, i) =>
    DisplayPalette.personal.save({name: `Keys ${i + 1}`, slots: Object.fromEntries(DisplayPalette.personal.slots.map(slot => [slot, source]))}).id));
  const mineFocus = () => page.evaluate(async () => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const tiles = [...document.querySelectorAll('#appearanceDialog [data-mine-pack]')], ids = list => list.map(b => b.dataset.minePack);
    return {focused: document.activeElement.dataset.minePack ?? document.activeElement.tagName, active: DisplayPalette.personal.active(),
      checked: ids(tiles.filter(b => b.getAttribute('aria-checked') === 'true')), tabStops: ids(tiles.filter(b => b.tabIndex === 0))};
  });
  const onPack = (id, message) => mineFocus().then(now => assert.deepEqual(now, {focused: id, active: id, checked: [id], tabStops: [id]}, message));
  await page.locator(`#appearanceDialog [data-mine-pack="${packIds[0]}"]`).focus();
  for (const [key, index] of [['Space', 0], ['ArrowRight', 1], ['ArrowDown', 2], ['ArrowRight', 0], ['ArrowLeft', 2], ['ArrowUp', 1], ['Home', 0], ['End', 2]]) {
    await page.keyboard.press(key);
    await onPack(packIds[index], `${key} lands on pack ${index + 1}, applied and focused`);
  }
  // A theme change repaints the tiles in place.
  const jewelDots = () => page.locator(`#appearanceDialog [data-mine-pack="${packIds[2]}"] [data-pack-class]`).evaluateAll(dots => dots.map(d => d.style.background).join());
  const siteTheme = async id => { await page.evaluate(id => document.querySelector(`#siteMenu [data-theme-choice="${id}"]`).click(), id); await settle(1200); };
  const lightDots = await jewelDots();
  await siteTheme('black');
  assert.notEqual(await jewelDots(), lightDots, 'Black repaints the tile');
  await onPack(packIds[2], 'and focus stays put');
  await siteTheme('light');
  assert.equal(await jewelDots(), lightDots, 'Light paints it back');
  // Creating, renaming and deleting packs rebuild the tiles; focus stays on the same pack, and the arrows still work.
  const mineNames = () => page.locator('#appearanceDialog [data-mine-pack] .appearance-pack-name').allInnerTexts();
  const extra = await page.evaluate(() => DisplayPalette.personal.save({name: 'Keys 4', slots: {}}).id);
  assert.deepEqual(await mineNames(), ['Keys 1', 'Keys 2', 'Keys 3', 'Keys 4']);
  await onPack(packIds[2], 'a new pack leaves focus where it was');
  await page.evaluate(id => { const p = DisplayPalette.personal.list().find(p => p.id === id); DisplayPalette.personal.save({id, name: 'Renamed', slots: p.slots}); }, packIds[2]);
  assert.deepEqual(await mineNames(), ['Keys 1', 'Keys 2', 'Renamed', 'Keys 4']);
  await onPack(packIds[2], 'so does a rename');
  await page.keyboard.press('ArrowRight');await onPack(extra, 'the arrows reach the new pack');
  await page.keyboard.press('ArrowLeft');await onPack(packIds[2], 'and come back');
  await page.evaluate(id => DisplayPalette.personal.remove(id), extra);
  assert.deepEqual(await mineNames(), ['Keys 1', 'Keys 2', 'Renamed']);
  await onPack(packIds[2], 'deleting another pack leaves focus where it was');
  await page.keyboard.press('ArrowRight');await onPack(packIds[0], 'and the arrows wrap around what is left');
  await page.evaluate(ids => ids.forEach(id => DisplayPalette.personal.remove(id)), packIds);
  await page.keyboard.press('Escape');
  await page.evaluate(() => DisplayPalette.reset());await settle(300);

  // --- Phone (390 px): Option A. Long rows wrap to two lines at full size; nothing spills out of the sheet.
  await page.setViewportSize({width: 390, height: 844});
  await openSheet();
  const phone = await page.evaluate(() => [...document.querySelectorAll('#appearanceDialog [data-appearance-classes] [data-row]')].map(r => {
    const buttons = [...r.querySelectorAll('[data-swatch]')].map(b => b.getBoundingClientRect()), box = r.querySelector('.appearance-swatches').getBoundingClientRect();
    return [r.dataset.row, new Set(buttons.map(b => Math.round(b.top))).size, Math.min(...buttons.map(b => Math.round(b.width))), Math.max(...buttons.map(b => b.right)) <= box.right + .5];
  }));
  assert.deepEqual(phone, [['distance', 2, 34, true], ['fairway', 2, 34, true], ['mid', 2, 34, true], ['putter', 2, 34, true], ['accent', 2, 34, true]], 'two lines each, 34 px swatches');
  assert.equal(await page.evaluate(() => { const d = document.getElementById('appearanceDialog'); return d.scrollWidth <= d.clientWidth; }), true, 'no sideways scroll');
  await page.locator('#appearanceDialog [data-pack="jewel"]').click();
  assert.equal(await page.locator('#appearanceDialog [data-pack-name]').innerText(), 'Jewel');
  await page.locator('#appearanceDialog [data-pack-new]').click();
  assert.equal(await page.evaluate(() => { const d = document.getElementById('packBuilderDialog'); return d.scrollWidth <= d.clientWidth && Math.min(...[...d.querySelectorAll('[data-source] i')].map(i => i.getBoundingClientRect().width)); }), 34, 'the builder fits a phone at full swatch size');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => [document.getElementById('packBuilderDialog').open, document.getElementById('appearanceDialog').open, DisplayPalette.pack()].join()), 'false,true,jewel', 'Escape cancels the builder only');
  await page.keyboard.press('Escape');
  await page.evaluate(() => DisplayPalette.reset());await settle(300);
  await page.setViewportSize({width: 1440, height: 1000});

  // --- Information pages do not load the palette: the About hero keeps its own clay.
  await page.evaluate(() => DisplayPalette.setClass('distance', 'brick'));
  for (const path of ['/about', '/privacy', '/terms']) {
    await page.goto(base + path);
    assert.equal(await page.evaluate(() => !window.DisplayPalette && !document.getElementById('display-palette')), true, `${path}: untouched`);
  }

  // --- Signed in with a bag: bag discs keep their own colors; class color reaches the bag's chips; the
  // accent reaches the bag's glow, controls and 3D outline; owned discs on the personalized atlas keep theirs.
  await h.signIn();await h.seedBag();
  await page.goto(base + '/?bag=1');await page.waitForFunction(() => document.querySelector('#bagScene')?.dataset.phase === 'open');await settle(1500);
  const bag = () => page.evaluate(() => ({
    discs: [...document.querySelectorAll('.bag-physical-disc')].map(n => n.style.getPropertyValue('--disc-color')).filter(Boolean).sort(),
    chip: getComputedStyle(document.querySelector('.bag-type-out button[data-type-out="distance"]')).getPropertyValue('--chip-dot').trim(),
    scene: getComputedStyle(document.getElementById('bagScene')).getPropertyValue('--lime').trim(),
    add: getComputedStyle(document.getElementById('addBagDisc')).backgroundColor,
    glow: getComputedStyle(document.querySelector('.bag-scene-glow')).backgroundImage
  }));
  const before = await bag();
  await page.evaluate(() => DisplayPalette.set({classes: {distance: 'brick', mid: 'leaf'}, accent: 'gold'}));await settle(300);
  const after = await bag();
  assert.deepEqual(after.discs, before.discs, 'every bag disc keeps its own stored color');
  assert.ok(after.discs.length >= 5);
  assert.equal(after.chip, '#a64736', 'the bag\'s Distance chip wears Brick');
  assert.equal(await page.evaluate(() => { const i = document.createElement('i'); i.style.color = 'var(--distance)'; document.querySelector('.bag-type-out').append(i); const c = getComputedStyle(i).color; i.remove(); return c; }), 'rgb(166, 71, 54)', 'the bag chips wear Brick');
  assert.equal(after.scene, '#715700', 'the 3D bag reads the gold accent where it lives');
  assert.equal(after.add, 'rgb(248, 194, 13)', 'Add discs wears the gold fill');
  assert.notEqual(after.glow, before.glow, 'the floor glow follows the accent');

  await page.locator('#mapTab').click();await settle(1500);
  const atlas = await page.evaluate(() => {
    const mine = [...document.querySelectorAll('.atlas-marker.is-mine')].map(n => n.discColor), bagColors = [...BagApp.mapColors().values()];
    return {mine: mine.length, allBag: mine.every(c => bagColors.includes(c))};
  });
  assert.ok(atlas.mine >= 3 && atlas.allBag, 'owned discs on the personalized atlas keep their bag colors');
  await agree('signed in');
  await page.evaluate(() => DisplayPalette.reset());

  // --- Stamp appearance: the player's own discs, and every catalog disc with a stock stamp (docs/catalog-stamp-foil.md).
  await openSheet();
  await page.locator('#appearanceDialog [data-row="ink"] [data-swatch="gold"]').click();
  await page.locator('#appearanceDialog [data-row="finish"] [data-swatch="foil"]').click();
  assert.deepEqual(await page.evaluate(() => DisplayPalette.get().stamp), {ink: 'gold', finish: 'foil'});
  assert.equal(await page.locator('#appearanceDialog [data-row="finish"] output').innerText(), 'Foil');
  const stampPreview = await page.locator('.appearance-stamp-preview').getAttribute('data-state');
  assert.ok(['ready', 'fallback'].includes(stampPreview), `the stamp preview settles (${stampPreview})`);
  await page.keyboard.press('Escape');await settle(600);
  const stampOf = () => page.evaluate(() => { const m = Disc3D.viewer.debug.stamp.material; return {type: m.type, finish: m.userData.stampFinish || 'flat', metalness: m.metalness}; });
  const openDisc = async name => {
    await page.evaluate(name => select(discs.find(d => d.name === name && d.brand === 'Discraft')), name);
    await page.waitForFunction(() => document.querySelector('#detail .disc3d-stage')?.dataset.state === 'ready');await settle(500);
  };
  await page.evaluate(() => { window.syncs = []; const sync = Disc3D.sync; Disc3D.sync = (panel, d, props) => { syncs.push({id: d.id, color: props.color, stamp: props.stampStyle?.finish.id || null}); return sync(panel, d, props); }; });
  // Personalized atlas, owned Buzzz: gold foil, a physical metal layer.
  assert.equal(await page.evaluate(() => atlasLens), 'mine');
  await openDisc('Buzzz');
  assert.deepEqual(await stampOf(), {type: 'MeshPhysicalMaterial', finish: 'foil', metalness: 1}, 'the owned Buzzz wears gold foil');
  assert.equal((await page.evaluate(() => syncs.at(-1))).color, await page.evaluate(() => BagApp.mapColors().get(discs.find(d => d.name === 'Buzzz' && d.brand === 'Discraft').id)), 'still in its own bag color');
  // A disc the player does not own, on the same map: its stock stamp wears the setting too.
  await openDisc('Zone');
  assert.deepEqual(await stampOf(), {type: 'MeshPhysicalMaterial', finish: 'foil', metalness: 1}, 'a catalog Zone wears the gold foil');
  // A disc with no stamp asset keeps its generated viewer stamp exactly: no style reaches it.
  await openDisc('Nuke');
  assert.deepEqual(await stampOf(), {type: 'MeshStandardMaterial', finish: 'flat', metalness: .15}, 'Nuke (no stamp asset) keeps the flat generated stamp');
  // The Standard map is the shared atlas: the owned Buzzz shows as the catalog's Buzzz there, in the setting.
  const lens = value => page.evaluate(value => document.querySelector(`#lensMenu [data-lens="${value}"]`).click(), value);
  await lens('default');await settle(800);
  assert.equal(await page.evaluate(() => atlasLens), 'default');
  await openDisc('Buzzz');
  assert.deepEqual(await stampOf(), {type: 'MeshPhysicalMaterial', finish: 'foil', metalness: 1}, 'the Standard map\'s stock stamps wear the setting');
  await lens('mine');await settle(1500);
  // The personalized map's marker art for the owned Buzzz carries the style in its cache key; a change re-keys it.
  const artKeys = () => page.evaluate(async () => [...(await (await import('/disc3d/atlas-art.mjs')).getAtlasArt()).debug.images.keys()].filter(k => k.includes('style:')));
  // (Earlier choices, like the moment between tapping Gold and Foil, stay cached under their own keys.)
  const art = await artKeys(), buzzz = await page.evaluate(() => { const d = discs.find(d => d.name === 'Buzzz' && d.brand === 'Discraft'); return d.id + '|full|' + BagApp.mapColors().get(d.id); });
  if (art.some(k => k.startsWith(buzzz))) assert.ok(art.some(k => k.startsWith(buzzz) && k.endsWith('style:gold/foil')), 'the owned Buzzz marker is drawn in gold foil');
  else console.log('Map art: the owned Buzzz was not drawn at full size at this zoom; the viewer and bag checks cover its stamp.');
  // The bag: its pulled stock disc wears the foil; a change of finish redraws it.
  await page.goto(base + '/?bag=1');await page.waitForFunction(() => document.querySelector('#bagScene')?.dataset.phase === 'open');await settle(1500);
  const key = await page.evaluate(() => [...document.querySelectorAll('[data-physical-disc]')].find(n => /Buzzz/.test(n.getAttribute('aria-label') || ''))?.dataset.physicalDisc);
  await page.locator(`[data-physical-disc="${key}"]`).evaluate(n => n.click());
  await page.waitForFunction(() => document.querySelector('[data-bag-canvas]').bagViewer.stampLayers.length > 0, null, {timeout: 15000});
  const layers = () => page.evaluate(() => document.querySelector('[data-bag-canvas]').bagViewer.stampLayers.map(l => [l.finish, l.metalness]));
  assert.deepEqual(await layers(), [['foil', 1]], 'the pulled Buzzz in gold foil');
  await page.evaluate(() => DisplayPalette.setStamp({ink: 'silver', finish: 'rainbow'}));await settle(400);
  assert.deepEqual(await layers(), [['rainbow', 1]], 'and in rainbow foil after a change');
  await page.evaluate(() => DisplayPalette.reset());await settle(400);
  assert.deepEqual(await layers(), [['flat', .15]], 'Reset brings back today\'s stamp');

  assert.deepEqual(h.errors, []);
  console.log('Display customization browser suite passed.');
} finally {
  await h.stop();
}
