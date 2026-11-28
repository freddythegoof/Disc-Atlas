// Hyzer the Disc, drawn flat (Freddy's 2D redesign, Nov 28, 2026): a front-facing red disc with a subtle rim and a
// dark navy screen face in the middle, like a stamp that came alive. His eyes and mouth glow cyan-white on the screen.
// Plain inline SVG with no dependencies or assets. The coach loads this module only when the panel opens.
//
// Every glowing feature is one stroked quadratic curve [x1, y1, cx, cy, x2, y2, width, opacity]. A round-capped
// stroke with no length is a dot, a long thin one is a line or an arc, so every face has the same shape and one face
// morphs into the next by plain interpolation (a dot eye bends into a happy arc, and the eyes and mouth gather into
// the thinking dots). A face is a pose per mood. Changing mood eases the pose weights over 300 ms, so an interrupted
// change blends on from wherever he is, never a cut. Blinks, eye darts, the speaking mouth, the thinking dots and the
// bob are layers on top. The frame loop runs only while he is mounted (the coach panel is open) and never under
// reduced motion, where each mood is a held still face.

const GLOW = '#d9fbff', HALO = '#5fe3ff';
// A stroke centred at (x, y), `h` either side, its middle pushed `b` down (negative bends it up into an arc).
// `ly`/`ry` lift its ends (slants and the smirk); `o` is its opacity.
const seg = (x, y, h, b, w, {ly = 0, ry = 0, o = 1} = {}) => [x - h, y + ly, x, y + 2 * b + (ly + ry) / 2, x + h, y + ry, w, o];
const dot = (x, y, w, o = 1) => seg(x, y, 0.01, 0, w, {o});
const OFF = [0, 0, 0, 0, 0, 0, 0, 0];

// The faces, mood by mood. bang is the "!" and z the sleeping "z" (opacities); dim scales the whole glow;
// spin turns the rim's two stamp dashes (turns per second); bob/period/hop drive the body; tilt cocks his head.
const FACES = {
 // soft dot eyes and a small smile, set off-centre: the cocky smirk
 idle: {L: dot(-11, -5, 10), R: dot(11, -5, 10), M: seg(0.5, 8, 6.2, 2.2, 3, {ly: 0.4, ry: -1.6}), bang: 0, z: 0, dim: 1, spin: 0, bob: 1.1, period: 3.4, hop: 0, tilt: 0},
 // attentive: bigger eyes, a little higher, a small neutral mouth, his head cocked toward you
 listening: {L: dot(-11, -6, 11.5), R: dot(11, -6, 11.5), M: seg(0, 8.5, 3, 0.6, 3), bang: 0, z: 0, dim: 1, spin: 0, bob: 0.8, period: 3, hop: 0, tilt: -4},
 // the eyes and mouth gather into "…", which cycles while the rim spins
 thinking: {L: dot(-12, 0, 7.5), R: dot(12, 0, 7.5), M: dot(0, 0, 7.5), bang: 0, z: 0, dim: 1, spin: 0.55, bob: 0.6, period: 2.6, hop: 0, tilt: 0},
 // happy half-moon eyes; the mouth talks (a layer below)
 speaking: {L: seg(-11, -4, 3.8, -2.8, 4.6), R: seg(11, -4, 3.8, -2.8, 4.6), M: seg(0, 8, 5, 2, 3), bang: 0, z: 0, dim: 1, spin: 0, bob: 1, period: 1.9, hop: 0, tilt: 0},
 // closed happy arcs and a big grin, hopping, rim whirling
 celebrating: {L: seg(-11, -4, 5, -4.2, 3.4), R: seg(11, -4, 5, -4.2, 3.4), M: seg(0, 7, 8.5, 5, 4), bang: 0, z: 0, dim: 1, spin: 2, bob: 0, period: 1, hop: 3.4, tilt: 0},
 // clipped a tree: worried slanted eyes glancing aside, a small frown, and a "!"
 error: {L: seg(-13, -4.5, 4, 0, 4, {ly: 1.6, ry: -1.6}), R: seg(5, -4.5, 4, 0, 4, {ly: -1.6, ry: 1.6}), M: seg(-3, 10, 5, -2.2, 3), bang: 1, z: 0, dim: 1, spin: 0, bob: 0.5, period: 3, hop: 0, tilt: 0},
 // dim, eyes closed, a slow breath and a drifting "z"
 sleeping: {L: seg(-11, -3, 4.5, 1.6, 2.6), R: seg(11, -3, 4.5, 1.6, 2.6), M: seg(0, 8, 2.4, 0.3, 2.6), bang: 0, z: 1, dim: 0.6, spin: 0, bob: 0.7, period: 4.6, hop: 0, tilt: 0},
};
export const MOODS = Object.keys(FACES);
const face = mood => FACES[mood] || FACES.idle;
const KEYS = ['bang', 'z', 'dim', 'spin', 'bob', 'period', 'hop', 'tilt'];
// Faces whose eyes are open dots: they blink, dart and wink.
const LIVELY = {idle: 1, listening: 1};

const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const path = f => `M${f[0].toFixed(2)} ${f[1].toFixed(2)}Q${f[2].toFixed(2)} ${f[3].toFixed(2)} ${f[4].toFixed(2)} ${f[5].toFixed(2)}`;
const shift = (f, dx, dy) => [f[0] + dx, f[1] + dy, f[2] + dx, f[3] + dy, f[4] + dx, f[5] + dy, f[6], f[7]];
// A closed eye where this one sits: a short flat line through its middle.
const shut = f => {const x = (f[0] + f[4]) / 2, y = (f[1] + f[5] + 2 * f[3]) / 4; return [x - 4.6, y, x, y, x + 4.6, y, 2.4, f[7]];};

let uid = 0;
// The whole drawing as markup, posed in a mood. The launcher's still in web/index.html is this markup, idle.
export function svg(mood = 'idle', id = 'hz' + uid++) {
 const f = face(mood), feature = (name, v) => `<path class="hz-${name}-halo" d="${path(v)}" stroke-width="${v[6] + 4.5}" opacity="${(0.24 * v[7]).toFixed(3)}" stroke="${HALO}"/><path class="hz-${name}" d="${path(v)}" stroke-width="${v[6]}" opacity="${v[7]}"/>`;
 const glyph = (name, d, w, o) => `<g class="hz-${name}" opacity="${o}"><path d="${d}" stroke="${HALO}" stroke-width="${w + 4.5}" opacity=".24"/><path d="${d}" stroke-width="${w}"/></g>`;
 return `<svg class="hyzer-face" viewBox="-50 -50 100 100" data-mood="${mood}" focusable="false" aria-hidden="true">`
  + `<defs><radialGradient id="${id}s" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="#1b2f58"/><stop offset="1" stop-color="#091024"/></radialGradient></defs>`
  + `<g class="hz-body"><circle r="47" fill="#c81e2c"/><circle r="46.2" fill="none" stroke="#6e0b15" stroke-opacity=".5" stroke-width="1.6"/>`
  + `<g class="hz-dash"><path d="M-4.5-42.6h9M-4.5 42.6h9" stroke="#4a070d" stroke-opacity=".65" stroke-width="2.6" stroke-linecap="round"/></g>`
  + `<circle r="38" fill="#ad1823"/><circle r="38" fill="none" stroke="#ef6170" stroke-opacity=".45" stroke-width="1"/>`
  + `<path d="M-34-15A37 37 0 0 1-15-34" fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="2.6" stroke-linecap="round"/>`
  + `<rect x="-26" y="-20" width="52" height="40" rx="14" fill="url(#${id}s)" stroke="#050915" stroke-width="1.8"/>`
  + `<g class="hz-glow" fill="none" stroke="${GLOW}" stroke-linecap="round" stroke-linejoin="round" opacity="${f.dim}">`
  + feature('l', f.L) + feature('r', f.R) + feature('m', f.M)
  + glyph('bang', 'M20-13.5v6.5M20-2.6v.01', 3.2, f.bang) + glyph('z', 'M12-13h4.6l-4.6 5h4.6', 1.7, f.z * 0.9) + '</g>'
  + `<path d="M-19-16.5h22" stroke="#fff" stroke-opacity=".07" stroke-width="2.4" stroke-linecap="round"/></g></svg>`;
}

// Frames drawn by every live Hyzer on the page, so a test can prove a closed coach and reduced motion cost nothing.
export const stats = {frames: 0};

export function mount(host, {state = 'idle'} = {}) {
 host.innerHTML = svg(state);
 const root = host.firstElementChild, $ = s => root.querySelector(s);
 const parts = {l: [$('.hz-l'), $('.hz-l-halo')], r: [$('.hz-r'), $('.hz-r-halo')], m: [$('.hz-m'), $('.hz-m-halo')]};
 const body = $('.hz-body'), dash = $('.hz-dash'), glow = $('.hz-glow'), bang = $('.hz-bang'), zee = $('.hz-z');
 const still = matchMedia('(prefers-reduced-motion: reduce)');
 let mood = face(state) === FACES[state] ? state : 'idle', weights = {[mood]: 1}, from = weights, changed = -1e9;
 let raf = 0, last = 0, angle = 0, blinkAt = 0, blinkGap = 0, dartAt = 0, dart = [0, 0], dartTo = [0, 0], winkAt = -1e9;
 // When each mood last began: its own motion runs from there, so a mood on its way out keeps its rhythm.
 const since = {};
 const now = () => performance.now() / 1000;
 // The weight of each mood right now: an eased hand-over from the weights at the last change to the new mood.
 function blend(t) {
  const p = ease(Math.min(1, (t - changed) / 0.3)), w = {};
  for (const m in from) w[m] = from[m] * (1 - p);
  w[mood] = (w[mood] || 0) + p;
  if (p >= 1) {from = {[mood]: 1};}
  return w;
 }
 // One mood's pose at time t, with its own motion layer (seconds since this mood began).
 function pose(m, t, live) {
  const f = face(m), s = live ? t - (since[m] ?? 0) : 0;
  let {L, R, M} = f;
  if (m === 'thinking') {
   // the dots light and lift in turn, left to right
   const lift = i => live ? Math.max(0, Math.sin(s * 4.8 - i * 1.1)) : 0.5;
   [L, M, R] = [L, M, R].map((v, i) => {const k = lift(i); return [...shift(v, 0, -2.4 * k).slice(0, 7), 0.6 + 0.4 * k];});
  } else if (m === 'speaking') {
   // the mouth opens and closes at a talking pace that never quite repeats
   const open = live ? (0.5 - 0.5 * Math.cos(s * 15.5)) * (0.7 + 0.3 * Math.sin(s * 5.3)) : 0.5;
   M = mix(f.M, seg(0, 9, 3.2, 1.3, 8.5), open);
  }
  return {L, R, M};
 }
 function draw(t, live) {
  const w = live ? blend(t) : {[mood]: 1};
  let L = OFF, R = OFF, M = OFF; const k = {}; let lively = 0;
  for (const key of KEYS) k[key] = 0;
  for (const m in w) {
   const p = pose(m, t, live), f = face(m), a = w[m];
   L = L.map((v, i) => v + p.L[i] * a); R = R.map((v, i) => v + p.R[i] * a); M = M.map((v, i) => v + p.M[i] * a);
   for (const key of KEYS) k[key] += f[key] * a;
   if (LIVELY[m]) lively += a;
  }
  if (live && lively > 0) {
   // eye darts: a quick glance aside, held, then back
   if (t > dartAt) {
    const away = !dartTo[0] && !dartTo[1];
    dartTo = away ? [(Math.random() * 2 - 1) * 3.2, (Math.random() * 2 - 1) * 1.4] : [0, 0];
    dartAt = t + (away ? 0.6 + Math.random() * 1.1 : 2.5 + Math.random() * 4);
   }
   dart = mix(dart, dartTo, 1 - Math.exp(-(t - last) * 18));
   L = shift(L, dart[0] * lively, dart[1] * lively); R = shift(R, dart[0] * lively, dart[1] * lively); M = shift(M, dart[0] * 0.3 * lively, 0);
   // blinks every few seconds, sometimes twice
   if (t > blinkAt + 0.2) {blinkAt = t + 2.4 + Math.random() * 3.6; blinkGap = Math.random() < 0.2 ? 0.32 : 0;}
   const close = b => {const d = t - b; return d < 0 || d > 0.2 ? 0 : d < 0.08 ? smooth(d / 0.08) : 1 - smooth((d - 0.08) / 0.12);};
   const shutness = Math.max(close(blinkAt), blinkGap ? close(blinkAt - blinkGap) : 0) * lively;
   // a tap gets a wink (his aside is the coach's; the mood never moves)
   const wd = t - winkAt, wink = (wd < 0 || wd > 0.75 ? 0 : wd < 0.12 ? smooth(wd / 0.12) : wd < 0.5 ? 1 : 1 - smooth((wd - 0.5) / 0.25)) * lively;
   L = mix(L, shut(L), shutness);
   R = mix(mix(R, shut(R), shutness), seg(R[2], R[1] + 1, 4.4, -3.2, 3.4), wink);
   M = mix(M, seg(1, 8, 6.4, 2.6, 3, {ly: 0.6, ry: -2.6}), wink * 0.6);
  }
  for (const [name, f] of [['l', L], ['r', R], ['m', M]]) {
   const [core, halo] = parts[name], d = path(f);
   core.setAttribute('d', d); core.setAttribute('stroke-width', f[6].toFixed(2)); core.setAttribute('opacity', f[7].toFixed(3));
   halo.setAttribute('d', d); halo.setAttribute('stroke-width', (f[6] + 4.5).toFixed(2)); halo.setAttribute('opacity', (0.24 * f[7]).toFixed(3));
  }
  glow.setAttribute('opacity', k.dim.toFixed(3));
  bang.setAttribute('opacity', k.bang.toFixed(3));
  // the "!" pops in with a small overshoot; the "z" drifts up and fades, again and again
  const e = t - (since.error ?? -1e9), pop = live ? 1 + 0.35 * Math.exp(-e * 7) * Math.sin(e * 14) : 1;
  bang.setAttribute('transform', `translate(20 -6) scale(${pop.toFixed(3)}) translate(-20 6)`);
  const zt = live ? ((t - (since.sleeping ?? 0)) / 3.2) % 1 : 0.35;
  zee.setAttribute('opacity', (k.z * 0.9 * (live ? Math.sin(Math.PI * zt) : 1)).toFixed(3));
  zee.setAttribute('transform', `translate(${(zt * 4).toFixed(2)} ${(-zt * 7).toFixed(2)})`);
  // the body: a gentle bob and breath, a hop when he cheers, a shiver when he hits the tree
  let y = 0, x = 0, scale = 1;
  if (live) {
   y = k.bob * Math.sin(2 * Math.PI * t / Math.max(0.5, k.period)) - k.hop * Math.abs(Math.sin(Math.PI * (t - (since.celebrating ?? 0)) / 0.5));
   scale = 1 + 0.012 * Math.sin(2 * Math.PI * t / Math.max(0.5, k.period) + 1);
   if (e < 0.6) x = 2.2 * Math.sin(e * 55) * Math.exp(-e * 6);
   angle = (angle + k.spin * 360 * Math.min(0.1, t - last)) % 360;
  }
  body.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${k.tilt.toFixed(2)}) scale(${scale.toFixed(4)})`);
  dash.setAttribute('transform', `rotate(${angle.toFixed(1)})`);
  last = t;
 }
 function frame() {raf = requestAnimationFrame(frame); stats.frames++; draw(now(), true);}
 function start() {
  cancelAnimationFrame(raf); raf = 0;
  if (still.matches) {from = {[mood]: 1}; draw(0, false); return;}
  last = now(); blinkAt = last + 1.2; dartAt = last + 1.8; since[mood] ??= last; raf = requestAnimationFrame(frame);
 }
 const poke = () => {winkAt = now();};
 host.addEventListener('click', poke);
 still.addEventListener('change', start);
 start();
 return {
  setState(next) {
   if (!FACES[next] || next === mood) return;
   const t = now();
   if (!still.matches) {from = blend(t); changed = t;}
   mood = next; since[next] = t; root.dataset.mood = next;
   if (still.matches) draw(0, false);
  },
  get state() {return mood;},
  dispose() {cancelAnimationFrame(raf); raf = 0; host.removeEventListener('click', poke); still.removeEventListener('change', start); host.replaceChildren();},
 };
}

export default mount;
