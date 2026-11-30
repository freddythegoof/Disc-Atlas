const content = document.querySelector('#manufacturer-content');
const selectedBrand = new URLSearchParams(location.search).get('brand');

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function link(text, href, className) {
  const node = element('a', text, className);
  node.href = href;
  return node;
}

function brandHref(brand) {
  return `/manufacturers.html?${new URLSearchParams({brand})}`;
}

function sourceLink(source) {
  const node = link(source.label, source.url);
  node.rel = 'noreferrer';
  return node;
}

function timelineOf(history, brand) {
  return history[brand]?.productionTimeline || [];
}

function renderIndex(brands, history) {
  const list = element('ul');
  list.id = 'manufacturer-index';
  for (const brand of brands) {
    const profile = history[brand];
    const current = [...new Set(timelineOf(history, brand)
      .filter(era => era.years === 'Present' || era.years.endsWith('–present'))
      .map(era => era.producer))];
    const details = [
      profile?.founded && `Founded ${profile.founded}`,
      profile?.owner && `Owned by ${profile.owner}`,
      current.length && `Made by ${current.join(', ')}`,
    ].filter(Boolean).join(' · ');
    const row = element('li');
    row.dataset.brand = brand;
    row.append(link(brand, brandHref(brand)));
    if (details) row.append(element('span', details, 'manufacturer-meta'));
    list.append(row);
  }
  content.replaceChildren(
    element('h1', 'Manufacturers'),
    element('p', 'Who molds the discs, where they are made, and how production changed over time.'),
    list,
  );
}

function appendRelations(title, names, brands) {
  if (!names.length) return;
  const section = element('section', '', 'manufacturer-relations');
  const list = element('ul');
  for (const name of names) {
    const item = element('li');
    item.append(brands.has(name) ? link(name, brandHref(name)) : name);
    list.append(item);
  }
  section.append(element('h2', title), list);
  content.append(section);
}

function renderBrand(brand, brands, history) {
  const profile = history[brand];
  const timeline = timelineOf(history, brand);
  document.title = `${brand} — Manufacturers — Disc Atlas`;
  content.replaceChildren(link('All manufacturers', '/manufacturers.html'), element('h1', brand));
  const facts = [
    profile?.founded && `Founded ${profile.founded}`,
    profile?.hq,
    profile?.owner && `Owned by ${profile.owner}`,
  ].filter(Boolean);
  if (facts.length) content.append(element('p', facts.join(' · '), 'manufacturer-facts'));
  if (profile?.history) content.append(element('p', profile.history));
  if (profile?.sources?.length) {
    const sources = element('p', '', 'manufacturer-meta');
    for (const source of profile.sources) {
      if (sources.childNodes.length) sources.append(' · ');
      sources.append(sourceLink(source));
    }
    content.append(sources);
  }
  content.append(link('Browse discs in Directory', `/?${new URLSearchParams({view: 'directory', brand})}`, 'manufacturer-directory'));

  if (timeline.length) {
    const eras = element('ol', '', 'manufacturer-timeline');
    for (const era of timeline) {
      const item = element('li', '', 'manufacturer-era');
      item.append(element('time', era.years), element('h3', era.producer),
        element('p', era.note), sourceLink(era.source));
      eras.append(item);
    }
    content.append(element('h2', 'Production timeline'), eras);
  } else {
    content.append(element('p', 'Production history not yet documented.'));
  }

  const producers = [...new Set(timeline.map(era => era.producer))].filter(name => name !== brand);
  const customers = [...brands].filter(name =>
    name !== brand && timelineOf(history, name).some(era => era.producer === brand));
  appendRelations('Discs made by', producers, brands);
  appendRelations('Makes discs for', customers, brands);
}

async function readJson(url) {
  const result = await fetch(url);
  if (!result.ok) throw new Error(`Could not load ${url}`);
  return result.json();
}

try {
  const [catalog, history] = await Promise.all([readJson('/data.json'), readJson('/manufacturer-history.json')]);
  const brands = new Set(catalog.discs.map(disc => disc.brand).sort((a, b) => a.localeCompare(b)));
  if (selectedBrand === null) renderIndex(brands, history);
  else if (brands.has(selectedBrand)) renderBrand(selectedBrand, brands, history);
  else content.replaceChildren(element('h1', 'Manufacturer not found'), link('All manufacturers', '/manufacturers.html'));
  content.dataset.loaded = '';
} catch {
  content.replaceChildren(element('h1', 'Manufacturers'), element('p', 'Manufacturer records could not load. Refresh to try again.'));
}
