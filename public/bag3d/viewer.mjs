import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { advanceTime, poseAt } from './motion.mjs';
import { attachDiscFeatures,bagDiscGeometry } from './disc-features.mjs';
import {photoSurface} from '../disc3d/photo.mjs';
import {photoStampFor} from '../disc3d/photo-stamps.mjs';
import {PLASTICS} from '../disc3d/mesh.mjs';
import {catalogStampAsset,stampTexture,stampGeometry,stampMaterial,catalogStampPlacement,colorStyle} from '../disc3d/stamp.mjs';
import {DETAIL,detailSegments,detailPixelRatio,photoTier,PHOTO_TIERS} from '../disc3d/quality.mjs';
import {overmoldColors} from '../disc3d/overmold.mjs';
import {parseHalo} from '../disc3d/halo.mjs';
import {haloUniforms,setHalo,patchHalo} from '../disc3d/halo-shader.mjs';
import {FUZED_SAW,parseFuzed} from '../disc3d/fuzed.mjs';
import {fuzedUniformsFor,patchFuzed} from '../disc3d/fuzed-shader.mjs';
import {isClear,clearTint,clearSplit,clearPart,clearRig,pageColor,CLEAR_ORDER} from '../disc3d/clear.mjs';
import { bagLayout, GLB_ACCENT_POSE, MAIN, TOP, FRONT, DISC, BAG_BOX, STAGE, stageMode, scatterFrame } from './bag-layout.mjs';
import {desktopPulledLayout,phonePulledFit,phonePulledLayout,PHONE_PULLED_COUNT,PHONE_PULLED_MAX,PULLED_SIZE_MS,PULLED_SPACE} from './pulled-sizing.mjs';
export { parseDiscParams } from './disc-state.mjs';
export { bagLayout, depthOrder } from './bag-layout.mjs';

const VIEWS = {
  home: { position: [.60, .24, 1.14], target: [0, .025, 0] },
  front: { position: [0, .10, 1.29], target: [0, .025, 0] },
  rear: { position: [-.55, .22, -1.17], target: [0, .025, 0] },
  // Disc Atlas page framing: a slight three-quarter view that keeps the main opening, the
  // front go-to pocket and the top putter pocket readable in a 4:5 box, with headroom for a
  // putter slid up out of the top pocket.
  page: { position: [.20, .20, 1.33], target: [0, .075, 0] },
};
// Fabric follows the builder's regions. Zipper tape, teeth and hardware keep their GLB finish.
const SHELL = 'Charcoal woven shell';
const FABRIC = {
  [SHELL]: 'body',
  'Graphite pocket panels': 'secondary',
  'Soft black piping': 'trim',
  'Back padding and webbing': 'body',
  'Tonal seam thread': 'trim',
};
// The site's spring, cubic-bezier(.2,1.35,.35,1), solved for progress at time t.
const spring = t => { let lo = 0, hi = 1, u = t; const b = (p, a, c) => 3 * (1 - p) * (1 - p) * p * a + 3 * (1 - p) * p * p * c + p * p * p; for (let i = 0; i < 16; i++) { u = (lo + hi) / 2; if (b(u, .2, .35) < t) lo = u; else hi = u; } return b(u, 1.35, 1); };
const easeOut = t => 1 - (1 - t) ** 3;
const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const LIFT_MS = 360, MOVE_MS = 450, YAW_MS = 650, SLIDE_MS = 620, TOP_MS = 600, STOW_MS = 520, STOW_STAGGER = 70, STOW_WAVE = 240, GLOW_MS = 160, ZOOM_MS = 220;
// After the slide out of its pocket (most of SLIDE_MS), an out disc travels to its staged spot
// beside or around the bag. Discs already out glide to new spots when the staging changes, and
// the camera pulls back (or comes in) as far as the staged discs need.
const TRAVEL_MS = 480, TRAVEL_AT = .75, SLIDE_TOTAL = SLIDE_MS * TRAVEL_AT + TRAVEL_MS, RESTAGE_MS = 650, PULL_MS = 650;
// A path that would cross the bag arcs out in front of it, through this depth.
const ARC_Z = .42;
// Staged discs and their names stay this far (px) inside the canvas; the scatter is planned with
// STAGE_EDGE (px) to the canvas's edges, so the discs nearest them have room to breathe.
const FRAME_MARGIN = 8, STAGE_EDGE = 12;
// Turntable: px of horizontal travel before a press becomes a drag (less stays a tap), and the
// turn per px. A release coasts at the swipe's speed over its last SPIN_SAMPLE_MS (capped at
// SPIN_MAX rad/s, none if it held still for SPIN_HOLD_MS), slowing by SPIN_FRICTION per second
// until it falls under SPIN_STOP rad/s.
const DRAG_PX = 8, TURN_PER_PX = .012, SPIN_SAMPLE_MS = 90, SPIN_HOLD_MS = 70, SPIN_MAX = 12, SPIN_FRICTION = 3, SPIN_STOP = .15;
// A hovered disc lights up in its own color at this emissive intensity.
const GLOW = 1.1;
export const MAX_ZOOM = 3;
const Y_AXIS = new THREE.Vector3(0, 1, 0), X_AXIS = new THREE.Vector3(1, 0, 0), Z_AXIS = new THREE.Vector3(0, 0, 1), WHITE = new THREE.Color(1, 1, 1);
const clamp01 = value => Math.min(1, Math.max(0, value));
// Slide-out runs in two overlapping stages, like pulling a disc out by hand.
const stage = (progress, from, to) => easeInOut(clamp01((progress - from) / (to - from)));
// In top view a hovered disc rises this share of the way toward the camera, above every pocket.
const TOP_LIFT = .3;
// Let input and painting run between the heavy mount phases on slower phones.
const yieldToMain = () => new Promise(resolve => setTimeout(resolve, 0));
// Software WebGL (SwiftShader, llvmpipe, blocklisted GPUs) is CPU-bound: detect it so the
// viewer can drop multisampling, cap resolution and skip ambient motion there.
export function softwareRenderer() {
  try {
    const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch { return false; }
}

/** Mount into a sized container. dispose() releases GPU resources and listeners. */
export async function mountBag(container, {
  modelUrl = new URL('./charcoal-bag.glb', import.meta.url).href,
  background = 'neutral',
  animated = !matchMedia('(prefers-reduced-motion: reduce)').matches,
  discColors = [],
  putterSlots = [],
  goToDisc = null,
  onReady = () => {},
  // Disc Atlas extensions. Defaults keep the original standalone behavior.
  interaction = 'orbit',
  turn = true,
  view: initialView = 'home',
  contactShadow = null,
  layout = null,
  bagColor = null,
  bagColorway = {},
  accentColor = null,
  // Display customization: the player's stamp appearance (DisplayPalette.stampStyle()); null is today's stamp.
  stampStyle = null,
  // A copy's own stamp look (placement.stamp, docs/stamp-look-extraction.md) resolved to a style
  // (DisplayPalette.stampStyleFor); without it every disc wears `stampStyle`.
  stampStyleFor = null,
  compartmentDuration = 2.15,
  maxPixels = Infinity,
  ambientFps = 0,
  quality = 'high',
  toneMapping = 'aces',
  puttersOut = true,
  dragSurface = null,
} = {}) {
  const low = quality === 'low' || (quality === 'auto' && softwareRenderer());
  if (low) animated = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(33, 1, .02, 10);
  const target = new THREE.Vector3();
  const renderer = new THREE.WebGLRenderer({ antialias: !low, alpha: true });
  container.dataset.quality = low ? 'low' : 'high';
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // 'neutral' (Khronos PBR Neutral) keeps disc colors true to their chosen hex; ACES
  // desaturates bright, camera-facing discs toward pastel.
  renderer.toneMapping = toneMapping === 'neutral' ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = toneMapping === 'neutral' ? .75 : .90;
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D charcoal disc-golf backpack. Drag to rotate; scroll to zoom.');
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
  container.append(renderer.domElement);
  const placeCamera = name => {
    const preset = VIEWS[name] ?? VIEWS.home;
    camera.position.set(...preset.position);
    target.set(...preset.target);
    camera.lookAt(target);
  };
  placeCamera(initialView);
  let controls = null;
  if (interaction === 'orbit') {
    const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(target);
    controls.enableDamping = true;
    controls.dampingFactor = .07;
    controls.enablePan = false;
    controls.minDistance = .72;
    controls.maxDistance = 2.3;
    controls.minPolarAngle = .30;
    controls.maxPolarAngle = Math.PI * .78;
    controls.update();
    controls.saveState();
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, .02);
  scene.environment = environment.texture;
  scene.environmentIntensity = .55;
  room.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xe6efff, 0x42413e, 1.0));
  const key = new THREE.DirectionalLight(0xfff5e9, 2.0);
  key.position.set(-.65, 1.0, 1.3);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xdbe8ff, 1.0);
  fill.position.set(.9, .25, -.7);
  scene.add(fill);
  const front = new THREE.DirectionalLight(0xffffff, .3);
  front.position.set(0, .1, 1.2);
  scene.add(front);

  // A faint contact shadow anchors the floating object without requiring shadow maps.
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const ctx = shadowCanvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(25,30,35,.24)');
  gradient.addColorStop(.45, 'rgba(25,30,35,.10)');
  gradient.addColorStop(1, 'rgba(25,30,35,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(.65, .48), shadowMaterial);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -.307;
  scene.add(shadow);
  const float = new THREE.Group();
  scene.add(float);
  let time = 0, last = performance.now(), active = animated, dragging = false, resumeAt = 0, offset = 0, disposed = false;
  let yaw = 0, yawTween = null, needsRender = true, loopOn = false, visible = true, lastRender = 0, lastFrame = 0;
  // Top view: the camera moves on a sphere around the target, from the current angle to
  // straight down over the putter pocket. Orbit controls (standalone mode) pause during the move.
  // `overhead` is how far the camera has come (0 = page view, 1 = straight down).
  let topView = false, beforeTop = null, cameraTween = null, cameraWaiters = [], overhead = 0, topPose = null;
  // Zoom renders a window of the full frame (a camera view offset), so projections, hit targets
  // and labels all follow it. zoomCenter is the window's center in the frame (0–1).
  let zoomLevel = 1, zoomCenter = { x: .5, y: .5 }, zoomTween = null;
  let puttersOutState = Boolean(puttersOut), glowKey = null;
  // Staging: the out discs in the order they came out, each one's side, the layout in use
  // ('scatter' or null), whether it spreads around the bag or only beside it (or takes staggered rows), the disc size and
  // names ('below' or 'flush' their discs), and the camera's pull-back (1 = the page view).
  let outKeys = [], sides = new Map(), stagedMode = null, stageAround = false, stageBrick = false, stageScale = null, nameSpot = 'below', stageFits = true, pull = 1, pullGoal = 1, pullTween = null;
  let desktopSizeState=null,desktopFloorCache=null,phoneSizeState=null;
  const homeCamera = () => { const preset = VIEWS[initialView] ?? VIEWS.home; return { position: new THREE.Vector3(...preset.position), target: new THREE.Vector3(...preset.target) }; };
  const sphericalAt = (position, center) => new THREE.Spherical().setFromVector3(position.clone().sub(center));
  const placeOnSphere = (spherical, center) => { camera.position.setFromSpherical(spherical).add(center); target.copy(center); camera.lookAt(target); if (controls) controls.target.copy(target); };
  const finishCamera = () => { const waiters = cameraWaiters; cameraWaiters = []; for (const resolve of waiters) resolve(topView); container.dispatchEvent(new CustomEvent('bagviewlayout')); };
  // Clear discs (disc3d/clear.mjs) filter what is behind them: the bag, or where nothing is, the page. Its colour is
  // read again when the background or the theme changes.
  let clearRecords = null;
  const repaintClear = () => { if (!clearRecords) return; const color = pageColor(container); for (const record of clearRecords.values()) record.clear?.page(color); invalidate(); };
  window.addEventListener('atlas-theme-change', repaintClear);
  const setBackground = value => {
    if (!['neutral', 'transparent'].includes(value)) throw new Error('Background must be neutral or transparent');
    container.dataset.background = value;
    container.style.background = value === 'neutral' ? '#eeefec' : 'transparent';
    repaintClear();
    shadow.visible = contactShadow ?? value === 'neutral';
    invalidate();
  };
  // Render only while something moves; ambient floating can run at a reduced frame rate.
  const invalidate = () => { needsRender = true; startLoop(); };
  const startLoop = () => {
    if (disposed || !visible || !frame) return;
    // Re-arm a loop whose frame callback never arrived (a dropped rAF would otherwise stall it).
    if (loopOn && performance.now() - lastFrame < 250) return;
    if (loopOn) renderer.setAnimationLoop(null);
    loopOn = true;
    last = lastFrame = performance.now();
    renderer.setAnimationLoop(frame);
  };
  const stopLoop = () => { if (loopOn) { loopOn = false; renderer.setAnimationLoop(null); } };
  let frame = null;
  setBackground(background);
  // Cap the drawing buffer so a large bag on a dense display stays affordable. Software
  // renderers draw motion at half resolution and settle on one full-resolution frame.
  // While a pulled disc is drawn the 3D viewer's way (detail looks, below), the canvas draws at the viewer's
  // own pixel ratio, past `maxPixels`: a disc shown 400 px wide must not be upscaled from a smaller render.
  let fullRatio = 1, motionRatio = false, detailRatio = false;
  const ratioFor = (width, height) => {
    const ratio = Math.max(.5, Math.min(devicePixelRatio, low ? 1 : 2, Math.sqrt(maxPixels / (width * height))));
    return detailRatio && !low ? Math.max(ratio, detailPixelRatio()) : ratio;
  };
  const applyRatio = moving => {
    const ratio = moving && low ? Math.max(.35, fullRatio / 2) : fullRatio;
    if (renderer.getPixelRatio() === ratio) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(Math.max(container.clientWidth, 1), Math.max(container.clientHeight, 1), false);
    motionRatio = ratio !== fullRatio;
  };
  let sized = { width: 0, height: 0 };
  const resize = () => {
    const width = Math.max(container.clientWidth, 1), height = Math.max(container.clientHeight, 1);
    sized = { width, height };
    fullRatio = ratioFor(width, height);
    renderer.setPixelRatio(fullRatio);
    motionRatio = false;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    applyZoom();
    // The top view's fit depends on the aspect ratio.
    if (topView && !cameraTween && topPose) { const pose = topPose(); placeOnSphere(pose.spherical, pose.target); }
    invalidate();
    container.dispatchEvent(new CustomEvent('bagviewlayout'));
  };
  function applyZoom() {
    const width = Math.max(container.clientWidth, 1), height = Math.max(container.clientHeight, 1);
    if (zoomLevel <= 1.0001) camera.clearViewOffset();
    else camera.setViewOffset(width, height, (zoomCenter.x - .5 / zoomLevel) * width, (zoomCenter.y - .5 / zoomLevel) * height, width / zoomLevel, height / zoomLevel);
    camera.updateProjectionMatrix();
  }
  // The frame point under `anchor` (container pixels; default the center) stays put.
  const zoomGoal = (value, anchor) => {
    const level = Math.min(MAX_ZOOM, Math.max(1, value)), half = .5 / level;
    const ax = anchor ? anchor.x / Math.max(container.clientWidth, 1) : .5, ay = anchor ? anchor.y / Math.max(container.clientHeight, 1) : .5;
    const fx = zoomCenter.x + (ax - .5) / zoomLevel, fy = zoomCenter.y + (ay - .5) / zoomLevel;
    const clamp = value => Math.min(1 - half, Math.max(half, value));
    return { level, center: { x: clamp(fx - (ax - .5) / level), y: clamp(fy - (ay - .5) / level) } };
  };
  const setZoom = (value, { anchor = null, instant = !active } = {}) => {
    const goal = zoomGoal(value, anchor);
    if (instant) {
      zoomTween = null; zoomLevel = goal.level; zoomCenter = goal.center; applyZoom(); invalidate();
      container.dispatchEvent(new CustomEvent('bagviewlayout'));
    } else { zoomTween = { from: { level: zoomLevel, center: { ...zoomCenter } }, to: goal, start: performance.now() }; invalidate(); }
    container.dispatchEvent(new CustomEvent('bagzoom', { detail: { zoom: goal.level } }));
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  // Offscreen or hidden containers stop drawing entirely; a geometric check confirms
  // before stopping. Motion keeps wall-clock time, so it resumes at the right pose.
  const onScreen = () => {
    const rect = container.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth;
  };
  const intersection = new IntersectionObserver(entries => {
    visible = entries.at(-1).isIntersecting || onScreen();
    // A coast nobody can see ends where it is.
    if (visible) invalidate(); else { settleTurn(); stopLoop(); }
  });
  intersection.observe(container);
  if (controls) {
    controls.addEventListener('start', () => { dragging = true; });
    controls.addEventListener('end', () => { dragging = false; resumeAt = performance.now() + 1800; });
    controls.addEventListener('change', () => invalidate());
  }
  const visibilityChanged = () => { last = performance.now(); if (!document.hidden) invalidate(); else settleTurn(); };
  document.addEventListener('visibilitychange', visibilityChanged);
  const contextLost = event => {
    event.preventDefault();
    stopLoop();
    container.dispatchEvent(new CustomEvent('bagviewererror', { detail: 'The 3D display was interrupted. Reload to continue.' }));
  };
  renderer.domElement.addEventListener('webglcontextlost', contextLost);

  // Turntable: a horizontal drag spins the bag. Let go mid-swipe and it coasts to a stop
  // (momentum); let go after holding still and it stops right there. Either way it holds the
  // angle it is left at. A press that moves less than DRAG_PX, or mostly vertically, stays a
  // tap, so a disc under it still toggles. A press on a coasting bag catches it (and is no tap).
  // Vertical swipes stay with the page (touch-action: pan-y), and wheel never zooms. The press
  // can start anywhere on `dragSurface` (the page's box that also holds the discs' hit targets),
  // except on its buttons; a tap on the canvas itself (empty space) is a `bagclick`.
  const pointer = { press: null };
  const turntable = interaction === 'turntable';
  const surface = dragSurface ?? renderer.domElement, listening = new AbortController();
  // The coast: `velocity` in radians per second, decaying by SPIN_FRICTION per second.
  let spin = null;
  // The turn (a drag, or its coast) is over: targets and labels follow the bag again.
  const settleTurn = () => {
    spin = null;
    if (!turntable || !dragging) return;
    dragging = false;
    surface.style.cursor = '';
    if (turntable) renderer.domElement.style.cursor = 'pointer';
    container.dispatchEvent(new CustomEvent('bagdragend'));
    container.dispatchEvent(new CustomEvent('bagviewlayout'));
  };
  // The swipe's speed over its last SPIN_SAMPLE_MS (0 if it held still before letting go).
  const releaseVelocity = (samples, now) => {
    const end = samples.at(-1), from = samples.find(sample => now - sample.t <= SPIN_SAMPLE_MS) ?? end;
    if (!end || now - end.t > SPIN_HOLD_MS || end.t - from.t < 8) return 0;
    const velocity = (end.yaw - from.yaw) / ((end.t - from.t) / 1000);
    return Math.max(-SPIN_MAX, Math.min(SPIN_MAX, velocity));
  };
  if (turntable) {
    const el = renderer.domElement, signal = listening.signal;
    el.style.touchAction = 'pan-y';
    el.style.cursor = 'pointer';
    surface.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.target.closest?.('button,a,input,select,textarea')) return;
      // A second finger makes it a pinch (the page's): drop the turn.
      if (!event.isPrimary) { cancelPress(); return; }
      const caught = spin !== null;
      spin = null;
      pointer.press = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, drag: false, caught, empty: event.target === el, samples: [{ t: event.timeStamp, yaw }] };
    }, { signal });
    surface.addEventListener('pointermove', event => {
      const press = pointer.press;
      if (!press || event.pointerId !== press.id) return;
      const dx = event.clientX - press.x, dy = event.clientY - press.y;
      if (!press.drag) {
        if (Math.abs(dx) < DRAG_PX || Math.abs(dx) < Math.abs(dy)) return;
        press.drag = true;
        surface.setPointerCapture(event.pointerId);
        surface.style.cursor = el.style.cursor = 'grabbing';
        if (!dragging) { dragging = true; container.dispatchEvent(new CustomEvent('bagdragstart')); }
      }
      yawTween = null;
      yaw = press.yaw + dx * TURN_PER_PX;
      press.samples.push({ t: event.timeStamp, yaw });
      if (press.samples.length > 24) press.samples.shift();
      invalidate();
    }, { signal });
    const release = event => {
      const press = pointer.press;
      if (!press || event.pointerId !== press.id) return;
      pointer.press = null;
      if (press.drag) {
        // Reduced motion (and the software path) stops where the user let go.
        const velocity = event.type === 'pointerup' && active ? releaseVelocity(press.samples, event.timeStamp) : 0;
        if (Math.abs(velocity) > SPIN_STOP * 2) { spin = { velocity }; invalidate(); } else settleTurn();
      } else if (press.caught) settleTurn();
      else if (event.type === 'pointerup' && press.empty) {
        // Where the tap landed, in container pixels (the same frame as the pocket and bag rects).
        const box = container.getBoundingClientRect();
        container.dispatchEvent(new CustomEvent('bagclick', { detail: { x: event.clientX - box.left, y: event.clientY - box.top } }));
      }
    };
    surface.addEventListener('pointerup', release, { signal });
    surface.addEventListener('pointercancel', release, { signal });
  }
  // A second finger turns the gesture into a pinch (handled by the page): drop the turn, coast included.
  const cancelPress = () => {
    pointer.press = null;
    settleTurn();
  };
  const turnHome = (instant = !active) => {
    settleTurn();
    const home = Math.round(yaw / (Math.PI * 2)) * Math.PI * 2;
    if (instant || Math.abs(yaw - home) < 1e-4) { yaw = 0; yawTween = null; invalidate(); return; }
    yawTween = { from: yaw - home, start: performance.now() };
    yaw -= home;
    invalidate();
  };

  let gltf;
  let discFeatures;
  let mixer, flapAction, flapDuration = 1, compartmentOpen = false, flapMotion = null, flapWaiters = [];
  const discGroup = new THREE.Group();
  const records = new Map();clearRecords = records;
  const moldGeometries=new Map(),detailGeometries=new Map();
  let discGeometry, discTemplate, ghostMaterial, fabric = [], accentMaterials = [], placeholders = [], accents = [], glbDiscs = [];
  let layoutMode = false, appliedBagColor = null, accent = new THREE.Color(accentColor ?? '#80bcb0'), liftedKey = null, clipped = { main: 0, putter: 0, goTo: 0 };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stopLoop();
    observer.disconnect();
    intersection.disconnect();
    listening.abort();
    document.removeEventListener('visibilitychange', visibilityChanged);
    window.removeEventListener('atlas-theme-change', repaintClear);
    renderer.domElement.removeEventListener('webglcontextlost', contextLost);
    controls?.dispose();
    if (mixer && gltf) { mixer.stopAllAction(); mixer.uncacheRoot(gltf.scene); }
    const geometries = new Set(), materials = new Set([...(discFeatures?.originalMaterials ?? []), ...(ghostMaterial ? [ghostMaterial] : [])]), textures = new Set();
    for (const record of records.values()) for(const material of [record.mesh.material,record.detail?.base.material??[]].flat())materials.add(material);
    for(const entry of [...moldGeometries.values(),...detailGeometries.values()])geometries.add(entry.geometry);
    scene.traverse(object => {
      object.userData.disposePhoto?.();
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) for (const material of [object.material].flat()) materials.add(material);
    });
    for (const material of materials) {
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      material.dispose();
    }
    for (const geometry of geometries) geometry.dispose();
    for (const texture of textures) texture.dispose();
    environment.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    for (const resolve of flapWaiters) resolve(compartmentOpen);
    flapWaiters = [];
  };
  try {
    await yieldToMain();
    gltf = await new GLTFLoader().loadAsync(modelUrl);
    await yieldToMain();
    float.add(gltf.scene);
    discFeatures = attachDiscFeatures(THREE, gltf.scene, {
      onChange: state => container.dispatchEvent(new CustomEvent('discstatechange', { detail: state })),
    });
    discFeatures.api.setDiscColors(discColors);
    discFeatures.api.setPutterSlots(putterSlots);
    discFeatures.api.setGoToDisc(goToDisc);
    const flapClip = gltf.animations.find(clip => clip.name === 'OpenCloseCompartment');
    if (flapClip) {
      mixer = new THREE.AnimationMixer(gltf.scene);
      flapAction = mixer.clipAction(flapClip);
      flapAction.setLoop(THREE.LoopOnce, 1);
      flapAction.clampWhenFinished = true;
      flapAction.play();
      flapAction.paused = true;
      flapDuration = flapClip.duration;
    }
    const seen = new Set();
    gltf.scene.traverse(object => {
      if (object.isMesh && Number.isInteger(object.userData.discSlot)) glbDiscs.push(object);
      if (object.userData.role === 'go-to-placeholder') placeholders.push(object);
      if (object.userData.role === 'go-to-accent') accents.push(object);
      for (const material of object.isMesh ? [object.material].flat() : []) {
        if (seen.has(material)) continue;
        seen.add(material);
        if (Object.hasOwn(FABRIC, material.name)) fabric.push({ material, original: material.color.clone() });
        if (material.name === 'GoTo highlight') accentMaterials.push(material);
      }
    });
    glbDiscs.sort((a, b) => a.userData.discSlot - b.userData.discSlot);
    discGeometry = glbDiscs[0].geometry;
    discTemplate = discFeatures.originalMaterials.values().next().value;
    ghostMaterial = new THREE.MeshBasicMaterial({ color: '#a9b8c9', transparent: true, opacity: .07, depthWrite: false });
    float.add(discGroup);
    setTimeout(() => warmDetail(), 1500);
  } catch (error) {
    dispose();
    throw error;
  }

  const shell = fabric.find(entry => entry.material.name === SHELL);
  // Missing swatches use the legacy tonal fabric, or the original GLB colors for default charcoal.
  const luminance = color => .2126 * color.r + .7152 * color.g + .0722 * color.b;
  const setBagColor = (value, colorway = {}) => {
    const legacy = value == null ? null : new THREE.Color(value);
    for (const {material, original} of fabric) {
      const swatch = colorway[FABRIC[material.name]];
      if (swatch != null) material.color.set(swatch);
      else if (legacy) material.color.copy(legacy).multiplyScalar(luminance(original) / luminance(shell.original));
      else material.color.copy(original);
    }
    appliedBagColor = colorway.body != null || legacy ? '#' + shell.material.color.getHexString() : null;
    invalidate();
  };
  // A new stamp style drops the drawn stamps; the next look (syncLook) draws them again in it.
  let currentStampStyle = stampStyle;
  const setStampStyle = value => {
    currentStampStyle = value || null;
    for (const record of records.values()) if (record.ink) { record.mesh.remove(record.ink); record.ink.userData.disposeStamp(); record.ink = null; syncLook(record); }
    invalidate();
  };
  const setAccentColor = value => {
    accent = new THREE.Color(value ?? '#80bcb0');
    for (const material of accentMaterials) { material.color.copy(accent); material.emissive.copy(accent).multiplyScalar(.18); }
    for (const record of records.values()) paintDisc(record);
    invalidate();
  };
  const paintDisc = record => {
    if (record.placement.empty) return;
    const materials = [record.mesh.material].flat();
    // Every disc renders clean (no accent rim or glow, the go-to included), except the hovered
    // one, which lights up in its own color.
    for(const material of materials){material.emissive.copy(material.color).lerp(WHITE, .3);
    material.emissiveIntensity = (record.glow ?? 0) * GLOW;}
    // A clear disc glows through its passes' shine, in its own colour and at half strength: added over the page it
    // shows through, the opaque glow's whitened colour would wash the plastic out to white.
    for(const material of record.clear?.materials ?? [])if(material.userData.clear==='shine'){material.emissive.copy(material.color);material.emissiveIntensity=materials[0].emissiveIntensity*.5;}
    // A photo plate glows with the plate it covers.
    for(const child of record.mesh.children)if(child.userData.disposePhoto){child.material.emissive.copy(materials[0].emissive);child.material.emissiveIntensity=materials[0].emissiveIntensity;}
  };

  // A pulled disc shown larger than the bag ever showed one before its pulled discs grew (124 px across)
  // is drawn the 3D viewer's way (disc3d/quality.mjs): the viewer's finer lathe, its default premium
  // plastic lit by the room as strongly as the viewer lights it, and the photo with its relief, decoded for
  // the size it shows at, the viewer's own (1024) when large. The canvas meanwhile draws at the viewer's
  // pixel ratio. A smaller disc (a whole bag out) keeps the bag's own lighter path, as does every disc
  // in the bag. `shown` is a disc's settled diameter (container px); a disc changes back once it has
  // shrunk (after its glide) or is home in its pocket.
  const DETAIL_FROM = 128;
  let photoAfter = 0;
  const photosMoving = (now = performance.now()) => {
    if (!photoAfter) return false;
    if (now < photoAfter || pullTween) return true;
    // A resize can restage an unchanged destination while its existing slide
    // is still moving. A new duration of zero must not release that slide's photo.
    for (const record of records.values()) if (record.slide !== record.slideTo || (record.spot?.from && now - record.spot.start < record.spot.duration)) return true;
    photoAfter = 0;
    return false;
  };
  const detailMaterial = color => new THREE.MeshPhysicalMaterial({ color, ...PLASTICS.premium, envMap: environment.texture, envMapIntensity: DETAIL.environment / renderer.toneMappingExposure });
  // A clear copy's photo is cut at its plate edge and, with the plastic's true colour, retinted (disc3d/photo.mjs).
  // A FuZed copy’s photo stops at its saw ring and never takes a true colour.
  const clearPhotoOptions = (placement, overmold, fuzed = false) => { const clear = clearSplit(placement.finish, { overmold, opacity: placement.opacity ?? null, rimOpacity: placement.rimOpacity }).plate; const tint = clearTint(placement.finish, placement.color, placement.trueColor, { overmold: overmold || fuzed }); return { clear, tint: tint.sampled ? tint.tint : null }; };
  const fuzedRadius = parts => parts.fuzed ? FUZED_SAW.inner * parts.shape.diameter / 2 : null;
  // A FuZed copy's saw and inclusions (fuzed-shader.mjs): one set of uniforms per copy's model, shared by all its materials.
  const paintFuzed = (material, model) => patchFuzed(material, fuzedUniformsFor(model));
  // A clear copy's passes, lit as a pulled disc's premium plate is (its band's with the copy's own Halo uniforms). An
  // overmold's flight plate and rim piece each at their own opacity (docs/overmold-dual-opacity.md): a part at 100 stays
  // the mesh's opaque plastic. Null when neither part is clear.
  const clearDisc = (mesh, placement, { overmold, band, halo, fuzed = false }) => {
    const split = clearSplit(placement.finish, { overmold, opacity: placement.opacity ?? null, rimOpacity: placement.rimOpacity });
    if (!split.plate && !split.rim) return null;
    const base = () => detailMaterial(new THREE.Color()), colors = overmold ? overmoldColors(placement.color, { rim: placement.rimColor }) : null;
    const plate = split.plate ? clearPart(fuzed ? () => paintFuzed(base(), placement.fuzed) : base) : null, shared = plate ? { page: plate.page } : {};
    const rim = band ? clearPart(halo ? () => paintHalo(base(), placement.haloModel) : base, shared) : split.rim ? clearPart(base, shared) : null;
    // The plastic's true colour, when the copy has one (docs/clear-plastic-true-color.md).
    const tint = clearTint(placement.finish, colors ? colors.plate : placement.color || '#e6c668', placement.trueColor, { overmold: overmold || fuzed, opacity: placement.opacity });
    plate?.paint(tint.wall, PLASTICS.premium, { exponent: tint.exponent, opacity: placement.opacity });
    if (band) rim.paint(placement.haloBand, PLASTICS.premium, { opacity: placement.opacity }); else rim?.paint(colors.rim, PLASTICS.premium, { opacity: split.rimOpacity });
    const rig = clearRig(mesh, { plate, band: band ? rim : null, overmold, rim: overmold ? rim : null }); rig.page(pageColor(container));
    return rig;
  };
  // A Halo v2 band material: its own uniforms, so each copy draws its own wash and dye front.
  const paintHalo = (material, model) => { const uniforms = haloUniforms(); setHalo(uniforms, model); return patchHalo(material, uniforms); };
  const setDetailRatio = () => {
    const on = [...records.values()].some(record => record.detail);
    if (on === detailRatio) return;
    detailRatio = on;
    const width = Math.max(container.clientWidth, 1), height = Math.max(container.clientHeight, 1);
    fullRatio = ratioFor(width, height); motionRatio = false;
    renderer.setPixelRatio(fullRatio); renderer.setSize(width, height, false);
    invalidate();
  };
  // The one photo a disc's plate shows: its detail look's ready photo, else the bag's own.
  const showPhotos = record => {
    const holding = photosMoving();
    const held = record.photoHeld?.parent === record.mesh && record.photoHeld.userData.photoReady ? record.photoHeld : null;
    const shown = holding ? held || record.mesh.children.find(child => child.userData.disposePhoto && child.userData.photoReady && !record.detail?.photos.includes(child)) : record.detail?.photos.findLast(photo => photo.userData.photoReady);
    for (const child of record.mesh.children) if (child.userData.disposePhoto) child.visible = holding || shown ? child === shown : !!child.userData.photoReady;
  };
  const finishDetailPhoto = (record, photo) => {
    const { detail, mesh } = record;
    if (photo?.userData.photoReady) for (const older of detail.photos.splice(0, detail.photos.indexOf(photo))) { mesh.remove(older); older.userData.disposePhoto(); }
    detail.photoPending = false;
    showPhotos(record); paintDisc(record); invalidate();
  };
  const dropDetail = record => {
    const { detail, mesh } = record;
    if (!detail) return;
    mesh.geometry = detail.base.geometry; mesh.material = detail.base.material;
    record.clear?.sync(); record.clear?.walls(1);
    for (const material of detail.materials) material.dispose();
    detail.like?.dispose();
    for (const photo of detail.photos) { mesh.remove(photo); photo.userData.disposePhoto(); }
    record.detail = null;
    showPhotos(record); paintDisc(record);
  };
  // The detail look needs two shader programs the bag otherwise never uses: the premium plate, and a photo
  // on it with its relief. Compiled on first use they stall the first large pull (~150 ms each, measured), so a
  // desktop page (where pulled discs grow; My Bag's breakpoint) compiles them once the bag has settled, off the main thread
  // where the browser can.
  const warmDetail = () => {
    if (low || disposed || !matchMedia('(min-width: 701px)').matches) return;
    const pixel = new THREE.DataTexture(new Uint8Array(4), 1, 1), plate = detailMaterial(new THREE.Color()), photo = plate.clone(), shape = new THREE.PlaneGeometry();
    pixel.needsUpdate = true; Object.assign(photo, { map: pixel, bumpMap: pixel, transparent: true, depthWrite: false });
    const group = new THREE.Group().add(new THREE.Mesh(shape, plate), new THREE.Mesh(shape, photo));
    renderer.compileAsync(group, camera, scene).catch(() => {}).finally(() => { plate.dispose(); photo.dispose(); pixel.dispose(); shape.dispose(); });
  };
  const syncLook = (record, now = performance.now()) => {
    // Only a pulled stock disc (or a photo disc in its game-asset look) asks for stamp art. Pocketed discs and user
    // photos cost no stamp request.
    const look=record.placement.photoStamp,asset=look?look.asset:record.placement.photoURL?null:catalogStampAsset(record.placement.mold);
    if(asset&&record.parts&&record.slideTo===1&&!record.ink){
      // The bag's room is dimmer than the viewer's (.55 against DETAIL.environment); a foil keeps the viewer's look.
      // A colour photo stamp keeps its own colours: its finish is a sheen (stamp.mjs colorStyle).
      const own=record.placement.stamp&&stampStyleFor?stampStyleFor(record.placement.stamp):currentStampStyle;
      const style=look?.color?colorStyle(own):own;
      const parts=record.parts,m=stampMaterial(style,{envMap:environment.texture}),placement=look?look.placement:catalogStampPlacement(record.placement.mold);
      const geometry=stock=>{
        const g=stampGeometry(parts.shape,{placement:stock});
        g.rotateY(Math.PI/2);g.translate(0,-parts.center,0);
        g.scale(DISC.radius*2/parts.shape.diameter,DISC.thickness/parts.thickness,DISC.radius*2/parts.shape.diameter);g.rotateZ(-Math.PI/2);return g;
      };
      const ink=new THREE.Mesh(geometry(null),m);record.ink=ink;record.mesh.add(ink);if(record.clear)ink.renderOrder=CLEAR_ORDER.printAbove;
      m.map=stampTexture(record.placement.mold.name,record.placement.color,{asset,style,size:look?1024:512,onChange:texture=>{
        if(texture?.userData.stampAsset&&placement){ink.geometry.dispose();ink.geometry=geometry(placement);}invalidate();
      }});
      ink.userData.disposeStamp=()=>{ink.geometry.dispose();m.map.dispose();m.dispose();};
    }
    if(record.ink)record.ink.visible=record.slideTo===1;
    if (low || !record.parts) return;
    const holding = photosMoving(now);
    if (record.detail?.photoPending && !holding) finishDetailPhoto(record, record.detail.photos.findLast(photo => photo.userData.photoReady));
    const large = record.slideTo === 1 && record.shown > DETAIL_FROM;
    if (!large) {
      // Shrinking: once the size glide ends. Going home: once it is back in its pocket.
      if (record.detail && (record.slideTo === 1 ? !record.spot?.from || now - record.spot.start >= record.spot.duration : record.slide === 0)) { dropDetail(record); setDetailRatio(); }
      return;
    }
    // A large disc (over twice that old size) takes the viewer's own photo whatever the display's density;
    // a middling one the smallest tier that still covers its device pixels.
    const { placement, mesh } = record, tier = record.shown > 2 * DETAIL_FROM ? null : photoTier(record.shown * devicePixelRatio);
    if (!record.detail) {
      const band = !!placement.haloBand, halo = band && !!parseHalo(placement.haloModel), fuzed = !band && !!parseFuzed(placement.fuzed), key = JSON.stringify(placement.mold) + (band ? '|band' : '') + (halo ? '|halo' : '') + (fuzed ? '|fuzed' : '');
      if (!detailGeometries.has(key)) detailGeometries.set(key, bagDiscGeometry(placement.mold, false, { segments: detailSegments(), detail: DETAIL.detail }, { band, halo, fuzed }));
      const base = { geometry: mesh.geometry, material: mesh.material }, materials = [base.material].flat().map(material => detailMaterial(material.color));
      if (halo && detailGeometries.get(key).halo && materials[1]) paintHalo(materials[1], placement.haloModel);
      // A FuZed plate wears the saw; its photo is lit like the plain plate (photo.mjs copies the shader hook it is given).
      const like = detailGeometries.get(key).fuzed ? detailMaterial(materials[0].color) : null;
      if (like) paintFuzed(materials[0], placement.fuzed);
      record.detail = { base, materials, like, parts: detailGeometries.get(key), photos: [], tier: undefined };
      mesh.geometry = record.detail.parts.geometry; mesh.material = Array.isArray(base.material) ? materials : materials[0];
      // A clear disc out large shows both walls, like the viewer.
      record.clear?.sync(); record.clear?.walls(2);
      paintDisc(record);
    }
    // A photo only ever trades up while the disc is out (a smaller tier would decode the photo again for no gain).
    // Until it is ready the plate keeps the photo it has.
    const { detail } = record, rank = size => size ?? Infinity;
    if (!holding && placement.photoURL && (detail.tier === undefined || rank(tier) > rank(detail.tier))) {
      detail.tier = tier;
      const photo = platePhoto(detail.parts, placement.photoURL, { overmold: detail.parts.overmold, like: detail.like ?? detail.materials[0], radius: fuzedRadius(detail.parts), relief: true, ...clearPhotoOptions(placement, detail.parts.overmold, detail.parts.fuzed), ...(tier ? { size: tier } : {}), onChange: () => {
        if (record.detail !== detail) return;
        // A decode started before a new click may finish during its glide. Keep
        // the current tier visible, and retain both handles until motion settles.
        if (photosMoving()) { detail.photoPending = true; showPhotos(record); invalidate(); return; }
        finishDetailPhoto(record, photo);
      } });
      if (record.clear) photo.renderOrder = CLEAR_ORDER.printAbove;
      detail.photos.push(photo); mesh.add(photo);
    }
    setDetailRatio();
  };

  // Layout mode replaces the GLB's twelve fixed discs with slots built from the same disc mesh.
  const restPose = placement => ({
    position: new THREE.Vector3(...placement.position),
    quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(...placement.rotation)),
    scale: new THREE.Vector3(...placement.scale),
  });
  // The bag shows a disc's plate by turning its +X toward the viewer about the vertical axis, which
  // leaves the photo's top pointing sideways. A quarter turn about the disc's own axis first (as the
  // storage rack's pulled disc does for its stamp) makes the design read upright out of the pocket.
  // `parts` is the disc's bagDiscGeometry; `options` go to photoSurface.
  const platePhoto = (parts, url, options) => {
    const photo = photoSurface(parts.shape, url, options);
    photo.geometry.rotateY(Math.PI / 2); photo.geometry.translate(0, -parts.center, 0);
    photo.geometry.scale(DISC.radius * 2 / parts.shape.diameter, DISC.thickness / parts.thickness, DISC.radius * 2 / parts.shape.diameter); photo.geometry.rotateZ(-Math.PI / 2);
    return photo;
  };
  const setBagLayout = slots => {
    const previous = new Map([...records.values()].filter(record => !record.placement.empty).map(record => [record.key, record]));
    // A pulled disc's detail photo is released only after the redrawn disc has taken it up again, so it is not decoded twice.
    const held = [];
    for (const record of records.values()) {
      const kept = record.detail?.photos ?? [];
      held.push(...kept);
      record.clear?.dispose();
      record.mesh.traverse(o => {o.userData.disposeStamp?.(); if (!kept.includes(o)) o.userData.disposePhoto?.(); }); discGroup.remove(record.mesh);
      for (const material of [record.mesh.material, record.detail?.base.material ?? []].flat()) if (material !== ghostMaterial) material.dispose();
    }
    records.clear();
    const result = bagLayout(slots);
    clipped = result.clipped;
    if (!layoutMode) { layoutMode = true; for (const disc of glbDiscs) disc.visible = false; }
    const now = performance.now();
    for (const laid of result.placements) {
      // The game-asset look (photo-stamps.mjs): the disc drops its photo and wears its extracted stamp, drawn like a
      // pulled stock disc's (bare in its pocket, stamped when out).
      const look = photoStampFor(laid.photoURL), placement = look ? { ...laid, photoURL: null, photoStamp: look } : laid;
      // An empty go-to pocket shows the GLB's dashed outline instead of a ghost disc.
      if (placement.empty && placement.pocket === 'goTo') continue;
      let geometry=discGeometry,overmold=false,band=false,halo=false,fuzed=false,parts=null;
      if(!placement.empty&&placement.mold){
        // A Halo copy (disc3d/halo.mjs) splits at the rim seam for its band; overmold molds ignore it. Halo v2
        // (a stored wash and dye front) also carries the band coordinate its shader reads.
        // A FuZed copy (disc3d/fuzed.mjs) keeps the unsplit lathe, with the saw's coordinate.
        const banded=!!placement.haloBand,twoTone=banded&&!!parseHalo(placement.haloModel),fuzedCopy=!banded&&!!parseFuzed(placement.fuzed),key=JSON.stringify(placement.mold)+(banded?'|band':'')+(twoTone?'|halo':'')+(fuzedCopy?'|fuzed':'');
        if(!moldGeometries.has(key))moldGeometries.set(key,bagDiscGeometry(placement.mold,low,null,{band:banded,halo:twoTone,fuzed:fuzedCopy}));
        parts=moldGeometries.get(key);({geometry,overmold,band,halo,fuzed}=parts);
      }
      let material = placement.empty ? ghostMaterial : discTemplate.clone();
      if (!placement.empty && placement.color) material.color.set(placement.color);
      if(overmold){const colors=overmoldColors(placement.color,{rim:placement.rimColor});material.color.set(colors.plate);const rim=discTemplate.clone();rim.color.set(colors.rim);material=[material,rim];}
      else if(band){const rim=discTemplate.clone();rim.color.set(placement.haloBand);if(halo)paintHalo(rim,placement.haloModel);material=[material,rim];}
      // A FuZed copy's plate wears the saw (its photo is lit like the plain plate, which it copies at once).
      const plain=fuzed?material:null;if(fuzed)material=paintFuzed(material.clone(),placement.fuzed);
      const mesh = new THREE.Mesh(geometry, material);
      // The bag's own photo. If it arrives after a pulled disc's detail photo, it stays hidden behind it.
      if(parts&&placement.photoURL)mesh.add(platePhoto(parts,placement.photoURL,{overmold,size:256,like:plain??[material].flat()[0],radius:fuzedRadius(parts),...clearPhotoOptions(placement,overmold,fuzed),onChange:()=>{const record=records.get(placement.key);if(record?.mesh===mesh)showPhotos(record);invalidate();}}));
      // A clear copy (disc3d/clear.mjs): the front wall in its pocket, both walls once out large; its print on top.
      plain?.dispose();
      const clear=parts&&!placement.empty&&isClear(placement.finish)?clearDisc(mesh,placement,{overmold,band,halo,fuzed}):null;
      if(clear)for(const child of mesh.children)if(child.userData.disposePhoto)child.renderOrder=CLEAR_ORDER.printAbove;
      mesh.name = placement.empty ? `EmptySlot-${placement.key}` : `Disc-${placement.key}`;
      mesh.userData.discKey = placement.key;
      const rest = restPose(placement);
      mesh.position.copy(rest.position); mesh.quaternion.copy(rest.quaternion); mesh.scale.copy(rest.scale);
      if (placement.empty) mesh.renderOrder = 1;
      discGroup.add(mesh);
      // Putters have a stowed seat; `out` runs from 0 (stowed) to 1 (standing in their row).
      const out = placement.stow && !puttersOutState ? 0 : 1;
      const record = { key: placement.key, placement, parts, mesh, rest, clear, detail: null, shown: 0, lift: 0, liftFrom: 0, liftTo: 0, liftStart: 0, slide: 0, slideFrom: 0, slideTo: 0, slideStart: 0, move: null,
        stow: placement.stow ? restPose(placement.stow) : null, out, outFrom: out, outTo: out, outStart: 0, outDuration: 0, glow: 0, glowFrom: 0, glowTo: 0, glowStart: 0 };
      // A disc that changed pockets glides from where it was.
      const before = previous.get(placement.key);
      // An out disc stays out (or keeps sliding) through a redraw.
      if (before) for (const field of ['slide', 'slideFrom', 'slideTo', 'slideStart', 'slideDuration', 'spot', 'shown']) record[field] = before[field];
      if (before && active && !before.slideTo && !before.mesh.position.equals(rest.position)) {
        record.move = { position: before.mesh.position.clone(), quaternion: before.mesh.quaternion.clone(), scale: before.mesh.scale.clone(), start: now };
      }
      records.set(placement.key, record);
      paintDisc(record);
      syncLook(record, now);
    }
    for (const photo of held) photo.userData.disposePhoto();
    setDetailRatio();
    if (!records.has(liftedKey)) liftedKey = null;
    outKeys = outKeys.filter(key => records.has(key));
    if (glowKey !== null && records.has(glowKey)) { const record = records.get(glowKey); record.glow = record.glowFrom = record.glowTo = 1; paintDisc(record); } else glowKey = null;
    const assigned = result.placements.some(p => p.pocket === 'goTo' && !p.empty);
    // The GLB draws the accent rim and dashed outline around a top-pocket disc; carry them
    // to the go-to's front-pocket seat (the front-most go-to, or the empty slot).
    const seat = result.placements.find(p => p.pocket === 'goTo' && p.order === 0) ?? bagLayout({ goTo: [null] }).placements[0];
    const pose = p => new THREE.Matrix4().compose(new THREE.Vector3(...p.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rotation)), new THREE.Vector3(...p.scale));
    const toSeat = pose(seat).multiply(pose(GLB_ACCENT_POSE).invert());
    for (const object of [...placeholders, ...accents]) { object.matrixAutoUpdate = false; object.matrix.copy(toSeat); }
    goToAssigned = assigned;
    showFrontPocket();
    // The GLB's go-to accent rim stays hidden: a go-to disc renders clean, without an outline.
    for (const object of accents) object.visible = false;
    invalidate();
    container.dispatchEvent(new CustomEvent('bagviewlayout'));
  };

  // A lifted disc comes out toward the viewer and turns its face to the camera.
  const faceCamera = (position, out) => {
    const toCamera = camera.position.clone().sub(position).normalize();
    return out.setFromUnitVectors(new THREE.Vector3(1, 0, 0), toCamera);
  };
  const liftDisc = (key = null, { instant = !active } = {}) => {
    if (key !== null && !records.has(key)) throw new RangeError(`Unknown disc ${key}`);
    liftedKey = key;
    const now = performance.now();
    for (const record of records.values()) {
      const to = record.key === key ? 1 : 0;
      if (record.liftTo === to && !instant) continue;
      record.liftFrom = record.lift; record.liftTo = to; record.liftStart = instant ? now - LIFT_MS : now;
      paintDisc(record);
    }
    invalidate();
  };
  // Putters stow in the top pocket while the bag is closed and come back out into their row,
  // one after another from the front, when it opens.
  const setPuttersOut = (value, { instant = !active } = {}) => {
    puttersOutState = Boolean(value);
    const now = performance.now(), to = puttersOutState ? 1 : 0;
    const putters = [...records.values()].filter(record => record.stow).sort((a, b) => a.placement.order - b.placement.order);
    let longest = 0;
    putters.forEach((record, index) => {
      if (record.outTo === to && !instant) return;
      // A full pocket keeps the whole wave inside STOW_WAVE, so opening stays under a second.
      const step = Math.min(STOW_STAGGER, STOW_WAVE / Math.max(1, putters.length - 1));
      const delay = instant ? 0 : (puttersOutState ? index : putters.length - 1 - index) * step;
      record.outFrom = record.out; record.outTo = to; record.outStart = now + delay;
      record.outDuration = instant ? 0 : Math.abs(to - record.out) * STOW_MS;
      if (instant) record.out = to;
      longest = Math.max(longest, delay + record.outDuration);
    });
    invalidate();
    // Hit targets move to the new seats right away.
    container.dispatchEvent(new CustomEvent('bagviewlayout'));
    return new Promise(resolve => setTimeout(() => resolve(puttersOutState), longest));
  };
  // Hover: one disc at a time lights up.
  const glowDisc = (key = null, { instant = !active } = {}) => {
    if (key !== null && !records.has(key)) throw new RangeError(`Unknown disc ${key}`);
    glowKey = key;
    const now = performance.now();
    for (const record of records.values()) {
      const to = record.key === key && !record.placement.empty ? 1 : 0;
      if (record.glowTo === to && !instant) continue;
      record.glowFrom = record.glow; record.glowTo = to; record.glowStart = now;
      if (instant) { record.glow = to; paintDisc(record); }
    }
    invalidate();
  };
  // A slid-out disc leaves its pocket along the pocket's own axis (see bag-layout's `slide`
  // poses): putters and the go-to straight up and a step forward, main discs forward out of
  // the compartment, then up and turned face-on. It then travels to its staged spot and stays
  // there until it is staged back in. Every disc is independent: `keys` lists all out discs, in
  // the order they came out. However many there are, they rest scattered beside the bag, each
  // facing the camera round (restingPose), laid out by bag-layout's scatterFrame: split relative to each other (the less overstable half left, the
  // more overstable half right), faster discs higher (`atlas`: key → {x, y}, AtlasLayout's 0–1
  // stability and speed). The bag keeps its page-view size unless the scatter cannot fit beside it.
  // `labels` (key → {width, height}, px, the room around it included) is the name of each disc:
  // the layout keeps room for every name, under its disc or beside it (`stage.labels`), clear of
  // the bag, the other discs and the other names.
  // `reserve` keeps a top-right corner of the canvas clear, `clear` more boxes ({left, top, right,
  // bottom}, canvas fractions). Resolves when every disc and the camera settle.
  const stageDiscs = (keys = [], { atlas = new Map(), labels = new Map(), reserve, clear = [], instant = !active, desktopSizing = null, phoneSizing = false } = {}) => {
    for (const record of records.values()) record.photoHeld = record.mesh.children.find(child => child.userData.disposePhoto && child.visible && child.userData.photoReady);
    keys = [...new Set(keys)].filter(key => records.get(key)?.placement.slide && !records.get(key).placement.empty);
    outKeys = keys;
    // The page may have just resized the canvas (out discs widen it): catch up now rather than on
    // the next resize observation, so the scatter is laid out for the canvas they get.
    if (container.clientWidth !== sized.width || container.clientHeight !== sized.height) resize();
    const mode = stageMode(keys.length);
    const home = homeCamera(), halfHeight = home.position.distanceTo(home.target) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Names in the bag's meters at the page view, measured at the target's depth: the camera looks
    // on from one side and above, so the canvas's near and far parts hold fewer or more meters per
    // pixel. Every layout the planner would take is projected for real before it is taken.
    const unit = 2 * halfHeight / Math.max(container.clientHeight, 1);
    const entries = keys.map(key => { const label = labels.get(key); return { key, atlas: atlas.get(key) ?? null, label: label && { width: label.width * unit, height: label.height * unit } }; });
    let spots = new Map(), goal = 1;
    sides = new Map(); stageAround = false; stageBrick = false; stageScale = null; nameSpot = 'below'; stageFits = true;
    desktopSizeState=null;phoneSizeState=null;
    if (mode === 'scatter') {
      // The canvas at the page view, laid on the discs' plane: the camera looks on from one side and
      // above, so the canvas covers a skewed patch of it. The planner gets the rectangle inside that
      // patch (a scatter reaches the canvas's corners, where the patch is narrowest), where the camera aims, and the kept-clear boxes (STAGE_EDGE larger, as
      // the canvas's edges are planned) as they land on the plane. A box spanning the canvas's full
      // height at one side (a details panel over it) takes that strip out of the view instead.
      const width = Math.max(container.clientWidth, 1), height = Math.max(container.clientHeight, 1);
      const page = pulledHome(1), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -STAGE.scatter.z), ray = new THREE.Raycaster(), hit = new THREE.Vector3();
      fitCamera.copy(camera); fitCamera.clearViewOffset(); fitCamera.aspect = width / height; fitCamera.updateProjectionMatrix();
      fitCamera.position.copy(page.position); fitCamera.lookAt(page.target); fitCamera.updateMatrixWorld();
      const onPlane = (px, py) => { ray.setFromCamera(new THREE.Vector2(px / width * 2 - 1, 1 - py / height * 2), fitCamera); return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, y: hit.y } : { x: 0, y: home.target.y }; };
      const spanOf = (left, top, right, bottom) => { const c = [onPlane(left, top), onPlane(right, top), onPlane(left, bottom), onPlane(right, bottom)]; return { tl: c[0], tr: c[1], bl: c[2], br: c[3] }; };
      const strip = box => box.top <= .02 && box.bottom >= .98;
      let left = 0, right = width;
      for (const box of clear) if (strip(box)) { if (box.right >= .98) right = Math.min(right, box.left * width); if (box.left <= .02) left = Math.max(left, box.right * width); }
      const corners = spanOf(left, 0, right, height);
      const view = { xMin: Math.max(corners.tl.x, corners.bl.x), xMax: Math.min(corners.tr.x, corners.br.x), yMin: Math.max(corners.bl.y, corners.br.y), yMax: Math.min(corners.tl.y, corners.tr.y) };
      const keep = [...(reserve && reserve.width && reserve.height ? [{ left: 1 - reserve.width, top: 0, right: 1, bottom: reserve.height }] : []), ...clear.filter(box => !strip(box))].map(box => {
        const c = spanOf(box.left * width - STAGE_EDGE, box.top * height - STAGE_EDGE, box.right * width + STAGE_EDGE, box.bottom * height + STAGE_EDGE);
        return { xMin: Math.min(c.tl.x, c.bl.x), xMax: Math.max(c.tr.x, c.br.x), yMin: Math.min(c.bl.y, c.br.y), yMax: Math.max(c.tl.y, c.tr.y) };
      });
      // Each layout the planner would take is also projected for real at its pull-back; one that would
      // touch the canvas's edge or a kept-clear box takes the next preference. pullToFit then settles
      // the least pull-back the chosen layout needs.
      const verify = frame => pullToFit(frame.spots, labels, reserve, clear, frame.labels, { at: frame.pull, bag: true });
      // The bag as drawn (its silhouette's box with the discs that stay in its pockets, laid on the
      // plane), so the plan keeps off it as the check does.
      const drawnBag = standingRect(1, keys), bagCorners = drawnBag && spanOf(drawnBag.left, drawnBag.top, drawnBag.left + drawnBag.width, drawnBag.top + drawnBag.height);
      const bag = bagCorners ? { xMin: Math.min(bagCorners.tl.x, bagCorners.bl.x), xMax: Math.max(bagCorners.tr.x, bagCorners.br.x), yMin: Math.min(bagCorners.bl.y, bagCorners.br.y), yMax: Math.max(bagCorners.tl.y, bagCorners.tr.y) } : undefined;
      const frame = scatterFrame({ bag, view, center: onPlane(width / 2, height / 2), centerY: home.target.y, keep, edge: STAGE_EDGE * unit, entries, verify });
      ({ spots, scale: stageScale, labels: nameSpot, fits: stageFits } = frame);
      stageAround = !!frame.around; stageBrick = !!frame.brick;
      for (const [key, spot] of spots) sides.set(key, spot.side);
      goal = pullToFit(spots, labels, reserve, clear, nameSpot);
      // A canvas with no size (the bag hidden) has no bag to measure: the original scatter stands.
      const fullBag=desktopSizing && !keep.length ? standingRect(1,[]) : null;
      if(fullBag){
        const desktopBag=factor=>{
          const body=bagRect(factor);
          return {bag:standingRect(factor,[],body),bagWidth:body.width};
        };
        const allLabels=new Map(desktopSizing.entries.map(entry=>[entry.key,entry.label]));
        const allEntries=desktopSizing.entries.map(entry=>({...entry,label:{width:entry.label.width*unit,height:entry.label.height*unit}}));
        const cacheKey=JSON.stringify([allEntries,view,width,height,clear,reserve,fullBag]);
        if(desktopFloorCache?.key!==cacheKey){
          // pullToFit uses fitCamera while searching. Restore the page view
          // before converting the full bag's silhouette into the home plane.
          fitCamera.position.copy(page.position);fitCamera.lookAt(page.target);fitCamera.updateMatrixWorld();
          const emptyBag=standingRect(1,allEntries.map(entry=>entry.key));
          const c=spanOf(emptyBag.left,emptyBag.top,emptyBag.left+emptyBag.width,emptyBag.top+emptyBag.height);
          const fullBox={xMin:Math.min(c.tl.x,c.bl.x),xMax:Math.max(c.tr.x,c.br.x),yMin:Math.min(c.bl.y,c.br.y),yMax:Math.max(c.tl.y,c.tr.y)};
          const full=scatterFrame({bag:fullBox,view,center:onPlane(width/2,height/2),centerY:home.target.y,keep,edge:STAGE_EDGE*unit,entries:allEntries,
            verify:f=>pullToFit(f.spots,allLabels,reserve,clear,f.labels,{at:f.pull,bag:true})});
          const fullPull=pullToFit(full.spots,allLabels,reserve,clear,full.labels);
          // The floor is the size a pulled disc had before pulled discs grew: the original planner's
          // uncrowded size (its largest scale at the page camera). That planner shrank a crowded bag further,
          // down to its all-out size (`crowded`); the side zones here usually hold the uncrowded size at every
          // count, so no count draws its discs smaller than before. Where the page camera cannot hold it, the
          // floor is the largest size that fits there, never below the original all-out size.
          const crowded=2*DISC.radius*full.scale/(unit*fullPull),uncrowded=2*DISC.radius*STAGE.scatter.scales[0]/unit;
          const fitsAt=size=>!!desktopPulledLayout({entries:desktopSizing.entries,allEntries:desktopSizing.entries,viewport:{width,height},...desktopBag(1),floor:size});
          let floor=Math.max(crowded,uncrowded);
          if(floor>crowded&&!fitsAt(floor)){let low=crowded,high=floor;for(let i=0;i<18;i++){const mid=(low+high)/2;if(fitsAt(mid))low=mid;else high=mid;}floor=low;}
          const calibrate=factor=>desktopPulledLayout({entries:desktopSizing.entries,allEntries:desktopSizing.entries,viewport:{width,height},...desktopBag(factor),floor});
          let minPull=1,calibration=calibrate(1);
          if(!calibration){
            let low=1,high=STAGE.scatter.maxPull;
            calibration=calibrate(high);
            if(calibration){
              for(let i=0;i<18;i++){const mid=(low+high)/2;if(calibrate(mid))high=mid;else low=mid;}
              minPull=high;calibration=calibrate(high);
            }
          }
          const homeMaximum=Math.max(floor,Math.min(fullBag.left-PULLED_SPACE.edge-PULLED_SPACE.inner,width-PULLED_SPACE.edge-fullBag.left-fullBag.width-PULLED_SPACE.inner));
          desktopFloorCache={key:cacheKey,floor,minPull,curve:calibration&&{max:Math.min(calibration.max,homeMaximum),decay:calibration.decay}};
        }
        // Freeze the curve against the complete bag, so camera pullback cannot
        // make more discs grow. Full count lands on the floor (the pre-change size),
        // with side-zone centers rather than the original scatter.
        if(desktopFloorCache.curve){
          const plan=factor=>desktopPulledLayout({entries:desktopSizing.entries.filter(entry=>keys.includes(entry.key)),allEntries:desktopSizing.entries,
            viewport:{width,height},...desktopBag(factor),floor:desktopFloorCache.floor,curve:desktopFloorCache.curve});
          let sizingGoal=goal,sized=plan(goal);
          // A narrow details-panel canvas can fit a few discs at the original
          // camera even when its future full bag needs more room. Pull back only
          // when the current count requires it, while keeping the curve fixed.
          if(!sized&&goal<desktopFloorCache.minPull){
            let low=goal,high=desktopFloorCache.minPull;
            for(let i=0;i<18;i++){const mid=(low+high)/2;if(plan(mid))high=mid;else low=mid;}
            sizingGoal=high;sized=plan(high);
          }
          if(sized){
            goal=sizingGoal;
            const settled=pulledHome(goal);
            fitCamera.position.copy(settled.position);fitCamera.lookAt(settled.target);fitCamera.updateMatrixWorld();
            spots=new Map([...sized.spots].map(([key,spot])=>{
              const p=onPlane(spot.x,spot.y);
              return [key,{position:[p.x,p.y,STAGE.scatter.z],scale:spot.diameter*unit*goal/(2*DISC.radius),side:spot.side}];
            }));
            stageScale=null;nameSpot='below';stageAround=false;stageBrick=false;stageFits=true;
            desktopSizeState={diameters:sized.diameters,max:sized.max,floor:sized.floor,decay:sized.decay};
          }
        }
      }
      // My Bag on a phone, one or two discs out: the side zones are narrower than a pulled disc already is, so
      // they grow in the room above the bag instead (pulled-sizing's phone planner), as large as it holds up to
      // PHONE_PULLED_MAX and the bag photo's cover at this density. They keep the camera the scatter above
      // settled on, so the bag stays the size it was, and keep the scatter's own layout wherever growing would
      // not make them larger (a narrow phone). More discs out keep the scatter as it is.
      if(phoneSizing && !keep.length && keys.length && keys.length<=PHONE_PULLED_COUNT && stageScale){
        const today=2*DISC.radius*stageScale/(unit*goal),cap=Math.min(PHONE_PULLED_MAX,PHOTO_TIERS[0]/Math.max(devicePixelRatio,1));
        const current=keys.map(key=>({key,atlas:atlas.get(key)??null,label:labels.get(key)})),viewport={width,height},around=standingParts(goal,keys);
        const fit=cap>today+.5?phonePulledFit({entries:current,viewport,...around,cap,min:today}):null;
        const settled=pulledHome(goal);
        const project=layout=>{
          fitCamera.position.copy(settled.position);fitCamera.lookAt(settled.target);fitCamera.updateMatrixWorld();
          return new Map([...layout.spots].map(([key,spot])=>{const p=onPlane(spot.x,spot.y);return [key,{position:[p.x,p.y,STAGE.scatter.z],scale:spot.diameter*unit*goal/(2*DISC.radius),side:spot.side}];}));
        };
        // Each plan is also projected for real at the settled camera; one that would touch draws a little smaller.
        for(let step=0;fit&&step<8;step++){
          const diameter=fit.diameter*(1-.03*step);
          if(diameter<=today+.5)break;
          const layout=phonePulledLayout({entries:current,viewport,...around,diameter,labels:fit.labels});
          if(!layout)continue;
          const grown=project(layout);
          if(!pullToFit(grown,labels,reserve,clear,layout.labels,{at:goal,bag:'parts'}))continue;
          spots=grown;sides=new Map([...grown].map(([key,spot])=>[key,spot.side]));
          stageScale=null;nameSpot=layout.labels;stageAround=false;stageBrick=false;stageFits=true;
          phoneSizeState={diameter,today,cap,labels:layout.labels};
          break;
        }
        if(!phoneSizeState)phoneSizeState={diameter:today,today,cap,labels:nameSpot,original:true};
      }
    }
    stagedMode = mode;
    const settledView = pulledHome(goal);
    const now = performance.now();
    let longest = 0;
    for (const record of records.values()) {
      const spot = spots.get(record.key), to = spot ? 1 : 0;
      if (spot) {
        const { position, quaternion, size } = restingPose(spot, settledView);
        const pose = { position, quaternion, scale: new THREE.Vector3(size, size, size) };
        // A disc already out glides from where it is; one still on its way heads straight for the new spot.
        const moved = !record.spot || record.spot.to.position.distanceToSquared(position) > 1e-10 || Math.abs(record.spot.to.scale.x - size) > 1e-9;
        const glide = !instant && record.slideTo === 1 && record.spot && moved;
        if (moved || instant || record.slideTo !== 1) {
          const from=glide?spotAt(record,now):null;
          record.spot = { from, to: pose, scale: spot.scale, start: now, duration: glide ? RESTAGE_MS : 0,
            desktop:!!desktopSizing,
            ...(desktopSizing&&from?{sizeDuration:PULLED_SIZE_MS,fromSize:from.scale.x/depthRatio(from.position,pulledHome(pull))/pull,toSize:spot.scale/goal}:{}) };
        }
        if (glide) longest = Math.max(longest, RESTAGE_MS);
        // Its settled diameter on screen (container px): every out disc draws at its spot's scale at the target's depth.
        record.shown = 2 * DISC.radius * spot.scale / (unit * goal);
      }
      if (record.slideTo === to && !instant) continue;
      // Progress is linear in time; reversing mid-way covers only the remaining distance.
      const duration = instant ? 0 : Math.abs(to - record.slide) * SLIDE_TOTAL;
      record.slideFrom = record.slide; record.slideTo = to; record.slideStart = now; record.slideDuration = duration;
      if (instant) record.slide = to;
      longest = Math.max(longest, duration);
    }
    longest = Math.max(longest, setPull(goal, instant));
    // Tier decodes/relief preparation and uploads belong after staging, not in
    // the middle of a mass glide. At rest the exact existing quality rule runs.
    photoAfter = instant || !matchMedia('(min-width: 701px)').matches ? 0 : now + longest;
    for (const record of records.values()) syncLook(record, now);
    invalidate();
    container.dispatchEvent(new CustomEvent('bagviewlayout'));
    return new Promise(resolve => setTimeout(resolve, longest));
  };
  // A staged disc at rest, seen from `view` ({position, target}): it faces the camera square on, its
  // face parallel to the screen (along the view's axis, not toward the eye), so under the camera's
  // oblique look (from one side and above) every out disc draws as a round disc, never tipped or
  // elliptical. Every out disc draws the same size: one a little nearer the camera is made that much
  // smaller, one further away that much larger. Its own up (+Y, where a photo's top points) stays on the
  // screen's up, so a level stamp reads level: the shortest turn from +X to the face (setFromUnitVectors)
  // would also roll it, 3 to 6 degrees under the page and home cameras.
  const restingPose = (spot, view) => {
    const position = new THREE.Vector3(...spot.position), face = view.position.clone().sub(view.target).normalize();
    return { position, quaternion: uprightFacing(face), size: spot.scale * depthRatio(position, view) };
  };
  // The turn that points the disc's face (+X) along `face` with its +Y toward the world's up as seen along
  // that axis (the camera's screen up, as the cameras look at their targets with +Y up).
  const uprightFacing = face => {
    if (Math.abs(face.y) > .999) return new THREE.Quaternion().setFromUnitVectors(X_AXIS, face);
    const right = face.clone().cross(Y_AXIS).normalize(), up = right.clone().cross(face);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(face, up, right));
  };
  // How much further from the camera than its target a point lies, along the view (1: at the
  // target's depth), for `view` ({position, target}).
  const depthRatio = (point, view) => {
    const axis = view.target.clone().sub(view.position), length = axis.length();
    return point.clone().sub(view.position).dot(axis) / (length * length);
  };
  // The page camera, pulled straight back from its target by `factor`.
  const pulledHome = factor => { const home = homeCamera(); return { position: home.position.clone().sub(home.target).multiplyScalar(factor).add(home.target), target: home.target }; };
  const placePulled = () => { const home = pulledHome(pull); camera.position.copy(home.position); target.copy(home.target); camera.lookAt(target); };
  // Moves the camera's pull-back toward `goal`; returns how long that takes. In the top view the
  // camera returns to the new pull-back when it comes down, so nothing moves now.
  const setPull = (goal, instant) => {
    pullGoal = goal;
    if (controls || (Math.abs(goal - pull) < 1e-4 && !pullTween)) { pullTween = null; return 0; }
    if (instant || topView || cameraTween) { pullTween = null; pull = goal; if (!topView && !cameraTween) placePulled(); return 0; }
    const motion = pullTween = { from: pull, to: goal, start: performance.now() };
    // Settle on time even if no frame finishes it (offscreen, hidden tab).
    setTimeout(() => { if (pullTween === motion && !disposed) { pullTween = null; pull = goal; if (!topView && !cameraTween) placePulled(); invalidate(); container.dispatchEvent(new CustomEvent('bagviewlayout')); } }, PULL_MS + 250);
    return PULL_MS;
  };
  // The least pull-back (at least 1) that keeps every staged disc, and its name under or beside it
  // (`labels`, px; `labelSpot`: 'below', 'flush' or 'outer', see bag-layout), inside the canvas and out of the reserved top-right corner and the
  // `clear` boxes. The bag itself always fits the page view. With `at`, it only says whether they
  // fit at that pull-back; with `bag` too, whether they also keep off the bag's silhouette as drawn.
  const fitCamera = new THREE.PerspectiveCamera();
  const pullToFit = (spots, labels, reserve, clear = [], labelSpot = 'below', { at = null, bag = false } = {}) => {
    if (!spots.size) return at === null ? 1 : true;
    const width = Math.max(container.clientWidth, 1), height = Math.max(container.clientHeight, 1);
    fitCamera.copy(camera); fitCamera.clearViewOffset(); fitCamera.aspect = width / height; fitCamera.updateProjectionMatrix();
    const keep = [...(reserve ? [{ left: 1 - reserve.width, top: 0, right: 1, bottom: reserve.height }] : []), ...clear]
      .map(box => ({ left: box.left * width, top: box.top * height, right: box.right * width, bottom: box.bottom * height }));
    // Each disc as drawn at a pull-back: its rim at rest, as stageDiscs poses it.
    const discs = [...spots].map(([key, spot]) => ({ label: labels.get(key), side: spot.side, spot }));
    const rim = Array.from({ length: 16 }, (_, i) => new THREE.Vector3(0, Math.cos(i / 16 * Math.PI * 2) * DISC.radius, Math.sin(i / 16 * Math.PI * 2) * DISC.radius));
    const fits = factor => {
      // `bag: 'parts'` (the phone planner) keeps off the body and each standing disc apart, not their joint box.
      const edgesOf = r => ({ left: r.left, right: r.left + r.width, top: r.top, bottom: r.top + r.height });
      const parts = bag === 'parts' && standingParts(factor, [...spots.keys()]), silhouette = bag && !parts && standingRect(factor, [...spots.keys()]);
      const blocks = parts ? [parts.bag, ...parts.standing].map(edgesOf) : silhouette ? [edgesOf(silhouette)] : [];
      const home = pulledHome(factor);
      fitCamera.position.copy(home.position); fitCamera.lookAt(home.target); fitCamera.updateMatrixWorld();
      const drawn = [];
      const clear = discs.every(disc => {
        const { label, side } = disc, { position, quaternion, size } = restingPose(disc.spot, home);
        let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
        for (const point of rim) {
          const ndc = point.clone().multiplyScalar(size).applyQuaternion(quaternion).add(position).project(fitCamera), x = (ndc.x + 1) / 2 * width, y = (1 - ndc.y) / 2 * height;
          l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
        }
        const left = [l, (t + b) / 2], right = [r, (t + b) / 2], top = [(l + r) / 2, t], bottom = [(l + r) / 2, b];
        const boxes = [{ left: l, right: r, top: t, bottom: b }];
        if (label && labelSpot === 'outer') {
          // Beside the disc, away from the bag, centered on its middle.
          const middle = (top[1] + bottom[1]) / 2, from = side === 'left' ? left[0] - label.width : right[0];
          boxes.push({ left: from, right: from + label.width, top: middle - label.height / 2, bottom: middle + label.height / 2 });
        } else if (label) {
          // Under the disc: centered, or ('flush') its inner edge, toward the bag, flush with the disc's.
          const from = labelSpot === 'flush' ? (side === 'left' ? right[0] - label.width : left[0]) : (left[0] + right[0] - label.width) / 2;
          boxes.push({ left: from, right: from + label.width, top: bottom[1], bottom: bottom[1] + label.height });
        }
        drawn.push(boxes);
        return boxes.every(box => box.left >= FRAME_MARGIN && box.right <= width - FRAME_MARGIN && box.top >= FRAME_MARGIN && box.bottom <= height - FRAME_MARGIN
          && !blocks.some(body => box.left < body.right && body.left < box.right && box.top < body.bottom && body.top < box.bottom)
          && !keep.some(k => box.left < k.right && k.left < box.right && box.top < k.bottom && k.top < box.bottom));
      });
      // Planning, every disc and name also keeps clear of every other disc and name as drawn.
      return clear && (!bag || drawn.every((boxes, i) => drawn.every((others, j) => j <= i
        || boxes.every(a => others.every(b => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)))));
    };
    if (at !== null) return fits(at);
    if (fits(1)) return 1;
    let low = 1, high = STAGE.scatter.maxPull;
    for (let i = 0; i < 24; i++) { const mid = (low + high) / 2; if (fits(mid)) high = mid; else low = mid; }
    return high;
  };
  // Where a staged disc rests now (gliding between spots after a restage), in the room's frame.
  const spotAt = (record, now) => {
    const { from, to, start, duration } = record.spot;
    if (!from || now - start >= duration) return to;
    const e = easeInOut(clamp01((now - start) / duration)), a = toBagFrame(from), b = toBagFrame(to);
    const position=arc(from.position,to.position,e,bulge(a.position,b.position,DISC.radius*to.scale.y),new THREE.Vector3());
    let scale=from.scale.clone().lerp(to.scale,e);
    if(record.spot.sizeDuration){
      const {sizeDuration,fromSize,toSize}=record.spot,progress=easeInOut(clamp01((now-start)/sizeDuration));
      // Compensate the moving disc's depth as well as the resting depth, so its
      // screen diameter finishes its 300 ms glide while its center keeps moving.
      scale.setScalar((fromSize+(toSize-fromSize)*progress)*pull*depthRatio(position,pulledHome(pull)));
    }
    return {position,quaternion:from.quaternion.clone().slerp(to.quaternion,e),scale};
  };
  // Staged spots hold still in the room while the bag's frame turns with the user's drag: undo the turn.
  const toBagFrame = pose => {
    const turnBack = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, -yaw);
    return { position: pose.position.clone().applyAxisAngle(Y_AXIS, -yaw), quaternion: turnBack.multiply(pose.quaternion), scale: pose.scale };
  };
  // A straight path that would pass through the bag bows forward in front of it instead.
  const bulge = (a, b, radius) => {
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      if (x > BAG_BOX.xMin - radius && x < BAG_BOX.xMax + radius && y > BAG_BOX.yMin && y < BAG_BOX.yMax + radius) return Math.max(0, ARC_Z - (a.z + b.z) / 2);
    }
    return 0;
  };
  const arc = (a, b, e, depth, out) => { out.copy(a).lerp(b, e); out.z += depth * Math.sin(Math.PI * e); return out; };
  const isOut = key => records.get(key)?.slideTo === 1;
  // The slid-out pose; from above, the disc also turns its face up to the camera.
  const slidePose = (record, progress, base) => {
    const { placement } = record, out = placement.slide, main = placement.pocket === 'main';
    const along = main ? stage(progress, 0, .6) : stage(progress, 0, .7), after = main ? stage(progress, .35, 1) : stage(progress, .55, 1), turn = main ? stage(progress, .3, 1) : 0;
    const position = base.position.clone();
    if (main) {
      position.z += (out.position[2] - position.z) * along;
      position.x += (out.position[0] - position.x) * after;
      position.y += (out.position[1] - position.y) * after;
    } else {
      position.y += (out.position[1] - position.y) * along;
      position.x += (out.position[0] - position.x) * after;
      position.z += (out.position[2] - position.z) * after;
    }
    const quaternion = base.quaternion.clone().slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(...out.rotation)), turn);
    if (overhead > 0) quaternion.slerp(faceCamera(position, scratch.face), overhead * Math.max(along, after));
    const scale = base.scale.clone().lerp(new THREE.Vector3(...out.scale), Math.max(along, turn));
    return { position, quaternion, scale };
  };
  const scratch = { position: new THREE.Vector3(), seat: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3(), face: new THREE.Quaternion(), one: new THREE.Vector3(1, 1, 1), unroll: new THREE.Quaternion() };
  const poseRecord = (record, now) => {
    let busy = false;
    const { rest, placement, mesh } = record;
    if (record.lift !== record.liftTo || now - record.liftStart < LIFT_MS) {
      const t = Math.min(1, (now - record.liftStart) / LIFT_MS);
      record.lift = t >= 1 ? record.liftTo : record.liftFrom + (record.liftTo - record.liftFrom) * spring(t);
      busy = t < 1;
    }
    if (record.slide !== record.slideTo) {
      const t = record.slideDuration ? Math.min(1, (now - record.slideStart) / record.slideDuration) : 1;
      record.slide = t >= 1 ? record.slideTo : record.slideFrom + (record.slideTo - record.slideFrom) * t;
      busy = busy || t < 1;
    }
    if (record.spot?.from && now - record.spot.start < record.spot.duration) busy = true;
    if (record.out !== record.outTo) {
      const t = record.outDuration ? Math.min(1, Math.max(0, (now - record.outStart) / record.outDuration)) : 1;
      record.out = t >= 1 ? record.outTo : record.outFrom + (record.outTo - record.outFrom) * t;
      busy = busy || t < 1;
    }
    if (record.glow !== record.glowTo) {
      const t = Math.min(1, (now - record.glowStart) / GLOW_MS);
      record.glow = t >= 1 ? record.glowTo : record.glowFrom + (record.glowTo - record.glowFrom) * easeOut(t);
      paintDisc(record);
      busy = busy || t < 1;
    }
    let position = rest.position, quaternion = rest.quaternion, scale = rest.scale;
    if (record.move) {
      const t = Math.min(1, (now - record.move.start) / MOVE_MS), e = easeOut(t);
      position = scratch.position.copy(record.move.position).lerp(rest.position, e);
      quaternion = scratch.quaternion.copy(record.move.quaternion).slerp(rest.quaternion, e);
      scale = scratch.scale.copy(record.move.scale).lerp(rest.scale, e);
      if (t >= 1) record.move = null; else busy = true;
    }
    // Rising out of the pocket springs into the row; stowing settles down evenly.
    if (record.stow && record.out !== 1) {
      const e = record.outTo === 1 && record.outFrom === 0 ? spring(record.out) : easeInOut(record.out);
      position = scratch.seat.copy(record.stow.position).lerp(position, e);
    }
    mesh.position.copy(position); mesh.quaternion.copy(quaternion); mesh.scale.copy(scale);
    if (record.lift !== 0) {
      const lifted = new THREE.Vector3(...placement.lift);
      // From above, a lifted disc rises straight toward the viewer instead of out the front.
      if (overhead > 0) lifted.lerp(rest.position.clone().lerp(camera.position, TOP_LIFT), overhead);
      mesh.position.lerp(lifted, record.lift);
      mesh.quaternion.slerp(faceCamera(lifted, scratch.face), Math.min(1, Math.max(0, record.lift)));
      mesh.scale.lerp(scratch.one, Math.min(1, Math.max(0, record.lift)));
    }
    if (record.slide !== 0 && placement.slide) {
      // Out of the pocket first (the slide keeps its own pace), then on to the staged spot.
      const elapsed = record.slide * SLIDE_TOTAL;
      const pose = slidePose(record, Math.min(1, elapsed / SLIDE_MS), { position: mesh.position, quaternion: mesh.quaternion, scale: mesh.scale });
      const travel = record.spot ? easeInOut(clamp01((elapsed - SLIDE_MS * TRAVEL_AT) / TRAVEL_MS)) : 0;
      if (travel > 0) {
        const spot = toBagFrame(spotAt(record, now));
        arc(pose.position, spot.position, travel, bulge(scratch.seat.set(...placement.slide.position), spot.position, DISC.radius * spot.scale.y), pose.position);
        pose.quaternion.slerp(spot.quaternion, travel);
        pose.scale.lerp(spot.scale, travel);
        // The bag's gentle float bobs it and rocks it about the view axis, and the disc group with it. A disc
        // out of the bag holds still against both: its stamp stays upright on screen, and the disc stays on
        // its name, hit target and focus ring, which are placed at rest (a bob is ±8 px at the page view).
        const unroll = scratch.unroll.setFromAxisAngle(Z_AXIS, -float.rotation.z * travel);
        pose.position.y -= float.position.y * travel; pose.position.applyQuaternion(unroll); pose.quaternion.premultiply(unroll);
      }
      mesh.position.copy(pose.position); mesh.quaternion.copy(pose.quaternion); mesh.scale.copy(pose.scale);
    }
    if (record.detail) syncLook(record, now);
    return busy;
  };

  // Top view looks straight down into the putter pocket (front of the bag at the bottom). The
  // fabric stays opaque, so only the top pocket's discs show; the frame fits the pocket's width.
  gltf.scene.updateMatrixWorld(true);
  const bagBox = new THREE.Box3().setFromObject(gltf.scene);
  topPose = () => {
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), width = .27, depth = .2;
    // Framed at the height of the putters' rims, about .09 above the pocket's mouth.
    const fit = Math.max(depth / (2 * tan), width / (2 * tan * camera.aspect)) + .09;
    return { target: new THREE.Vector3(0, TOP.mouth, TOP.center + .01), spherical: new THREE.Spherical(Math.max(fit, bagBox.max.y - TOP.mouth + .1), 1e-3, 0) };
  };
  // From above, only the putter pocket shows: the go-to (or its empty outline) hides halfway up.
  let goToAssigned = false;
  function showFrontPocket() {
    const shown = overhead < .5;
    for (const record of records.values()) if (record.placement.pocket === 'goTo') record.mesh.visible = shown;
    for (const object of placeholders) object.visible = shown && !goToAssigned;
  }
  const setTopView = async (value, { instant = !active } = {}) => {
    const next = Boolean(value);
    const settle = new Promise(resolve => cameraWaiters.push(resolve));
    if (next === topView && !cameraTween) { finishCamera(); return settle; }
    // Leaving the top view returns to wherever the camera was (orbit mode keeps the user's angle).
    if (next && !beforeTop) beforeTop = { position: camera.position.clone(), target: target.clone() };
    topView = next;
    // The page camera comes back at the staged discs' pull-back.
    const back = controls ? beforeTop ?? homeCamera() : pulledHome(pullGoal);
    const goal = next ? topPose() : { target: back.target.clone(), spherical: sphericalAt(back.position, back.target) };
    const from = sphericalAt(camera.position, target);
    // Turn the short way round.
    while (goal.spherical.theta - from.theta > Math.PI) goal.spherical.theta -= Math.PI * 2;
    while (goal.spherical.theta - from.theta < -Math.PI) goal.spherical.theta += Math.PI * 2;
    if (controls) { controls.enabled = false; controls.minPolarAngle = 0; }
    const motion = cameraTween = { from, fromCenter: target.clone(), to: goal.spherical, toCenter: goal.target, overheadFrom: overhead, overheadTo: next ? 1 : 0, start: null, duration: instant ? 0 : TOP_MS };
    // Settle on time even if no frame finishes it (offscreen, hidden tab).
    setTimeout(() => { if (cameraTween === motion && !disposed) { stepCamera(motion, 1); invalidate(); } }, motion.duration + 250);
    invalidate();
    return settle;
  };
  const stepCamera = (motion, t) => {
    const e = easeInOut(t), lerp = (a, b) => a + (b - a) * e;
    const spherical = new THREE.Spherical(lerp(motion.from.radius, motion.to.radius), lerp(motion.from.phi, motion.to.phi), lerp(motion.from.theta, motion.to.theta));
    placeOnSphere(spherical, motion.fromCenter.clone().lerp(motion.toCenter, e));
    overhead = lerp(motion.overheadFrom, motion.overheadTo);
    showFrontPocket();
    if (t < 1) return true;
    cameraTween = null;
    if (!topView) { beforeTop = null; if (!controls) pull = pullGoal; }
    if (controls) { controls.minPolarAngle = topView ? 0 : .30; controls.enabled = true; controls.update(); }
    finishCamera();
    return false;
  };

  // Compartment progress follows wall-clock time, so slow frames never stretch the motion.
  const setFlap = progress => { flapAction.time = progress * flapDuration; flapAction.paused = true; mixer.update(0); };
  const setCompartmentOpen = (value, { instant = !active } = {}) => {
    if (!flapAction) throw new Error('This model has no compartment animation');
    const next = Boolean(value);
    const from = flapAction.time / flapDuration;
    compartmentOpen = next;
    const settle = new Promise(resolve => flapWaiters.push(resolve));
    if (instant || from === (next ? 1 : 0)) {
      flapMotion = null;
      setFlap(next ? 1 : 0);
      finishFlap();
    } else {
      // Reversing mid-motion keeps the current fold and only covers the remaining distance.
      const motion = flapMotion = { from, to: next ? 1 : 0, start: performance.now(), duration: Math.abs((next ? 1 : 0) - from) * compartmentDuration * 1000 };
      // If no frame finishes it on time (offscreen, hidden tab, slow software rendering), settle on time anyway.
      setTimeout(() => { if (flapMotion === motion && !disposed) { setFlap(motion.to); flapMotion = null; finishFlap(); invalidate(); } }, motion.duration + 40);
    }
    invalidate();
    return settle;
  };
  const finishFlap = () => {
    const waiters = flapWaiters;
    flapWaiters = [];
    for (const resolve of waiters) resolve(compartmentOpen);
    container.dispatchEvent(new CustomEvent('compartmentchange', { detail: { open: compartmentOpen } }));
  };

  // One time base for everything: tweens start from performance.now(), so frames read it too
  // (a rAF timestamp can differ from it, e.g. under a test's virtual clock).
  frame = () => {
    const now = performance.now();
    lastFrame = now;
    const delta = Math.min(Math.max(now - last, 0) / 1000, .1);
    last = now;
    if (document.hidden) return;
    let busy = false;
    const hadPhotoHold = photoAfter !== 0;
    if (flapMotion) {
      const t = Math.min(1, (now - flapMotion.start) / Math.max(flapMotion.duration, 1));
      setFlap(flapMotion.from + (flapMotion.to - flapMotion.from) * t);
      if (t >= 1) { flapMotion = null; finishFlap(); } else busy = true;
    }
    // The coast turns the bag first, so out discs (held still in the room) pose for this frame's turn.
    if (spin) {
      yaw += spin.velocity * delta;
      spin.velocity *= Math.exp(-SPIN_FRICTION * delta);
      if (Math.abs(spin.velocity) < SPIN_STOP) settleTurn(); else busy = true;
    }
    // The float next, so out discs (held still against it) pose for this frame's bob and rock.
    const ambient = active && !dragging && now >= resumeAt;
    time = advanceTime(time, delta, ambient);
    const pose = poseAt(time);
    float.position.y = pose.y;
    float.rotation.z = pose.tilt;
    let desktopLayoutFrame=false,layoutFrame=false;
    for (const record of records.values()) {
      if((record.spot?.sizeDuration&&record.spot.from&&now-record.spot.start<record.spot.duration+20)||(record.spot?.desktop&&record.slideTo===1&&record.slide<1))desktopLayoutFrame=true;
      if(poseRecord(record,now))busy=true;
    }
    if (yawTween) {
      const t = Math.min(1, (now - yawTween.start) / YAW_MS);
      yaw = yawTween.from * (1 - easeOut(t));
      if (t >= 1) { yawTween = null; yaw = 0; } else busy = true;
    }
    // The move's clock starts on its first drawn frame.
    if (cameraTween) cameraTween.start ??= now;
    if (cameraTween && stepCamera(cameraTween, Math.min(1, (now - cameraTween.start) / Math.max(cameraTween.duration, 1)))) busy = true;
    if (pullTween && !topView && !cameraTween) {
      const t = Math.min(1, (now - pullTween.start) / PULL_MS);
      pull = pullTween.from + (pullTween.to - pullTween.from) * easeInOut(t);
      placePulled();
      if (t >= 1) pullTween = null; else busy = true;
      layoutFrame=true;
    }
    if (zoomTween) {
      const t = Math.min(1, (now - zoomTween.start) / ZOOM_MS), e = easeOut(t), { from, to } = zoomTween;
      zoomLevel = from.level + (to.level - from.level) * e;
      zoomCenter = { x: from.center.x + (to.center.x - from.center.x) * e, y: from.center.y + (to.center.y - from.center.y) * e };
      applyZoom();
      if (t >= 1) zoomTween = null; else busy = true;
      layoutFrame=true;
    }
    // Start/reveal every deferred tier on the first fully settled frame, even
    // with ambient motion disabled and no subsequent frame to revisit a disc.
    if (hadPhotoHold && !photosMoving(now)) for (const record of records.values()) syncLook(record, now);
    if (dragging) busy = true;
    if (controls?.update()) busy = true;
    float.rotation.y = (turn ? pose.rotation + offset : 0) + yaw;
    shadow.scale.setScalar(1 + pose.y * 7);
    shadowMaterial.opacity = .85 - pose.y * 5;
    // Settling after motion at reduced resolution redraws once at full resolution.
    if (!busy && motionRatio) needsRender = true;
    const due = busy || needsRender || (ambient && now - lastRender >= (ambientFps ? 1000 / ambientFps - 2 : 0));
    if (due) {
      applyRatio(busy);
      needsRender = false;
      lastRender = now;
      renderer.render(scene, camera);
    }
    // Include the frame on which an arrival finishes, so its name can fade in.
    if(desktopLayoutFrame||layoutFrame)container.dispatchEvent(new CustomEvent('bagviewlayout'));
    if (!busy && !ambient && !needsRender) stopLoop();
  };

  if (layout) setBagLayout(layout);
  setBagColor(bagColor, bagColorway);
  setAccentColor(accentColor);
  await yieldToMain();
  // Compile every program up front, in parallel where the browser supports it, so the
  // first frame does not stall on shader compilation.
  await renderer.compileAsync(scene, camera);
  if (disposed) throw new Error('The 3D bag was disposed while loading');
  let triangles = 0, meshes = 0;
  gltf.scene.traverse(object => {
    if (object.isMesh) { meshes++; triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3; }
  });
  onReady({ triangles, meshes, discCount: discFeatures.api.discCount });
  invalidate();

  // Screen rectangles in container pixels, measured at the resting pose (no float or turn).
  // Points are in the bag's frame; turn them with the bag (the user's drag), ignoring the float.
  const project = (point, view = camera) => {
    const ndc = point.clone().applyAxisAngle(Y_AXIS, yaw).project(view);
    return { x: (ndc.x + 1) / 2 * container.clientWidth, y: (1 - ndc.y) / 2 * container.clientHeight };
  };
  // Where a disc sits now: a putter's stowed seat while they are stowed, otherwise its slot.
  const seatPose = placement => restPose(placement.stow && !puttersOutState ? placement.stow : placement);
  const boxOf = (placement, pose = seatPose(placement), clip = false, rim = false, view = camera) => {
    const matrix = new THREE.Matrix4().compose(pose.position, pose.quaternion, pose.scale);
    // A pocketed disc's lower part sits inside the pocket; clip the box at the mouth.
    const below = clip && placement.mouth !== undefined ? Math.min(.09, Math.max(-.101, (placement.mouth - pose.position.y) / pose.scale.y)) : -.101;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    const add = point => { const p = project(point.applyMatrix4(matrix), view); left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y); };
    // A whole disc (out of its pocket) is measured around its rim, so its box hugs the face
    // whatever its roll; a pocketed one by its clipped local box.
    if (rim) for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; add(new THREE.Vector3(0, Math.cos(a) * .101, Math.sin(a) * .101)); }
    else for (const x of [-.005, .005]) for (const y of [below, .101]) for (const z of [-.101, .101]) add(new THREE.Vector3(x, y, z));
    return { left, top, width: right - left, height: bottom - top };
  };
  const discRects = () => {
    camera.updateMatrixWorld();
    const all = [...records.values()].map(record => record.placement);
    // Empty go-to pockets still get a rectangle, at the GLB's dashed outline.
    const goTo = bagLayout({ goTo: [null] }).placements[0];
    if (!all.some(p => p.pocket === 'goTo')) all.push(goTo);
    // Main slots are adjacent edge-on discs; split the opening into columns at the
    // midpoints between neighbors so hit areas never overlap.
    const mains = all.filter(p => p.pocket === 'main' && !isOut(p.key));
    const centers = mains.map(p => project(new THREE.Vector3(p.position[0], p.position[1], .10)).x);
    const edge = i => (centers[i] + centers[i + 1]) / 2;
    return all.map(placement => {
      // An out disc's target is where it rests (or is heading), whole and face-on.
      const record = records.get(placement.key);
      if (isOut(placement.key) && record.spot) {
        // Existing paths use target hit boxes. Desktop count-size glides expose
        // live bounds so their hit targets and HTML names travel with the mesh.
        const pose=record.spot.sizeDuration?spotAt(record,performance.now()):record.spot.to;
        return { key: placement.key, id: placement.id, pocket: placement.pocket, order: placement.order, empty: false, shape: 'ellipse', out: true, arriving:!!record.spot.desktop && record.slide<1, position: placement.position, ...boxOf(placement, toBagFrame(pose), false, true) };
      }
      const box = boxOf(placement, undefined, true);
      const rect = { key: placement.key, id: placement.id, pocket: placement.pocket, order: placement.order, empty: placement.empty, shape: placement.mouth === undefined ? 'ellipse' : 'dome', position: placement.position, ...box };
      const i = mains.indexOf(placement), n = mains.length;
      if (i >= 0 && n > 1) {
        const left = i > 0 ? edge(i - 1) : centers[0] - (edge(0) - centers[0]);
        const right = i < n - 1 ? edge(i) : centers[n - 1] + (centers[n - 1] - edge(n - 2));
        Object.assign(rect, { shape: 'column', left, width: right - left });
      } else if (i >= 0) rect.shape = 'column';
      return rect;
    });
  };
  // The bag's silhouette on screen (container px): every bag mesh's vertices (no discs), seen
  // from where the camera settles at its pull-back, so names can keep off the bag. For planning
  // (at a pull-back `factor`), the bag is measured at rest, without its gentle float, so a disc set
  // is laid out the same whenever it is staged. The vertices' world positions are kept while the
  // bag holds still.
  const vertex = new THREE.Vector3(), silhouetteCamera = new THREE.PerspectiveCamera();
  const bagPoints = { rest: null, live: null };
  const bagRect = (factor = null) => {
    if (!gltf) return null;
    const width = container.clientWidth, height = container.clientHeight;
    let view = camera.clone();
    if (factor !== null) {
      view = silhouetteCamera; view.copy(camera); view.clearViewOffset(); view.aspect = Math.max(width, 1) / Math.max(height, 1); view.updateProjectionMatrix();
      const home = pulledHome(factor); view.position.copy(home.position); view.lookAt(home.target);
    } else if (!controls && !topView && !cameraTween) { const home = pulledHome(pullGoal); view.position.copy(home.position); view.lookAt(home.target); }
    const held = { y: float.position.y, tilt: float.rotation.z, turn: float.rotation.y };
    if (factor !== null) { float.position.y = 0; float.rotation.z = 0; float.rotation.y = yaw; }
    view.updateMatrixWorld(); float.updateMatrixWorld(true);
    const meshes = [];
    gltf.scene.traverseVisible(object => { if (object.isMesh && !glbDiscs.includes(object)) meshes.push(object); });
    const stamp = meshes.map(object => object.matrixWorld.elements.join()).join('|');
    const kind = factor === null ? 'live' : 'rest';
    if (bagPoints[kind]?.stamp !== stamp) {
      const list = [];
      for (const object of meshes) {
        const positions = object.geometry.attributes.position, step = Math.max(1, Math.floor(positions.count / 4000));
        for (let i = 0; i < positions.count; i += step) { vertex.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld); list.push(vertex.x, vertex.y, vertex.z); }
      }
      bagPoints[kind] = { stamp, list };
    }
    if (factor !== null) { float.position.y = held.y; float.rotation.z = held.tilt; float.rotation.y = held.turn; float.updateMatrixWorld(true); }
    const { list } = bagPoints[kind];
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let i = 0; i < list.length; i += 3) {
      vertex.set(list[i], list[i + 1], list[i + 2]).project(view);
      const x = (vertex.x + 1) / 2 * width, y = (1 - vertex.y) / 2 * height;
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    return left < right ? { left, top, width: right - left, height: bottom - top } : null;
  };
  // For planning: the bag at rest seen at a pull-back `factor` (container px), with every disc that
  // stays in its pockets (standing putters, the go-to) at its seat; `leaving` lists the discs on their
  // way out, which do not count.
  const standingRect = (factor, leaving = [], rect = bagRect(factor)) => {
    if (!rect) return null;
    let left = rect.left, top = rect.top, right = rect.left + rect.width, bottom = rect.top + rect.height;
    for (const record of records.values()) {
      if (record.placement.empty || leaving.includes(record.key)) continue;
      const box = boxOf(record.placement, undefined, true, false, silhouetteCamera);
      left = Math.min(left, box.left); top = Math.min(top, box.top); right = Math.max(right, box.left + box.width); bottom = Math.max(bottom, box.top + box.height);
    }
    return { left, top, width: right - left, height: bottom - top };
  };
  // The same, apart: the bag's body and each disc staying in its pockets (the putters stand above the body).
  const standingParts = (factor, leaving = []) => {
    const bag = bagRect(factor);
    if (!bag) return null;
    const standing = [...records.values()].filter(record => !record.placement.empty && !leaving.includes(record.key)).map(record => boxOf(record.placement, undefined, true, false, silhouetteCamera));
    return { bag, standing };
  };
  const discScreenRect = (key,{rim=false}={}) => {
    const record = records.get(key);
    if (!record) return null;
    camera.updateMatrixWorld();
    const pose = { position: record.mesh.position.clone(), quaternion: record.mesh.quaternion.clone(), scale: record.mesh.scale };
    // A disc out of the bag holds still against the float (poseRecord): add the float back to measure where it is drawn.
    if (record.slide > 0) { const roll = scratch.unroll.setFromAxisAngle(Z_AXIS, float.rotation.z); pose.position.applyQuaternion(roll).y += float.position.y; pose.quaternion.premultiply(roll); }
    return boxOf(record.placement, pose, false, rim);
  };

  return {
    ...discFeatures.api,
    setAnimated(value) { active = Boolean(value); invalidate(); },
    get animated() { return active; },
    get compartmentOpen() { return compartmentOpen; },
    get compartmentProgress() { return flapAction ? flapAction.time / flapDuration : 0; },
    setCompartmentOpen,
    setBackground,
    view(side = 'home') {
      time = 0;
      offset = 0;
      settleTurn();
      yaw = 0;
      yawTween = null;
      if (cameraTween) stepCamera(cameraTween, 1);
      if (topView) { topView = false; overhead = 0; showFrontPocket(); if (controls) controls.minPolarAngle = .30; }
      beforeTop = null;
      float.rotation.set(0, 0, 0);
      float.position.y = 0;
      if (controls) {
        controls.reset();
        if (side === 'front') camera.position.set(0, .10, 1.29);
        if (side === 'rear') camera.position.set(-.55, .22, -1.17);
        controls.update();
      } else placeCamera(side);
      resumeAt = performance.now() + 1800;
      invalidate();
      container.dispatchEvent(new CustomEvent('bagviewlayout'));
    },
    // Disc Atlas extensions.
    setBagLayout,
    setBagColor,
    // Read back from the shell material, so callers can verify what is actually rendered.
    get bagColor() { return '#' + shell.material.color.getHexString(); },
    get customBagColor() { return appliedBagColor; },
    get bagFabricColors() { return Object.fromEntries(fabric.map(({material})=>[material.name, '#' + material.color.getHexString()])); },
    setAccentColor,
    setStampStyle,
    get stampFinish() { return currentStampStyle?.finish?.id || 'flat'; },
    // For QA: each drawn stamp layer (pulled stock discs, photo discs in their game-asset look), the finish its material
    // actually wears, and the art it has drawn (null while the generated stand-in shows).
    get stampLayers() { return [...records.entries()].filter(([, r]) => r.ink).map(([key, r]) => ({key, finish: r.ink.material.userData.stampFinish || 'flat', metalness: r.ink.material.metalness, asset: r.ink.material.map?.userData.stampAsset || null})); },
    liftDisc,
    get liftedDisc() { return liftedKey; },
    stageDiscs,
    // The out discs, in the order they came out.
    get outDiscs() { return outKeys.slice(); },
    // Staging state for QA: the layout ('scatter' or null), each disc's side, whether the scatter
    // spreads around the bag (above and below it too) or only beside it, the discs' scale, where
    // names sit ('below' or 'flush' their discs), whether the planned layout fit (false only past
    // every layout), the camera's pull-back now and where it is heading, and whether anything is still moving.
    get stage() {
      const now = performance.now(), moving = pullTween !== null || [...records.values()].some(r => r.slide !== r.slideTo || (r.spot?.from && now - r.spot.start < r.spot.duration));
      return { mode: stagedMode, sides: Object.fromEntries(sides), around: stageAround, brick: stageBrick, scale: stageScale, labels: nameSpot, fits: stageFits, pull, pullGoal, moving, ...(desktopSizeState?{sizing:desktopSizeState}:{}),...(phoneSizeState?{phoneSizing:phoneSizeState}:{}) };
    },
    // Where an out disc rests (or is heading), in container pixels, once the camera has
    // settled at its pull-back (so a page can scroll it into view while it still moves).
    outRect(key) {
      const record = records.get(key);
      if (!isOut(key) || !record.spot) return null;
      const view = camera.clone();
      if (!controls && !topView && !cameraTween) { const home = pulledHome(pullGoal); view.position.copy(home.position); view.lookAt(home.target); }
      view.updateMatrixWorld();
      return boxOf(record.placement, toBagFrame(record.spot.to), false, true, view);
    },
    setTopView,
    setPuttersOut,
    get puttersOut() { return puttersOutState; },
    // Whether every putter has finished moving (stowing or coming out).
    get puttersSettled() { return [...records.values()].every(record => record.out === record.outTo); },
    glowDisc,
    get glowingDisc() { return glowKey; },
    setZoom,
    get zoom() { return zoomTween ? zoomTween.to.level : zoomLevel; },
    maxZoom: MAX_ZOOM,
    cancelPress,
    get topView() { return topView; },
    // The bag's turn from the user's drag (radians); it persists until the user drags again.
    get turn() { return yaw; },
    // Whether the bag is coasting after a swipe, and its speed (rad/s).
    get spinning() { return spin !== null; },
    get spinVelocity() { return spin ? spin.velocity : 0; },
    // Whether a drag or its coast is under way (targets and labels wait for it).
    get turning() { return dragging; },
    // Whether the front pockets and main opening face the camera (or the camera is above).
    // Whether any of the GLB's go-to accent rim is drawn (it should not be).
    get goToAccentVisible() { return accents.some(object => object.visible); },
    // Whether the bag's fabric renders opaque (the top view no longer turns it translucent).
    get fabricOpaque() { return fabric.every(({ material }) => !material.transparent && material.opacity === 1); },
    get frontFacing() { return topView || Math.cos(yaw) > .25; },
    get cameraMoving() { return cameraTween !== null; },
    // Camera state for QA: polar angle from straight up (0 = top view) and how far it has come overhead.
    get cameraState() { const s = sphericalAt(camera.position, target); return { polar: s.phi, azimuth: s.theta, radius: s.radius, overhead }; },
    // Screen points (container pixels) for labels anchored to the bag, at the resting pose.
    projectPoint(point) { camera.updateMatrixWorld(); return project(new THREE.Vector3(...point)); },
    // Each pocket's volume projected to container pixels (for top-view pocket labels).
    pocketRects() {
      camera.updateMatrixWorld();
      const rect = (xs, ys, zs) => {
        let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
        for (const x of xs) for (const y of ys) for (const z of zs) { const p = project(new THREE.Vector3(x, y, z)); left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y); }
        return { left, top, width: right - left, height: bottom - top };
      };
      const r = DISC.radius;
      return {
        main: rect([MAIN.xMin, MAIN.xMax], [MAIN.y - r, MAIN.y + r], [MAIN.z - r, MAIN.z + r]),
        putter: rect([-r - TOP.maxX, r + TOP.maxX], [TOP.mouth, TOP.y + r * TOP.scale], [TOP.center - TOP.span / 2, TOP.center + TOP.span / 2]),
        goTo: rect([-r - FRONT.maxX, r + FRONT.maxX], [FRONT.mouth, FRONT.y + r * FRONT.scale], [FRONT.front - FRONT.span, FRONT.front]),
      };
    },
    turnHome,
    discRects,
    bagRect,
    // The staging layout `count` out discs take ('scatter', or null for none).
    stageMode,
    discScreenRect,
    get bagBounds() { gltf.scene.updateMatrixWorld(true); const box = new THREE.Box3(); gltf.scene.traverseVisible(o => { if (o.isMesh && !glbDiscs.includes(o)) box.expandByObject(o); }); return { min: box.min.toArray(), max: box.max.toArray() }; },
    get clipped() { return { ...clipped }; },
    getBagLayoutState() {
      return [...records.values()].map(record => ({ record, ...record })).map(({ record, key, placement, mesh }) => ({
        key, id: placement.id, pocket: placement.pocket, order: placement.order, empty: placement.empty,
        color: placement.empty ? null : '#' + [mesh.material].flat()[0].color.getHexString(),
        overmold:!!record.parts?.overmold,haloTwoTone:!!record.parts?.halo&&!!(record.detail?.materials??[mesh.material].flat())[1]?.userData.halo,haloBand:record.parts?.band?'#'+[mesh.material].flat()[1].color.getHexString():null,rimColor:record.parts?.overmold?'#'+mesh.material[1].color.getHexString():null,
        // A FuZed copy (disc3d/fuzed.mjs): whether what draws its plate (the mesh, or its clear passes) wears the saw.
        fuzed: !!record.parts?.fuzed && [...(record.clear?.materials ?? []), ...(record.detail?.materials ?? [mesh.material].flat())].some(m => m?.userData?.fuzed),
        // A clear copy (disc3d/clear.mjs): the walls it draws, 1 in its pocket and 2 out large; 0 opaque; -1 if the page
        // behind it is not filled in (nothing for the walls to filter).
        clear: !record.clear ? 0 : record.clear.backdrop && record.clear.meshes[0].visible ? record.clear.meshes.filter(m => m.visible && /clear-.*-filter/.test(m.name)).length : -1,
        // Which of its parts draw clear, [plate, rim] on a two-part disc (docs/overmold-dual-opacity.md): a clear part's own
        // material is hidden under its passes.
        clearParts: record.clear ? [mesh.material].flat().map(material => !material.visible) : null,
        position: placement.position.slice(), visible: mesh.visible,
        // Live pose and finish, for QA of the slide-out path and the clean (unlit) go-to.
        pose: mesh.position.toArray(), slide: record.slide, rise: record.out, glow: placement.empty ? 0 : [mesh.material].flat()[0].emissiveIntensity,
        // Staged out (or heading out), and the spot it rests at in the room's frame.
        out: record.slideTo === 1, spot: record.slideTo === 1 && record.spot ? record.spot.to.position.toArray() : null, spotScale: record.slideTo === 1 && record.spot ? record.spot.scale : null,
        // What is drawn: the bag's look or the viewer's (detail), the photo actually showing (its decoded
        // texture size, relief), the mesh's lathe segments and its settled diameter when out.
        look: record.detail ? 'detail' : 'bag', material: [mesh.material].flat()[0].type, shown: record.slideTo === 1 ? record.shown : null,
        photo: (() => { const photo = mesh.children.find(child => child.userData.disposePhoto && child.visible), map = photo?.material.map; return photo ? { size: map?.image?.width ?? null, relief: !!photo.material.bumpMap } : null; })(),
        segments: mesh.geometry.userData.segments ?? null,
      }));
    },
    get renderer() { return { pixelRatio: renderer.getPixelRatio(), width: renderer.domElement.width, height: renderer.domElement.height, rendering: loopOn, visible, quality: low ? 'low' : 'high' }; },
    invalidate,
    dispose,
  };
}
