import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
// Hyzer the Disc (Nov 14; drawn flat with a screen face since Nov 28), the Atlas Coach's face. He acts out the coach's real states only: listening while the
// question box has focus, thinking while a question is in flight, speaking for a length-scaled moment when the
// whole answer lands, error when the question fails (until the next keystroke), celebrating when a disc the coach
// named is saved into the bag from its Add to bag button, sleeping after two quiet minutes, idle otherwise. Each mood
// wears its own screen face, and faces morph into each other rather than cutting. The launcher wears his still idle
// face, the renderer loads only when the panel opens and stops drawing when it closes, dismissal is remembered in this
// browser, and reduced motion holds him still. The backend is mocked: answers name the Destroyer
// and the Wraith, a question containing "fail" gets a 503, and bag saves land in memory.
// HYZER_THEME=paper|dusk|... runs the same checks in that theme, with its captures in their own folder.
const theme = process.env.HYZER_THEME || '';
const dir = 'outputs/hyzer-coach' + (theme ? '-' + theme : '');
fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir, {recursive: true});
const types = {'.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.webp': 'image/webp'};
const answer = 'Try a stable fairway driver for that wooded hole: a controlled flat release keeps it on line, and the fade at the end is predictable. Field test: throw five at 80% power and note where each one finishes.';
const thinkingQuestion = 'Which fairway for a wooded hole?';
let releaseThinkingAnswer;
const thinkingAnswerReady = new Promise(resolve => {releaseThinkingAnswer = resolve;});
const discs = [{id: '3d60892b6812', brand: 'Innova', name: 'Destroyer', flightSource: 'https://www.innovadiscs.com/disc/destroyer/'}, {id: 'e70f48273d7f', brand: 'Innova', name: 'Wraith', flightSource: 'https://www.marshallstreetdiscgolf.com/?s=wraith&post_type=product'}];
const bagItems = []; let bagSeq = 1;
const json = (res, status, data) => {res.writeHead(status, {'Content-Type': 'application/json'}); res.end(JSON.stringify(data));};
const server = http.createServer(async (req, res) => {
 const url = new URL(req.url, 'http://localhost');
 if (url.pathname === '/api/account') return json(res, 200, {user: {name: 'Test Player', email: 'test@example.test'}, csrfToken: 'test', coachReady: true, authReady: true});
 if (url.pathname === '/api/coach' && req.method === 'GET') return json(res, 200, {remaining: 20});
 if (url.pathname === '/api/coach') {
  let body = ''; for await (const chunk of req) body += chunk;
  const question = JSON.parse(body).messages.at(-1).content;
  if (question === thinkingQuestion) await thinkingAnswerReady;
  await new Promise(r => setTimeout(r, 900));
  if (/fail/.test(question)) return json(res, 503, {error: 'The AI coach is temporarily unavailable. Please try again later.'});
  return json(res, 200, {answer, discs, provider: 'workers-ai', remaining: 19});
 }
 if (url.pathname === '/api/bag' && req.method === 'GET') return json(res, 200, {bag: {bag_model: 'Custom bag', capacity: 20, main_capacity: 16, sort_mode: 'manual', rack_style: 'steel'}, discs: bagItems});
 if (url.pathname === '/api/bag/discs' && req.method === 'POST') {
  let body = ''; for await (const chunk of req) body += chunk;
  const disc = {...JSON.parse(body), id: 'd' + bagSeq++, status: JSON.parse(body).status || 'active', position: bagItems.length}; bagItems.push(disc);
  return json(res, 200, {disc});
 }
 if (url.pathname.startsWith('/api/')) return json(res, 503, {error: 'Frontend test: backend excluded'});
 const file = url.pathname === '/' ? 'web/index.html' : ['/bag-plastics.json', '/bag-models.json'].includes(url.pathname) ? 'source-data' + url.pathname : 'public' + url.pathname;
 if (file.includes('..')) {res.writeHead(400); res.end(); return;}
 try {const data = fs.readFileSync(file); res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream'}); res.end(data);} catch {res.writeHead(404); res.end();}
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH});
const errors = [], checks = [];
const check = label => {checks.push(label); console.log('ok -', label);};
const engineRequests = [];
async function page(options = {}) {
 const p = await browser.newPage({viewport: {width: 1440, height: 900}, deviceScaleFactor: 2, ...options});
 if (theme) await p.addInitScript(t => {try {localStorage.setItem('disc-atlas-theme', t);} catch { /* Storage may be disabled. */ }}, theme);
 p.on('pageerror', e => errors.push(e.message));
 p.on('console', m => {if (m.type() === 'error' && !/503|Failed to load resource/.test(m.text())) errors.push(m.text());});
 p.on('request', r => {if (/\/hyzer-face\.mjs/.test(r.url())) engineRequests.push(r.url());});
 return p;
}
const mood = p => p.evaluate(() => document.querySelector('#coachHyzer svg')?.dataset.mood ?? null);
const waitMood = (p, state, timeout = 8000) => p.waitForFunction(s => document.querySelector('#coachHyzer svg')?.dataset.mood === s, state, {timeout});
// Counts the renderer's frames: the module is shared per URL, so its counter covers the live Hyzer.
const ticksOver = (p, ms) => p.evaluate(async ms => {
 const {stats} = await import('/hyzer-face.mjs'), n = stats.frames;
 await new Promise(r => setTimeout(r, ms)); return stats.frames - n;
}, ms);
// What his screen shows, read off the drawn strokes: each glowing feature is one quadratic stroke, so a dot has no
// length, an arc's middle sits above (happy) or below (closed) its ends, and the "!" and "z" are their own glyphs.
const faceOf = p => p.evaluate(() => {
 const svg = document.querySelector('#coachHyzer svg'); if (!svg) return null;
 const read = name => {const el = svg.querySelector('.hz-' + name), [x1, y1, , cy, x2, y2] = el.getAttribute('d').match(/-?[\d.]+/g).map(Number);
  return {len: Math.hypot(x2 - x1, y2 - y1), bend: cy - (y1 + y2) / 2, y: (y1 + y2) / 2, x: (x1 + x2) / 2, w: Number(el.getAttribute('stroke-width')), o: Number(el.getAttribute('opacity'))};};
 const l = read('l'), r = read('r'), m = read('m'), shown = name => Number(svg.querySelector('.hz-' + name).getAttribute('opacity')) > 0.5;
 const kind = e => e.len < 1 && e.w > 8 ? 'dot' : e.len > 5 && e.bend < -1.5 ? 'arc' : e.len > 6 && e.bend > 1 && e.w < 3 ? 'closed' : e.len > 4 && Math.abs(e.bend) < 1.5 ? 'line' : 'other';
 const dots = [l, m, r].every(e => e.len < 1 && e.w < 8) && Math.abs(m.y - l.y) < 3 && Math.abs(m.y - r.y) < 3;
 return {eyes: dots ? 'dots…' : kind(l) === kind(r) ? kind(l) : kind(l) + '/' + kind(r), mouth: dots ? 'dot' : m.bend > 0.8 ? 'smile' : m.bend < -0.8 ? 'frown' : 'flat',
  open: m.w > 4.5, bang: shown('bang'), z: Number(svg.querySelector('.hz-z').getAttribute('opacity')) > 0.05 || svg.querySelector('.hz-glow').getAttribute('opacity') < 0.7, dim: Number(svg.querySelector('.hz-glow').getAttribute('opacity'))};
});
// The face each mood should settle into (blinks and the talking mouth come and go, so wait for a frame that shows it).
const FACE = {
 idle: f => f.eyes === 'dot' && f.mouth === 'smile' && !f.bang,
 listening: f => f.eyes === 'dot' && f.mouth !== 'frown' && !f.bang,
 thinking: f => f.eyes === 'dots…',
 speaking: f => f.eyes === 'arc' && f.open,
 celebrating: f => f.eyes === 'arc' && f.mouth === 'smile' && !f.open && f.dim > 0.9,
 error: f => f.mouth === 'frown' && f.bang,
 sleeping: f => f.eyes === 'closed' && f.dim < 0.7 && !f.bang,
};
const waitFace = async (p, state, timeout = 3000) => {
 const end = Date.now() + timeout; let f;
 while (Date.now() < end) {f = await faceOf(p); if (f && FACE[state](f)) return f; await p.waitForTimeout(40);}
 throw new Error(`${state} face never showed: ${JSON.stringify(f)}`);
};
const ask = async (p, text) => {await p.locator('#coachInput').fill(text); await p.locator('#coachInput').press('Enter');};
// The heading plus the panel padding around it, where Hyzer's hops and leaves reach.
const shot = async (p, name) => {const r = await p.locator('.coach-heading').boundingBox(); await p.screenshot({path: `${dir}/${name}.png`, clip: {x: r.x - 20, y: r.y - 20, width: r.width + 40, height: r.height + 28}});};
try {
 // Closed: the launcher wears his still idle face; the renderer is not even downloaded.
 let p = await page();
 await p.clock.install();
 await p.goto(base); await p.waitForTimeout(1500);
 assert.equal(engineRequests.length, 0, 'renderer not loaded while the coach is closed');
 assert.ok(await p.locator('.coach-hyzer-still').isVisible(), 'launcher shows the still');
 assert.equal(await p.locator('.coach-hyzer-still').evaluate(s => s.tagName + ' ' + s.dataset.mood + ' ' + s.querySelectorAll('.hz-l, .hz-r, .hz-m').length), 'svg idle 3', 'the still is his idle screen face, drawn inline');
 assert.ok(await p.locator('.coach-label-hyzer').isVisible() && !await p.locator('.coach-label-plain').isVisible(), 'labelled Ask Hyzer');
 assert.equal(await p.locator('#coachButton').getAttribute('aria-label'), 'Ask Hyzer, the Atlas Coach');
 assert.equal(await p.locator('#coachButton .coach-glyph').isVisible(), false, 'the ✦ gives way to the still');
 const height = await p.locator('#coachButton').evaluate(b => b.getBoundingClientRect().height);
 assert.ok(height <= 42, `launcher keeps its pill height (${height}px)`);
 await p.locator('#coachButton').screenshot({path: `${dir}/launcher.png`});
 check('closed: launcher wears the still idle face and "Ask Hyzer", no renderer download, no frame cost');

 // Moods follow the coach's real states. Every state he shows is recorded, to prove celebrating never appears.
 await p.locator('#coachButton').click();
 await waitMood(p, 'listening');
 assert.ok(engineRequests.some(u => u.endsWith('/hyzer-face.mjs')), 'renderer loads when the panel opens');
 await p.evaluate(() => {window.hyzerMoods = new Set(); new MutationObserver(() => window.hyzerMoods.add(document.querySelector('#coachHyzer svg')?.dataset.mood)).observe(document.querySelector('#coachHyzer'), {attributes: true, subtree: true, attributeFilter: ['data-mood']});});
 // His lines, in the order he says them: the open line is already up, the rest are recorded as they change.
 await p.evaluate(() => {const line = document.querySelector('#coachHyzerLine'); window.hyzerLines = [line.textContent]; new MutationObserver(() => window.hyzerLines.push(line.textContent)).observe(line, {childList: true, characterData: true, subtree: true});});
 assert.ok(await p.evaluate(() => {const c = document.querySelector('#coachHyzer svg'); return c && c.closest('#coachDialog') && document.querySelectorAll('.coach-hyzer svg').length === 1;}), 'Hyzer lives only in the coach panel');
 await waitFace(p, 'listening'); await p.waitForTimeout(1200); await shot(p, 'listening');
 check('open: live in the panel heading, listening (big dot eyes) while the question box has focus');
 await p.locator('#coachTitle').click(); await waitMood(p, 'idle'); await waitFace(p, 'idle'); await p.waitForTimeout(800); await shot(p, 'idle');
 // Idle life: within a few seconds he blinks (the dot eyes squeeze shut and open again, over several frames).
 const blink = await p.evaluate(() => new Promise(done => {
  const eye = () => Number(document.querySelector('#coachHyzer .hz-l').getAttribute('stroke-width')), seen = [], end = performance.now() + 7500;
  (function look() {const w = eye(); seen.push(w); const shut = seen.findIndex(v => v < 4);
   if (shut >= 0 && w > 8) return done({frames: seen.length - shut, between: seen.slice(Math.max(0, shut - 6)).filter(v => v > 3 && v < 9.5).length});
   if (performance.now() > end) return done(null); requestAnimationFrame(look);})();
 }));
 assert.ok(blink && blink.between >= 3, 'idle: a blink that closes and opens over several frames: ' + JSON.stringify(blink));
 check(`idle (dot eyes, smirk) when the question box loses focus; blinks, eyes shut and back over ${blink.between} in-between frames`);
 // Sample the mouth stroke on a controlled clock. Blinks only affect the eyes.
 const mouthWidth = () => p.locator('#coachHyzer .hz-m').evaluate(el => Number(el.getAttribute('stroke-width')));
 await p.clock.pauseAt(new Date(await p.evaluate(() => Date.now() + 1000)));
 const morph = [await mouthWidth()];
 try {
  await ask(p, thinkingQuestion);
  assert.equal(await mood(p), 'thinking', 'a submitted question starts the thinking pose');
  for (let elapsed = 50; elapsed <= 350; elapsed += 50) {
   await p.clock.runFor(50);
   morph.push(await mouthWidth());
  }
 } finally {
  releaseThinkingAnswer();
  await p.clock.resume();
 }
 assert.equal(morph[0], 3, 'the mouth starts at its resting width');
 assert.equal(morph.at(-1), 7.5, 'the mouth settles at the thinking dot width');
 const intermediate = new Set(morph.filter(w => w > 3 && w < 7.5));
 const steps = morph.slice(1).map((w, i) => Math.abs(w - morph[i]));
 assert.ok(intermediate.size >= 4 && Math.max(...steps) < 2.25, 'the face eases into thinking, no cut: ' + morph.join(' '));
 await waitFace(p, 'thinking', 800);
 await p.waitForTimeout(300); await shot(p, 'thinking');
 check(`thinking ("…" dots) while the question is in flight, with ${intermediate.size} distinct intermediate widths`);
 await waitMood(p, 'speaking', 3000); const spoke = Date.now(); await waitFace(p, 'speaking'); await p.waitForTimeout(300); await shot(p, 'speaking');
 // Speaking: the mouth opens and closes smoothly the whole time.
 const mouth = await p.evaluate(() => new Promise(done => {const w = [], t0 = performance.now(); (function grab() {w.push(Number(document.querySelector('#coachHyzer .hz-m').getAttribute('stroke-width'))); if (performance.now() - t0 < 800) requestAnimationFrame(grab); else done(w);})();}));
 assert.ok(Math.max(...mouth) - Math.min(...mouth) > 2 && new Set(mouth.map(v => v.toFixed(1))).size > 8, 'the mouth talks: ' + mouth.map(v => v.toFixed(1)).join(' '));
 await waitMood(p, 'listening', 6000); const speech = Date.now() - spoke;
 assert.ok(speech > 2000 && speech < 4200, `speaks for a length-scaled moment (${speech} ms for ${answer.length} characters)`);
 check(`speaking (happy eyes, talking mouth) when the whole answer lands, for ${(speech / 1000).toFixed(1)} s, then back to listening`);
 await ask(p, 'This one should fail'); await waitMood(p, 'thinking', 500); await waitMood(p, 'error', 3000);
 await waitFace(p, 'error'); await p.waitForTimeout(1500); assert.equal(await mood(p), 'error', 'error holds'); await shot(p, 'error');
 await p.locator('#coachInput').press('End'); assert.equal(await mood(p), 'error', 'a bare key does not clear it');
 await p.locator('#coachInput').type('!'); await waitMood(p, 'listening', 1000);
 check('error (worried eyes, frown, "!") on a failed question, held until the next keystroke');
 const seen = await p.evaluate(() => [...window.hyzerMoods]);
 assert.ok(!seen.some(s => /celebrating/.test(s)), 'never celebrates without a real event: ' + seen.join(', '));
 check('no celebrating from questions and answers: saw ' + seen.join(', '));

 // Celebrating has one real event: a disc the coach named, saved into the bag from the sheet its button opened.
 assert.deepEqual(await p.locator('.chat-message.assistant').first().locator('.coach-add').allInnerTexts(), ['Add Destroyer to bag', 'Add Wraith to bag']);
 const sheet = p.locator('#addDiscDialog'), cheered = () => p.evaluate(() => window.hyzerMoods.has('celebrating'));
 await p.getByRole('button', {name: 'Add Destroyer to bag', exact: true}).first().click(); await sheet.waitFor();
 assert.ok(await p.evaluate(() => document.querySelector('#addDiscDialog').matches(':modal') && document.querySelector('#coachDialog').open), 'the add sheet opens over the coach');
 assert.equal(await p.locator('#addDiscHeading').innerText(), 'Add Destroyer');
 await p.keyboard.press('Escape'); await sheet.waitFor({state: 'hidden'}); await p.waitForTimeout(300);
 await p.evaluate(() => window.dispatchEvent(new CustomEvent('atlas-disc-saved', {detail: {disc: {mold_id: '3d60892b6812', in_bag: true, status: 'active'}, edited: false}})));
 await p.waitForTimeout(300); assert.equal(await cheered(), false, 'a cancelled sheet, then a save from elsewhere: no cheer');
 await p.getByRole('button', {name: 'Add Wraith to bag', exact: true}).first().click(); await sheet.waitFor();
 assert.equal(await p.locator('#bagDestination option[value="storage"]').count(), 0, 'Gallery retires the Storage destination');
 await p.locator('#bagDestination').selectOption('lost'); await p.locator('#saveDisc').click(); await sheet.waitFor({state: 'hidden'});
 await p.waitForTimeout(400); assert.equal(await cheered(), false, 'saved to Lost: not bagged, no cheer');
 assert.equal(bagItems.at(-1).status, 'lost', 'the Wraith went to Lost');
 assert.equal(bagItems.at(-1).in_bag, false, 'the lost Wraith is off-bag');
 // A failed question leaves him in the tree; a real bag add is newer news and lifts him out.
 await ask(p, 'Please fail now'); await waitMood(p, 'error', 3000);
 await p.getByRole('button', {name: 'Add Destroyer to bag', exact: true}).first().click(); await sheet.waitFor();
 await p.locator('#saveDisc').click(); await waitMood(p, 'celebrating', 3000); const cheer = Date.now();
 assert.ok(bagItems.some(d => d.mold_id === '3d60892b6812' && d.in_bag), 'the Destroyer is in the bag');
 assert.equal(await p.locator('#coachNotice').innerText(), 'Destroyer is in your bag.');
 await waitFace(p, 'celebrating'); await p.waitForTimeout(300); await shot(p, 'celebrating');
 await p.waitForFunction(() => document.querySelector('#coachHyzer svg').dataset.mood !== 'celebrating', null, {timeout: 5000});
 const cheerFor = Date.now() - cheer; assert.ok(cheerFor > 2500 && cheerFor < 3800, `cheers about 3 s (${cheerFor} ms)`);
 check('celebrating (happy arcs, grin) only when a coach-named disc is saved into the bag from its button (not on cancel, Lost, or a save from elsewhere), for 3 s, even straight after an error');

 // His voice: one fixed line per coach event, in his line under the title and never in the coach's answers.
 assert.deepEqual(await p.evaluate(() => window.hyzerLines), [
  'Hyzer. I know every disc on this map.', 'On it. Reading the flight numbers.', 'There you go.',
  'Easy one. Give me a second.', 'Clipped a tree. Ask me again.',
  'Checking the whole atlas for you.', 'Branch got me. One more try.', 'Good pick. Your bag just got better.'
 ], 'a line only at open, ask, answer, error and a real bag add');
 assert.equal(await p.locator('#coachHyzerLine').getAttribute('aria-hidden'), 'true', 'decorative: screen readers get the coach status instead');
 assert.equal(await p.locator('.chat-message.assistant').first().locator('p, div').first().innerText().then(t => t.includes('Hyzer')), false, 'the coach answer carries none of his lines');
 const before = await mood(p); await p.locator('#coachHyzer').click();
 assert.equal(await p.locator('#coachHyzerLine').innerText(), 'Easy, I’m flying here.', 'a tap gets an aside');
 await p.waitForTimeout(300); assert.equal(await mood(p), before, `a tap moves no mood (${before})`);
 await p.locator('#clearChat').click(); assert.equal(await p.locator('#coachHyzerLine').innerText(), 'Go on, ask me something hard.', 'Clear chat greets again');
 check('voice: a fixed line set at open, ask, answer, error and bag add; a tap gets an aside; none of it in the coach answers');

 // Closing the panel disposes him: the drawing goes and the renderer draws no more frames.
 // (The dialog's close event fires a task after `open` turns false, so wait for the drawing itself.)
 await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('#coachDialog').open && !document.querySelector('#coachHyzer svg'), null, {timeout: 2000});
 assert.equal(await ticksOver(p, 1500), 0, 'no frames after close');
 check('closed again: drawing removed, 0 frames in 1.5 s');

 // Dismissal: remembered across reloads, applied before paint, and reversible.
 await p.locator('#coachButton').click(); await waitMood(p, 'listening');
 await p.locator('#coachHyzerToggle').click();
 assert.equal(await p.locator('#coachHyzer svg').count(), 0, 'hiding removes him at once');
 assert.equal(await p.locator('#coachHyzerToggle').innerText(), 'Show Hyzer the Disc');
 await p.keyboard.press('Escape');
 assert.ok(await p.locator('.coach-label-plain').isVisible() && !await p.locator('.coach-label-hyzer').isVisible(), 'labelled Atlas Coach');
 await p.waitForTimeout(500); await p.locator('#coachButton').screenshot({path: `${dir}/launcher-dismissed.png`});
 assert.ok(await p.locator('#coachButton .coach-glyph').isVisible(), 'the ✦ is back');
 engineRequests.length = 0; await p.reload(); await p.waitForTimeout(800);
 assert.equal(await p.evaluate(() => document.documentElement.dataset.hyzer), 'hidden', 'remembered across reloads');
 assert.equal(await p.locator('.coach-hyzer-still').isVisible(), false);
 assert.equal(await p.locator('#coachButton').getAttribute('aria-label'), 'Atlas Coach');
 await p.locator('#coachButton').click(); await p.waitForTimeout(1200);
 assert.equal(await p.locator('#coachHyzer svg').count(), 0, 'stays hidden in the panel');
 assert.equal(engineRequests.length, 0, 'a dismissed Hyzer never downloads the renderer');
 assert.equal(await p.locator('#coachHyzerLine').isVisible(), false, 'a dismissed Hyzer says nothing');
 await p.locator('#coachDialog').screenshot({path: `${dir}/dismissed-panel.png`});
 check('dismissed: remembered across reload, plain ✦ Atlas Coach launcher, no renderer download');
 await p.locator('#coachHyzerToggle').click(); await p.locator('#coachHyzer svg').waitFor();
 assert.ok(['idle', 'listening'].includes(await mood(p)), 'back, at rest');
 await p.keyboard.press('Escape'); await p.reload(); await p.waitForTimeout(800);
 assert.ok(await p.locator('.coach-hyzer-still').isVisible(), 'shown again after reload');
 check('shown again with "Show Hyzer the Disc", and that is remembered too');
 await p.close();

 // Sleeping after two quiet minutes, on a fake clock.
 p = await page();
 await p.clock.install(); await p.goto(base); await p.clock.runFor(1500);
 await p.locator('#coachButton').click(); await p.clock.runFor(1500);
 await p.locator('#coachTitle').click(); await p.clock.runFor(500); assert.equal(await mood(p), 'idle');
 await p.clock.runFor(119000); assert.equal(await mood(p), 'idle', 'still awake just before two minutes');
 await p.clock.runFor(2000); assert.equal(await mood(p), 'sleeping', 'asleep after two quiet minutes');
 await p.clock.runFor(600); const asleep = await faceOf(p); assert.ok(FACE.sleeping(asleep), 'sleeping face: ' + JSON.stringify(asleep)); await shot(p, 'sleeping');
 await p.mouse.move(1200, 200); await p.mouse.move(1210, 210); await p.clock.runFor(200); assert.equal(await mood(p), 'idle', 'woken by activity');
 check('sleeping (dim, eyes closed, "z") after two quiet minutes, woken by activity');
 await p.close();

 // Reduced motion: a still face per mood, and the renderer draws no frames at all.
 p = await page({reducedMotion: 'reduce'});
 await p.goto(base); await p.waitForTimeout(800);
 await p.locator('#coachButton').click(); await waitMood(p, 'listening'); await p.waitForTimeout(1500);
 const a = await p.locator('#coachHyzer').screenshot(); await p.waitForTimeout(1200); const b = await p.locator('#coachHyzer').screenshot();
 assert.ok(a.equals(b), 'reduced motion: pixel-identical 1.2 s apart');
 assert.equal(await ticksOver(p, 1500), 0, 'reduced motion: no frames');
 assert.ok(FACE.listening(await faceOf(p)), 'reduced motion still shows the mood face');
 await p.locator('#coachTitle').click(); await waitMood(p, 'idle'); assert.ok(FACE.idle(await faceOf(p)), 'and changes face at once on a mood change');
 assert.equal(await ticksOver(p, 600), 0, 'still no frames after a mood change');
 check('reduced motion: still faces that follow the mood, 0 frames');
 await p.close();

 // Small screens: the round launcher (list and bag views) wears the still inside its 44px circle.
 for (const view of ['list', 'bag']) {
  p = await page({viewport: {width: 390, height: 844}});
  await p.goto(base + (view === 'bag' ? '/?bag=1' : '')); await p.waitForTimeout(1200);
  if (view === 'bag') await p.evaluate(() => {document.body.dataset.view = 'bag';});
  const r = await p.evaluate(() => {const b = document.querySelector('#coachButton').getBoundingClientRect(), i = document.querySelector('.coach-hyzer-still').getBoundingClientRect(); return {b: [b.width, b.height], centred: Math.abs((i.left + i.right) / 2 - (b.left + b.right) / 2) < 1.5 && Math.abs((i.top + i.bottom) / 2 - (b.top + b.bottom) / 2) < 1.5, img: i.width};});
  assert.ok(r.b[0] <= 44 && r.b[1] <= 44 && r.centred && r.img === 32, `${view} launcher: ${JSON.stringify(r)}`);
  await p.locator('#coachButton').screenshot({path: `${dir}/launcher-${view}.png`});
  await p.close();
 }
 check('round launcher (list, bag): 32px still centred in the 44px circle');

 assert.deepEqual(errors, [], 'no page errors');
 console.log(`\n${checks.length} checks passed. Captures in ${dir}/`);
} finally {await browser.close(); server.close();}
