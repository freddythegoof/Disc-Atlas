/* The Appearance sheet: one home for the theme, preset packs, the class colors and the accent
   (docs/display-customization.md). Every control is a curated swatch from DisplayPalette's catalog;
   tapping one applies it at once and saves it, like the theme radios. */
(() => {
  const palette = window.DisplayPalette;
  const dialog = document.getElementById('appearanceDialog');
  if (!palette || !dialog) return;
  const $ = selector => dialog.querySelector(selector);
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
  // Photo stamps v2 (docs/photo-stamp-color-assets.md): a disc in its Full color look carries its own colors, so the
  // stamp ink never reaches it. Read from disc3d/photo-stamps.mjs's index (a classic script cannot import it).
  const colorLooks = () => { try { return Object.values(JSON.parse(localStorage.getItem('disc-atlas-photo-stamps') || 'null')?.discs || {}).some(e => e?.look === 'color'); } catch { return false; } };
  // theme.js owns the list (and its order).
  const THEMES = Object.entries(window.DiscAtlasThemes || {}).map(([id, theme]) => [id, theme.label]);

  // A radiogroup of swatches. Arrow keys move the choice, as native radios do. `--half` is the column count when a
  // long row wraps to two lines on a phone (Option A, docs/bottom-row-packs-variety.md): swatches keep their full size.
  const swatchRow = ({group, label, legend, current, swatches}) =>
    `<fieldset class="appearance-row" data-row="${esc(group)}"><legend><span class="appearance-row-title">${legend}${esc(label)}</span><output data-row-name>${esc(current)}</output></legend>` +
    `<div class="appearance-swatches" role="radiogroup" aria-label="${esc(label)} color" style="--count:${swatches.length};--half:${Math.ceil(swatches.length / 2)}">` +
    swatches.map(s => `<button type="button" role="radio" aria-checked="false" tabindex="-1" data-swatch="${esc(s.id)}" aria-label="${esc(s.label)}" title="${esc(s.label)}"></button>`).join('') +
    `</div></fieldset>`;
  const dots = () => `<span class="appearance-pack-dots" aria-hidden="true">${palette.catalog.classes.map(c => `<i data-pack-class="${c.key}"></i>`).join('')}<i class="appearance-pack-accent"></i></span>`;
  // A tile's five dots, painted in the current theme's tone.
  function paintDots(tile, look, tone) {
    for (const dot of tile.querySelectorAll('[data-pack-class]'))
      dot.style.background = palette.catalog.classes.find(c => c.key === dot.dataset.packClass).swatches.find(s => s.id === look.classes[dot.dataset.packClass])[tone];
    tile.querySelector('.appearance-pack-accent').style.background = palette.catalog.accents.find(a => a.id === look.accent).chip;
  }
  const mine = palette.personal;

  // Your packs: a section of their own, below the curated rows, only once the player has saved one. Each is a tile
  // like a curated pack's (name and five dots, never the colorblind label), with Edit and Delete under it.
  // Applying a pack only moves the marks, which paint() does in place; the tiles are rebuilt only when the packs
  // themselves change, and focus returns to the same control, so the arrow keys never lose their tile.
  let builtMine = null;
  function buildMine() {
    const list = mine.list(), section = $('[data-appearance-mine]'), key = JSON.stringify(list.map(p => [p.id, p.name]));
    if (key === builtMine) return;
    builtMine = key;
    const held = section.contains(document.activeElement) && [...document.activeElement.attributes].find(a => a.name.startsWith('data-mine-') && a.value);
    section.hidden = !list.length;
    section.querySelector('[data-mine-list]').innerHTML = list.map(p =>
      `<div class="appearance-mine-tile" data-mine="${esc(p.id)}">` +
      `<button type="button" role="radio" aria-checked="false" tabindex="-1" data-mine-pack="${esc(p.id)}" aria-label="${esc(p.name)}, your pack">${dots()}<span class="appearance-pack-name">${esc(p.name)}</span></button>` +
      `<div class="appearance-mine-actions" data-mine-actions><button type="button" data-mine-edit="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">Edit</button>` +
      `<button type="button" data-mine-delete="${esc(p.id)}" aria-label="Delete ${esc(p.name)}">Delete</button></div>` +
      `<div class="appearance-mine-confirm" data-mine-confirm role="group" aria-label="Delete ${esc(p.name)}?" hidden><span>Delete it?</span>` +
      `<button type="button" data-mine-delete-yes="${esc(p.id)}">Delete</button><button type="button" data-mine-delete-no>Keep</button></div></div>`).join('');
    if (held) section.querySelector(`[${held.name}="${CSS.escape(held.value)}"]`)?.focus();
  }

  function build() {
    const prefs = palette.get();
    $('[data-appearance-theme]').innerHTML = THEMES.map(([id, label]) =>
      `<button type="button" role="radio" aria-checked="false" tabindex="-1" data-theme-option="${id}">${label}</button>`).join('');
    // Packs: a starting point each, in two rows. The label shows only on packs that clear the colorblind floor;
    // the second row is chosen for variety, and its caption says so (docs/more-packs.md). The second row ends in
    // "+ Your pack", which opens the builder (docs/bottom-row-packs-variety.md).
    $('[data-appearance-packs]').innerHTML = palette.catalog.packs.map((p, i, packs) =>
      (i && p.row !== packs[i - 1].row ? `<p class="appearance-pack-more" data-pack-row-caption>More looks, chosen for variety. Any that are also colorblind-safe say so.</p>` : '') +
      `<button type="button" role="radio" aria-checked="false" tabindex="-1" data-pack="${esc(p.id)}" aria-label="${esc(p.label)}${p.colorblindSafe ? ', colorblind-safe' : ''}">${dots()}` +
      `<span class="appearance-pack-name">${esc(p.label)}</span>${p.colorblindSafe ? '<small class="appearance-pack-tag" aria-hidden="true">Colorblind-safe</small>' : ''}</button>`).join('') +
      `<button type="button" class="appearance-pack-new" data-pack-new aria-label="Build your own pack"><span class="appearance-pack-plus" aria-hidden="true">+</span><span class="appearance-pack-name">Your pack</span></button>`;
    if (!$('[data-appearance-mine]')) $('[data-appearance-packs]').insertAdjacentHTML('afterend',
      `<div class="appearance-mine" data-appearance-mine hidden><p class="appearance-pack-more" id="appearanceMineLabel">Your packs</p>` +
      `<div class="appearance-mine-list" role="radiogroup" aria-labelledby="appearanceMineLabel" data-mine-list></div></div>`);
    builtMine = null; // Opening the sheet starts fresh.
    buildMine();
    $('[data-appearance-classes]').innerHTML = palette.catalog.classes.map(c => swatchRow({
      group: c.key, label: c.label, current: c.swatches.find(s => s.id === prefs.classes[c.key]).label, swatches: c.swatches,
      legend: `<i class="appearance-dot" style="background:var(--${c.key})" aria-hidden="true"></i>`
    })).join('') + swatchRow({
      group: 'accent', label: 'Accent', current: palette.catalog.accents.find(a => a.id === prefs.accent).label, swatches: palette.catalog.accents,
      legend: '<i class="appearance-dot appearance-dot-accent" data-accent-preview aria-hidden="true"></i>'
    });
    // Stamps: ink and finish for every stamped disc, the player's and the catalog's, with a live 3D preview.
    $('[data-appearance-stamp]').innerHTML = swatchRow({
      group: 'ink', label: 'Stamp ink', current: palette.catalog.inks.find(i => i.id === prefs.stamp.ink).label, swatches: palette.catalog.inks, legend: ''
    }) + `<p class="appearance-stamp-note" data-color-look-note hidden>Discs in Full color keep their own colors, so the ink doesn’t reach them.</p>` + `<fieldset class="appearance-row" data-row="finish"><legend><span class="appearance-row-title">Finish</span><output data-row-name></output></legend>` +
      `<div class="appearance-finishes" role="radiogroup" aria-label="Stamp finish">` +
      palette.catalog.finishes.map(f => `<button type="button" role="radio" aria-checked="false" tabindex="-1" data-swatch="${esc(f.id)}">${esc(f.label)}</button>`).join('') + `</div></fieldset>`;
    paint();
    preview();
  }

  // The stamp preview loads three.js only when the sheet opens, and draws only while it is open.
  let stampPreview = null, loadingPreview = null;
  function preview() {
    const canvas = $('[data-stamp-preview]');
    if (!canvas || window.ATLAS_3D_OFF) return;
    // app.js's catalog is a top-level binding, not a window property.
    const disc = (typeof discs === 'undefined' ? [] : discs).find(d => d.brand === 'Discraft' && d.name === 'Buzzz' && d.stampAsset);
    loadingPreview ??= import('./disc3d/stamp-preview.mjs').then(m => { stampPreview = m.createStampPreview(canvas, disc); return stampPreview; })
      .catch(error => { canvas.closest('.appearance-stamp-preview').dataset.state = 'fallback'; console.warn('Stamp preview unavailable.', error); });
    loadingPreview.then(p => { if (!p || !dialog.open) return; p.setStyle(palette.stampStyle()); p.start(); canvas.closest('.appearance-stamp-preview').dataset.state = 'ready'; });
  }
  dialog.addEventListener('close', () => stampPreview?.stop());

  // Swatches show the value they would wear in the current theme.
  function paint() {
    if (!$('[data-row]')) return; // Not built until the sheet first opens.
    const prefs = palette.get(), tone = palette.toneOf();
    for (const row of dialog.querySelectorAll('[data-row]')) {
      const group = row.dataset.row, accent = group === 'accent';
      const list = accent ? palette.catalog.accents : group === 'ink' ? palette.catalog.inks : group === 'finish' ? palette.catalog.finishes : palette.catalog.classes.find(c => c.key === group).swatches;
      const chosen = accent ? prefs.accent : group === 'ink' ? prefs.stamp.ink : group === 'finish' ? prefs.stamp.finish : prefs.classes[group];
      for (const button of row.querySelectorAll('[data-swatch]')) {
        const swatch = list.find(s => s.id === button.dataset.swatch), on = swatch.id === chosen;
        // Auto ink is today's: near-black on a light plastic, white on a dark one; its swatch shows both.
        if (group !== 'finish') button.style.setProperty('--swatch', accent ? swatch.chip : group === 'ink' ? swatch.hex || 'linear-gradient(135deg,#1b1d21 50%,#f2f2ee 50%)' : swatch[tone]);
        button.setAttribute('aria-checked', String(on));button.tabIndex = on ? 0 : -1;
        if (on) row.querySelector('[data-row-name]').textContent = swatch.label;
      }
    }
    // A personal pack that is on shows as the one on, even when it resolves to a curated pack's exact colors.
    const own = mine.active(), ownPacks = mine.list(), pack = own ? null : palette.pack();
    for (const button of dialog.querySelectorAll('[data-pack]')) {
      const p = palette.catalog.packs.find(p => p.id === button.dataset.pack), on = p.id === pack;
      paintDots(button, p, tone);
      button.setAttribute('aria-checked', String(on));button.tabIndex = on ? 0 : -1;
    }
    for (const button of dialog.querySelectorAll('[data-mine-pack]')) {
      const p = ownPacks.find(p => p.id === button.dataset.minePack), on = p?.id === own;
      if (p) paintDots(button, p, tone);
      button.setAttribute('aria-checked', String(on));button.tabIndex = on ? 0 : -1;
    }
    // With no pack matched, the first pack of each group takes the group's tab stop.
    if (!pack) dialog.querySelector('[data-pack]').tabIndex = 0;
    if (!own && dialog.querySelector('[data-mine-pack]')) dialog.querySelector('[data-mine-pack]').tabIndex = 0;
    $('[data-pack-name]').textContent = own ? ownPacks.find(p => p.id === own).name : pack ? palette.catalog.packs.find(p => p.id === pack).label : 'Your mix';
    const theme = document.documentElement.dataset.theme;
    for (const button of dialog.querySelectorAll('[data-theme-option]')) {
      const on = button.dataset.themeOption === theme;
      button.setAttribute('aria-checked', String(on));button.tabIndex = on ? 0 : -1;
    }
    $('[data-appearance-reset]').disabled = palette.isDefault();
    $('[data-color-look-note]').hidden = !colorLooks();
    stampPreview?.setStyle(palette.stampStyle());
  }

  function choose(button) {
    if (button.dataset.pack) { palette.applyPack(button.dataset.pack); return; }
    if (button.dataset.minePack) { mine.apply(button.dataset.minePack); return; }
    if (button.dataset.themeOption) {
      // The site menu's radios own the theme (theme.js): saving, the cross-fade, every page's controls.
      document.querySelector(`#siteMenu [data-theme-choice="${button.dataset.themeOption}"]`)?.click();
      return;
    }
    const group = button.closest('[data-row]').dataset.row;
    if (group === 'ink' || group === 'finish') palette.setStamp({[group]: button.dataset.swatch});
    else if (group === 'accent') palette.setAccent(button.dataset.swatch);
    else palette.setClass(group, button.dataset.swatch);
  }

  // Delete asks once, in the tile: Delete, then Delete or Keep.
  function confirmDelete(id, on) {
    const tile = dialog.querySelector(`[data-mine="${CSS.escape(id)}"]`);
    if (!tile) return;
    tile.querySelector('[data-mine-actions]').hidden = on;tile.querySelector('[data-mine-confirm]').hidden = !on;
    tile.querySelector(on ? '[data-mine-delete-no]' : '[data-mine-delete]').focus();
  }

  dialog.addEventListener('click', event => {
    const button = event.target.closest('[role="radio"]');
    if (button) { choose(button); return; }
    if (event.target.closest('[data-pack-new]')) { Builder.open(); return; }
    const edit = event.target.closest('[data-mine-edit]');
    if (edit) { Builder.open(edit.dataset.mineEdit); return; }
    const del = event.target.closest('[data-mine-delete]');
    if (del) { confirmDelete(del.dataset.mineDelete, true); return; }
    const yes = event.target.closest('[data-mine-delete-yes]');
    if (yes) { mine.remove(yes.dataset.mineDeleteYes); dialog.querySelector('[data-pack-new]').focus(); return; }
    const no = event.target.closest('[data-mine-delete-no]');
    if (no) { confirmDelete(no.closest('[data-mine]').dataset.mine, false); return; }
    if (event.target.closest('[data-appearance-reset]')) { palette.reset(); $('[data-appearance-reset]').blur(); dialog.querySelector('[data-row] [aria-checked="true"]')?.focus(); return; }
    if (event.target.closest('[data-appearance-close]') || event.target === dialog) dialog.close();
  });
  // Arrow keys move through one radiogroup (a row, the packs, your packs), as native radios do.
  const arrows = (event, pick) => {
    const button = event.target.closest('[role="radio"]');
    if (!button || !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const radios = [...button.closest('[role="radiogroup"]').querySelectorAll('[role="radio"]')], index = radios.indexOf(button);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? radios.length - 1 :
      (index + (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1) + radios.length) % radios.length;
    event.preventDefault();
    pick(radios[next]);
    requestAnimationFrame(() => radios[next].focus());
  };
  dialog.addEventListener('keydown', event => arrows(event, choose));
  window.addEventListener('atlas-palette-change', paint);
  window.addEventListener('atlas-theme-change', paint);
  window.addEventListener('atlas-packs-change', () => { if ($('[data-appearance-mine]')) { buildMine(); paint(); } });

  // The builder (docs/bottom-row-packs-variety.md): a name and five slots. Each slot offers only that slot's colors from
  // the curated packs, each labeled with its pack, so there is no free color and no cross-slot color. It keeps its own
  // preview and writes nothing until Save, so Cancel leaves the appearance exactly as it was. Save stores the pack (as
  // the curated pack behind each slot) and applies it.
  const Builder = (() => {
    const sheet = document.createElement('dialog');
    sheet.id = 'packBuilderDialog';sheet.className = 'bag-sheet appearance-sheet pack-builder';sheet.setAttribute('aria-labelledby', 'packBuilderHeading');
    document.body.append(sheet);
    const SLOT_LABELS = {...Object.fromEntries(palette.catalog.classes.map(c => [c.key, c.label])), accent: 'Accent'};
    let editing = null, slots = null;
    const swatchHex = (slot, id, tone) => slot === 'accent' ? palette.catalog.accents.find(a => a.id === id).chip : palette.catalog.classes.find(c => c.key === slot).swatches.find(s => s.id === id)[tone];
    const swatchName = (slot, id) => (slot === 'accent' ? palette.catalog.accents : palette.catalog.classes.find(c => c.key === slot).swatches).find(s => s.id === id).label;
    // Start from what is on: a personal pack's slots, a curated pack's five, or Classic's.
    function startingSlots() {
      const own = mine.list().find(p => p.id === mine.active());
      if (own) return {...own.slots};
      const pack = palette.pack() || 'classic';
      return Object.fromEntries(mine.slots.map(slot => [slot, pack]));
    }
    function render() {
      const tone = palette.toneOf(), pack = editing && mine.list().find(p => p.id === editing);
      sheet.innerHTML = `<button class="close" type="button" data-builder-cancel aria-label="Cancel">&times;</button><div class="eyebrow">MAKE IT YOURS</div>` +
        `<h2 id="packBuilderHeading">${pack ? 'Edit your pack' : 'Build your pack'}</h2>` +
        `<p class="pack-builder-lede">Pick each slot from a curated pack: Driver from one, Putter from another. Each slot keeps its pack’s color in every theme.</p>` +
        `<div class="pack-builder-preview" aria-hidden="true"><div class="appearance-strip">` +
        palette.catalog.classes.map(c => `<span><span class="disc-art clean-disc" data-builder-disc="${c.key}"></span>${esc(c.label)}</span>`).join('') +
        `<span><i class="pack-builder-accent" data-builder-disc="accent"></i>Accent</span></div></div>` +
        `<label class="pack-builder-name"><span>Name</span><input type="text" data-builder-name maxlength="32" autocomplete="off" spellcheck="false" value="${esc(pack ? pack.name : mine.defaultName())}"></label>` +
        mine.slots.map(slot => `<fieldset class="appearance-row pack-builder-slot" data-slot="${slot}"><legend><span class="appearance-row-title">${esc(SLOT_LABELS[slot])}</span><output data-slot-name></output></legend>` +
          `<div class="pack-builder-options" role="radiogroup" aria-label="${esc(SLOT_LABELS[slot])} color">` +
          mine.options(slot).map(o => `<button type="button" role="radio" aria-checked="false" tabindex="-1" data-source="${esc(o.pack)}" aria-label="${esc(o.label)}: ${esc(swatchName(slot, o.swatch))}" title="${esc(swatchName(slot, o.swatch))}">` +
            `<i style="--swatch:${swatchHex(slot, o.swatch, tone)}"></i><span>${esc(o.label)}</span></button>`).join('') + `</div></fieldset>`).join('') +
        `<div class="sheet-actions"><button type="button" class="pill-button" data-builder-cancel>Cancel</button><button type="button" class="pill-button primary" data-builder-save>Save pack</button></div>`;
      update();
    }
    // The preview and the chosen marks follow every tap; nothing outside the builder changes.
    function update() {
      const tone = palette.toneOf(), look = mine.resolve(slots);
      for (const node of sheet.querySelectorAll('[data-builder-disc]')) {
        const slot = node.dataset.builderDisc, hex = swatchHex(slot, slot === 'accent' ? look.accent : look.classes[slot], tone);
        node.style.setProperty(slot === 'accent' ? 'background' : '--disc-color', hex);
      }
      for (const field of sheet.querySelectorAll('[data-slot]')) {
        const slot = field.dataset.slot, chosen = slots[slot];
        for (const button of field.querySelectorAll('[data-source]')) {
          const on = button.dataset.source === chosen;
          button.setAttribute('aria-checked', String(on));button.tabIndex = on ? 0 : -1;
        }
        field.querySelector('[data-slot-name]').textContent = `${swatchName(slot, slot === 'accent' ? look.accent : look.classes[slot])} · ${palette.catalog.packs.find(p => p.id === chosen).label}`;
      }
    }
    const pick = button => { slots[button.closest('[data-slot]').dataset.slot] = button.dataset.source; update(); };
    const cancel = () => sheet.close();
    function save() {
      const saved = mine.save({id: editing, name: sheet.querySelector('[data-builder-name]').value, slots});
      mine.apply(saved.id);
      sheet.close();
      requestAnimationFrame(() => dialog.querySelector(`[data-mine-pack="${CSS.escape(saved.id)}"]`)?.focus());
    }
    sheet.addEventListener('click', event => {
      const button = event.target.closest('[role="radio"]');
      if (button) { pick(button); return; }
      if (event.target.closest('[data-builder-save]')) { save(); return; }
      if (event.target.closest('[data-builder-cancel]') || event.target === sheet) cancel();
    });
    sheet.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target.matches('[data-builder-name]')) { event.preventDefault(); save(); return; }
      arrows(event, pick);
    });
    window.addEventListener('atlas-theme-change', () => { if (sheet.open) render(); });
    return {
      open(id = null) {
        editing = mine.list().some(p => p.id === id) ? id : null;
        slots = editing ? {...mine.list().find(p => p.id === editing).slots} : startingSlots();
        render();
        sheet.showModal();
        // With a keyboard, the name is ready to type over; on a touch screen the first slot takes focus instead, so the
        // keyboard does not cover the builder.
        if (matchMedia('(pointer:fine)').matches) sheet.querySelector('[data-builder-name]').select();
        else sheet.querySelector('[data-slot] [aria-checked="true"]').focus();
      }
    };
  })();

  const open = () => { build(); dialog.showModal(); dialog.querySelector('[data-appearance-theme] [aria-checked="true"]')?.focus(); };
  // The site menu closes itself (theme.js) and returns focus to its button first; open after it.
  for (const item of document.querySelectorAll('[data-appearance-open]')) item.addEventListener('click', () => setTimeout(open));
  window.AppearanceSheet = {open};
})();
