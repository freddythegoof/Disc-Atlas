// Captures 2D Hyzer for Freddy's feel check (Nov 28, 2026): a still of every mood face in the default, Paper and Dusk
// themes, a contact sheet per theme, and a recording of idle -> thinking -> speaking -> celebrating with blinks.
// Everything runs on the real page with a mocked account, coach and bag (no live calls), and every mood comes from
// the coach's real events: focus, a question, its answer, a failed question, an Add to bag save, two quiet minutes.
//
//   node spikes/hyzer-mascot/capture-2d.mjs            stills and sheets -> docs/assets/hyzer-mascot/hyzer-2d/
//   node spikes/hyzer-mascot/capture-2d.mjs --record   also the recording: 30 fps PNG frames in work/hyzer-2d-frames/
//                                                      (then a .webm and a .gif are made from them)
//   node spikes/hyzer-mascot/capture-2d.mjs --record-only   the recording alone
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = 'docs/assets/hyzer-mascot/hyzer-2d', frames = 'work/hyzer-2d-frames', only = process.argv.includes('--record-only'), record = only || process.argv.includes('--record');
fs.mkdirSync(out, {recursive: true});
const types = {'.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.webp': 'image/webp'};
const answer = 'Try a stable fairway driver for that wooded hole: a controlled flat release keeps it on line, and the fade at the end is predictable. Field test: throw five at 80% power and note where each one finishes.';
const discs = [{id: '3d60892b6812', brand: 'Innova', name: 'Destroyer', flightSource: 'https://www.innovadiscs.com/disc/destroyer/'}];
const bagItems = []; let bagSeq = 1, delay = 2200;
const json = (res, status, data) => {res.writeHead(status, {'Content-Type': 'application/json'}); res.end(JSON.stringify(data));};
const server = http.createServer(async (req, res) => {
 const url = new URL(req.url, 'http://localhost');
 if (url.pathname === '/api/account') return json(res, 200, {user: {name: 'Test Player', email: 'test@example.test'}, csrfToken: 'test', coachReady: true, authReady: true});
 if (url.pathname === '/api/coach' && req.method === 'GET') return json(res, 200, {remaining: 20});
 if (url.pathname === '/api/coach') {
  let body = ''; for await (const chunk of req) body += chunk;
  await new Promise(r => setTimeout(r, delay)); // long enough to watch him think
  if (/fail/.test(JSON.parse(body).messages.at(-1).content)) return json(res, 503, {error: 'The AI coach is temporarily unavailable. Please try again later.'});
  return json(res, 200, {answer, discs, provider: 'workers-ai', remaining: 19});
 }
 if (url.pathname === '/api/bag' && req.method === 'GET') return json(res, 200, {bag: {bag_model: 'Custom bag', capacity: 20, main_capacity: 16, sort_mode: 'manual', rack_style: 'steel'}, discs: bagItems});
 if (url.pathname === '/api/bag/discs' && req.method === 'POST') {
  let body = ''; for await (const chunk of req) body += chunk;
  const disc = {...JSON.parse(body), id: 'd' + bagSeq++, status: 'active', position: bagItems.length}; bagItems.push(disc);
  return json(res, 200, {disc});
 }
 if (url.pathname.startsWith('/api/')) return json(res, 503, {error: 'Capture: backend excluded'});
 const file = url.pathname === '/' ? 'web/index.html' : ['/bag-plastics.json', '/bag-models.json'].includes(url.pathname) ? 'source-data' + url.pathname : 'public' + url.pathname;
 if (file.includes('..')) {res.writeHead(400); res.end(); return;}
 try {const data = fs.readFileSync(file); res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream'}); res.end(data);} catch {res.writeHead(404); res.end();}
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH});
const THEMES = {default: '', paper: 'paper', dusk: 'dusk'};
const MOODS = ['idle', 'listening', 'thinking', 'speaking', 'error', 'celebrating', 'sleeping'];
async function page(theme, options = {}) {
 const p = await browser.newPage({viewport: {width: 1440, height: 900}, deviceScaleFactor: 2, ...options});
 if (theme) await p.addInitScript(t => {try {localStorage.setItem('disc-atlas-theme', t);} catch { /* Storage may be disabled. */ }}, theme);
 return p;
}
const waitMood = (p, state, timeout = 8000) => p.waitForFunction(s => document.querySelector('#coachHyzer svg')?.dataset.mood === s, state, {timeout});
// Eyes open: idle and listening blink, so watch every frame while the shots are taken and retake if a blink landed.
const openEyes = p => p.evaluate(() => {window.hzMin = 99; (function watch() {window.hzMin = Math.min(window.hzMin, Number(document.querySelector('#coachHyzer .hz-l')?.getAttribute('stroke-width'))); if (window.hzMin >= 9.5) requestAnimationFrame(watch);})();});
const ask = async (p, text) => {await p.locator('#coachInput').fill(text); await p.locator('#coachInput').press('Enter');};
const heading = async (p, name) => {const r = await p.locator('.coach-heading').boundingBox(); await p.screenshot({path: `${out}/${name}.png`, clip: {x: r.x - 20, y: r.y - 20, width: r.width + 40, height: r.height + 28}});};
const face = async (p, theme, mood) => {
 await p.waitForTimeout(450);
 for (let tries = 0; ; tries++) {
  const blinks = ['idle', 'listening'].includes(mood);
  if (blinks) {await p.waitForFunction(() => Number(document.querySelector('#coachHyzer .hz-l').getAttribute('stroke-width')) > 9.5); await openEyes(p);}
  await heading(p, `${theme}-${mood}`);
  const r = await p.locator('#coachHyzer').boundingBox();
  const still = (await p.screenshot({clip: {x: r.x - 10, y: r.y - 10, width: r.width + 20, height: r.height + 20}})).toString('base64');
  if (!blinks || tries > 5 || await p.evaluate(() => window.hzMin >= 9.5)) return still;
 }
};
const sheets = {};
try {
 for (const [theme, value] of Object.entries(only ? {} : THEMES)) {
  const shots = {};
  let p = await page(value);
  await p.goto(base); await p.waitForTimeout(1200);
  await p.locator('#coachButton').screenshot({path: `${out}/${theme}-launcher.png`});
  await p.locator('#coachButton').click(); await waitMood(p, 'listening'); shots.listening = await face(p, theme, 'listening');
  await p.locator('#coachTitle').click(); await waitMood(p, 'idle'); shots.idle = await face(p, theme, 'idle');
  await ask(p, 'Which fairway for a wooded hole?'); await waitMood(p, 'thinking'); await p.waitForTimeout(500); shots.thinking = await face(p, theme, 'thinking');
  await waitMood(p, 'speaking'); await p.waitForTimeout(200); shots.speaking = await face(p, theme, 'speaking');
  await ask(p, 'This one should fail'); await waitMood(p, 'error'); shots.error = await face(p, theme, 'error');
  await p.getByRole('button', {name: 'Add Destroyer to bag', exact: true}).first().click(); await p.locator('#addDiscDialog').waitFor();
  await p.locator('#saveDisc').click(); await waitMood(p, 'celebrating'); await p.locator('#addDiscDialog').waitFor({state: 'hidden'});
  shots.celebrating = await face(p, theme, 'celebrating');
  await p.close();
  // Two quiet minutes, on a fake clock.
  p = await page(value); await p.clock.install(); await p.goto(base); await p.clock.runFor(1500);
  await p.locator('#coachButton').click(); await p.clock.runFor(1500); await p.locator('#coachTitle').click();
  await p.clock.runFor(122000); await waitMood(p, 'sleeping', 1000); await p.clock.runFor(1400);
  await heading(p, `${theme}-sleeping`);
  {const r = await p.locator('#coachHyzer').boundingBox(); shots.sleeping = (await p.screenshot({clip: {x: r.x - 10, y: r.y - 10, width: r.width + 20, height: r.height + 20}})).toString('base64');}
  await p.close();
  sheets[theme] = shots;
  console.log(theme, 'stills done');
 }
 // One contact sheet: every mood across, every theme down, each face on its own theme's panel colour.
 if (!only) {
 const p = await page('', {viewport: {width: 900, height: 420}});
 const rows = Object.entries(sheets).map(([theme, shots]) => `<tr><th>${theme}</th>${MOODS.map(m => `<td><img src="data:image/png;base64,${shots[m]}"></td>`).join('')}</tr>`).join('');
 await p.setContent(`<style>body{margin:0;font:12px/1.3 system-ui,sans-serif;background:#888}table{border-collapse:collapse;background:#fff}th,td{padding:6px 8px;text-align:center}td img{width:80px;height:80px;display:block}thead th{font-weight:600}tbody th{text-align:right;font-weight:600}</style><table><thead><tr><th></th>${MOODS.map(m => `<th>${m}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`);
 await p.locator('table').screenshot({path: `${out}/sheet.png`});
 await p.close();
 console.log('sheet done');
 }

 if (record) {
  // The recording, frame by frame on Playwright's fake clock: every frame is exactly 1/30 s of the page's time
  // (its timers, animation frames and clock), so the result plays at true speed however long each screenshot takes.
  // (A live screencast of headless Chromium stalls for as long as a coach request is in flight, which would read as
  // a freeze in the thinking face; stepping the clock has no such gap.) Real events throughout, on the narrow panel.
  delay = 3600;
  bagItems.length = 0;
  fs.rmSync(frames, {recursive: true, force: true}); fs.mkdirSync(frames, {recursive: true});
  const p = await browser.newPage({viewport: {width: 430, height: 720}, deviceScaleFactor: 2});
  await p.clock.install(); await p.goto(base); await p.clock.runFor(1500);
  await p.locator('#coachButton').click();
  for (let i = 0; i < 200 && !await p.evaluate(() => document.querySelector('#coachHyzer svg')); i++) await p.clock.runFor(10);
  await p.waitForTimeout(800); // the panel's own open animation runs on real time
  const r = await p.locator('#coachHyzer').boundingBox(), line = await p.locator('#coachHyzerLine').boundingBox();
  const clip = {x: Math.max(0, r.x - 10), y: Math.max(0, r.y - 10)};
  clip.width = Math.min(430, line.x + 280) - clip.x; clip.height = Math.max(r.y + r.height, line.y + line.height) + 12 - clip.y;
  let n = 0;
  const frame = async () => {await p.clock.runFor(1000 / 30); await p.screenshot({path: `${frames}/${String(n++).padStart(5, '0')}.png`, clip});};
  const film = async seconds => {for (let i = 0; i < seconds * 30; i++) await frame();};
  const until = async (test, max = 30 * 15) => {for (let i = 0; i < max && !await p.evaluate(test); i++) await frame();};
  const moodIs = s => `document.querySelector('#coachHyzer svg')?.dataset.mood === '${s}'`;
  await film(1.2);                                                        // opens listening
  await p.locator('#coachTitle').click(); await film(4);                  // idle: blinks, glances, bob
  await p.locator('#coachHyzer').click(); await film(3);                  // a tap: his aside and a wink
  await ask(p, 'Which fairway for a wooded hole?');
  await until(moodIs('speaking'));                                        // thinking, for as long as the request takes
  await until(`!(${moodIs('speaking')})`);                                // speaking, then listening
  await p.locator('#coachTitle').click(); await film(1);
  // The Add to bag sheet opens over the coach, off camera; he cheers when it saves.
  await p.getByRole('button', {name: 'Add Destroyer to bag', exact: true}).first().click(); await p.clock.runFor(600);
  await p.locator('#saveDisc').click();
  for (let i = 0; i < 100 && !await p.evaluate(moodIs('celebrating')); i++) await p.clock.runFor(30);
  await p.clock.runFor(200);
  await until(`!(${moodIs('celebrating')})`); await film(1.5);           // celebrating, then idle
  await p.close();
  fs.writeFileSync(`${frames}/frames.json`, JSON.stringify({frames: [...Array(n).keys()].map(i => [String(i).padStart(5, '0') + '.png', i / 30]), crop: [0, 0, clip.width, clip.height], scale: 2}));
  console.log('frames', n, frames, `${(n / 30).toFixed(1)} s`);
 }
} finally {await browser.close(); server.close();}
