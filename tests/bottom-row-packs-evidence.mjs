// Captures for docs/bottom-row-packs-variety.md: the Appearance sheet's bottom row and the same atlas view in Neon,
// Pastel, Vintage and Jewel, on Black and on Paper, at desktop and phone width; the class rows wrapping on a phone
// (Option A); and the pack builder with its saved tile. Run with `node tests/bottom-row-packs-evidence.mjs`
// (writes docs/images/bottom-row-packs-variety/).
import fs from 'node:fs';
import {startHarness} from './display-harness.mjs';

const dir = 'docs/images/bottom-row-packs-variety';
fs.mkdirSync(dir, {recursive: true});
const h = await startHarness({port: Number(process.env.DISPLAY_PORT || 8873), state: 'work/bottom-row-packs/evidence-d1'});
const {page, base, browser} = h;
const wait = ms => page.waitForTimeout(ms);
const PACKS = ['neon', 'pastel', 'vintage', 'jewel'];
const setTheme = async theme => {
  await page.evaluate(t => document.querySelector(`#siteMenu [data-theme-choice="${t}"]`).click(), theme);
  await page.waitForFunction(t => document.documentElement.dataset.theme === t && !document.documentElement.classList.contains('theme-switching'), theme);
  await wait(600);
};
// The atlas, at its default view: a phone opens on the directory, so take it to the map.
const atlas = async () => {
  await page.goto(base + '/');
  await page.waitForFunction(() => typeof discs !== 'undefined' && discs.length > 0 && typeof DisplayPalette !== 'undefined' && window.AppearanceSheet);
  if (await page.evaluate(() => document.body.dataset.view !== 'map')) await page.locator('#mapTab').click();
  await page.locator('.atlas-marker').first().waitFor();
};
const openSheet = async () => { await page.evaluate(() => AppearanceSheet.open()); await page.locator('#appearanceDialog[open]').waitFor(); await wait(900); };
const closeSheet = async () => { await page.keyboard.press('Escape'); await wait(400); };
const region = async (selector, pad = 8) => {
  await page.locator(selector).scrollIntoViewIfNeeded(); await wait(250);
  const b = await page.locator(selector).boundingBox();
  return page.screenshot({clip: {x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.width + pad * 2, height: b.height + pad * 2}});
};
// Labeled panes side by side, one JPEG (as tests/more-packs-evidence.mjs does).
async function compose(name, title, images, {width = 1800, columns = images.length} = {}) {
  const sheet = await browser.newPage({viewport: {width, height: 400}});
  await sheet.setContent(`<body style="margin:0;background:#111;color:#ddd;font:15px system-ui;padding:12px">
    <div style="margin:0 0 8px">${title}</div><div style="display:grid;grid-template-columns:repeat(${columns},1fr);gap:10px;align-items:start">` +
    images.map(([label, png]) => `<figure style="margin:0"><img style="width:100%;display:block;border-radius:6px" src="data:image/png;base64,${png.toString('base64')}"><figcaption style="margin-top:4px;color:#999">${label}</figcaption></figure>`).join('') +
    `</div></body>`);
  await sheet.screenshot({path: `${dir}/${name}.jpg`, type: 'jpeg', quality: 80, fullPage: true});
  await sheet.close();
}

try {
  // The contact sheet: per theme and width, each pack's atlas view and its bottom row of the sheet, chosen.
  for (const [width, height] of [[1440, 1000], [390, 844]]) for (const theme of ['black', 'paper']) {
    await page.setViewportSize({width, height});
    await atlas(); await setTheme(theme);
    // The same view in every pane: every disc in frame, after the intro has settled.
    await wait(1500); await page.locator('#zoomReset').click(); await wait(1200);
    const panes = [];
    for (const pack of PACKS) {
      await page.evaluate(id => DisplayPalette.applyPack(id), pack); await wait(1800);
      const label = await page.evaluate(id => DisplayPalette.catalog.packs.find(p => p.id === id).label, pack);
      panes.push([`${label} · the atlas`, await page.screenshot()]);
      await openSheet();
      panes.push([`${label} · Packs (bottom row) and preview`, await region('#appearanceDialog .appearance-packs')]);
      await closeSheet();
    }
    // Atlas over sheet crop, one column per pack.
    const ordered = [...panes.filter((_, i) => i % 2 === 0), ...panes.filter((_, i) => i % 2 === 1)];
    await compose(`contact-${theme}-${width}`, `Bottom-row packs · ${theme[0].toUpperCase() + theme.slice(1)} · ${width}px`, ordered, {columns: 4, width: width < 500 ? 1500 : 2200});
  }

  // Option A on a phone: the class and accent rows on two lines at full size (Jewel chosen, Paper).
  await page.setViewportSize({width: 390, height: 844});
  await atlas(); await setTheme('paper');
  await page.evaluate(() => DisplayPalette.applyPack('jewel'));
  await openSheet();
  const rows = await region('#appearanceDialog [data-appearance-classes]');
  await closeSheet();
  await setTheme('black');await openSheet();
  const rowsBlack = await region('#appearanceDialog [data-appearance-classes]');
  await compose('rows-390', 'Class and accent rows on a phone (390px): two lines each, 34px swatches · Jewel chosen', [['Paper', rows], ['Black', rowsBlack]], {width: 1000});
  await closeSheet();

  // The builder, desktop and phone: mixing Vintage, Harbor, Neon, Jewel and Sunset; then the saved tile, on.
  for (const [width, height, theme] of [[1440, 1000, 'black'], [390, 844, 'paper']]) {
    await page.setViewportSize({width, height});
    await atlas(); await setTheme(theme);
    await page.evaluate(() => { DisplayPalette.reset(); for (const p of DisplayPalette.personal.list()) DisplayPalette.personal.remove(p.id); });
    await openSheet();
    await page.locator('#appearanceDialog [data-pack-new]').click(); await page.locator('#packBuilderDialog[open]').waitFor();
    for (const [slot, source] of [['distance', 'vintage'], ['fairway', 'harbor'], ['mid', 'neon'], ['putter', 'jewel'], ['accent', 'sunset']])
      await page.locator(`#packBuilderDialog [data-slot="${slot}"] [data-source="${source}"]`).click();
    await page.locator('#packBuilderDialog [data-builder-name]').fill('Sunday doubles');
    await page.evaluate(() => document.getElementById('packBuilderDialog').scrollTo(0, 0)); await wait(300);
    const top = await page.screenshot();
    await page.evaluate(() => { const d = document.getElementById('packBuilderDialog'); d.scrollTo(0, d.scrollHeight); }); await wait(300);
    const bottom = await page.screenshot();
    await page.locator('#packBuilderDialog [data-builder-save]').click(); await wait(600);
    const saved = await region('#appearanceDialog .appearance-packs');
    await closeSheet(); await wait(1200);
    const map = await page.screenshot();
    await compose(`builder-${width}`, `Build your pack · ${theme[0].toUpperCase() + theme.slice(1)} · ${width}px · Driver Vintage, Fairway Harbor, Midrange Neon, Putter Jewel, Accent Sunset`,
      [['The builder, top: live preview, name, first slots', top], ['The builder, bottom: accent and Save', bottom], ['Saved: its own tile under "Your packs", on', saved], ['The atlas wearing it', map]], {width: width < 500 ? 1500 : 2400});
    // The same saved pack on the other theme, never rebuilt: Black and Paper side by side.
    const other = theme === 'black' ? 'paper' : 'black';
    await setTheme(other); await wait(600);
    await openSheet();
    const savedOther = await region('#appearanceDialog .appearance-packs');
    await closeSheet(); await wait(1200);
    const mapOther = await page.screenshot();
    const cap = t => t[0].toUpperCase() + t.slice(1);
    await compose(`mine-${width}`, `The same saved pack ("Sunday doubles") on ${cap(theme)} and ${cap(other)} · ${width}px · not rebuilt`,
      [[`${cap(theme)} · tile`, saved], [`${cap(theme)} · atlas`, map], [`${cap(other)} · tile`, savedOther], [`${cap(other)} · atlas`, mapOther]], {width: width < 500 ? 1500 : 2400});
  }
  await page.evaluate(() => { DisplayPalette.reset(); for (const p of DisplayPalette.personal.list()) DisplayPalette.personal.remove(p.id); });
  if (h.errors?.length) console.warn('Page errors:', h.errors);
  console.log('Bottom-row packs evidence written to', dir);
} finally {
  await h.stop();
}
