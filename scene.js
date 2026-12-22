// 3D-сцена: строит геометрию по модели, камеры, подсветка, выбор под курсором.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeCity } from './city.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HEIGHT, wallGeo, wallById, wallRange, endMargin, inside, opById, opCenter, nearestWall } from './model.js';
import { makeItem, itemSize, mat, CATALOG } from './items.js';
import { rnd, canvasTex, wallMat, stuff } from './textures.js';

/* ---------- Покрытия пола: рисуем текстуры сами ---------- */
function plank(g, x, y, w, h, [H, S, L], R, along) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = `hsl(${H + R() * 5 - 2} ${S + R() * 8 - 4}% ${L + R() * 9 - 4.5}%)`; g.fillRect(x, y, w, h);
  for (let i = 0; i < 9; i++) {
    g.strokeStyle = `hsl(${H - 4} ${S}% ${L - 14}% / ${0.08 + R() * 0.16})`; g.lineWidth = 0.6 + R() * 1.6; g.beginPath();
    const o = R(), k = (R() - 0.5) * 9;
    if (along === 'x') { g.moveTo(x, y + h * o); g.bezierCurveTo(x + w * 0.3, y + h * o + k, x + w * 0.7, y + h * o - k, x + w, y + h * o); }
    else { g.moveTo(x + w * o, y); g.bezierCurveTo(x + w * o + k, y + h * 0.3, x + w * o - k, y + h * 0.7, x + w * o, y + h); }
    g.stroke();
  }
  g.restore(); g.strokeStyle = `hsl(${H - 6} ${S - 6}% ${L - 24}% / .55)`; g.lineWidth = 1.4; g.strokeRect(x, y, w, h);
}
const planks = (c) => (g, P, R) => {
  const n = 8, h = P / n;
  for (let i = 0; i < n; i++) { const o = ((i * 0.37) % 1) * P; for (const k of [-1, 0]) plank(g, o + k * P, i * h, P, h, c, rnd(i * 991 + 7), 'x'); }
};
const herring = (c) => (g, P) => {
  const n = 5, u = P / (2 * n);
  for (let k = 0; k < 2 * n; k++) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    plank(g, (k + i * 2 * n) * u, (k + j * 2 * n) * u, n * u, u, c, rnd(k * 77 + 5), 'x');
    plank(g, (k + i * 2 * n) * u, (k + 1 + j * 2 * n) * u, u, n * u, [c[0], c[1], c[2] - 4], rnd(k * 131 + 9), 'y');
  }
};
const tiles = (n, a, line) => (g, P, R) => {
  const s = P / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    g.fillStyle = `hsl(${a[0]} ${a[1]}% ${a[2] + R() * 3 - 1.5}%)`; g.fillRect(i * s, j * s, s, s);
    for (let k = 0; k < 60; k++) { g.fillStyle = `hsl(${a[0]} ${a[1]}% ${a[2] - 12}% / .10)`; g.fillRect(i * s + R() * s, j * s + R() * s, 1 + R() * 5, 1 + R() * 2); }
    g.strokeStyle = line; g.lineWidth = P / 170; g.strokeRect(i * s, j * s, s, s);
  }
};
export const FLOORS = {
  oak: { name: 'Дуб', css: '#d3ab7c', px: 1024, m: 1.44, draw: planks([32, 46, 67]), r: 0.62 },
  walnut: { name: 'Орех', css: '#80573c', px: 1024, m: 1.44, draw: planks([24, 36, 37]), r: 0.6 },
  herring: { name: 'Ёлочка', css: '#c39363', px: 1024, m: 1.0, draw: herring([30, 42, 61]), r: 0.6 },
  stone: { name: 'Керамогранит', css: '#cfd2cf', px: 512, m: 1.2, draw: tiles(2, [90, 4, 82], '#a7aba8'), r: 0.4 },
  tile: { name: 'Плитка', css: '#dceaec', px: 512, m: 1.0, draw: tiles(5, [190, 22, 89], '#a9c0c5'), r: 0.3 },
  cement: { name: 'Микроцемент', css: '#a3a6a4', px: 512, m: 3, r: 0.8, draw: (g, P, R) => { g.fillStyle = '#a9acaa'; g.fillRect(0, 0, P, P); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${R() > 0.5 ? '255,255,255' : '60,66,66'},.035)`; g.beginPath(); g.ellipse(R() * P, R() * P, 20 + R() * 60, 10 + R() * 30, R() * 3, 0, 7); g.fill(); } } },
};
const floorMats = {};
const floorMat = (k) => (floorMats[k] ||= new THREE.MeshStandardMaterial({ map: (FLOORS[k].map ||= canvasTex(FLOORS[k].px, FLOORS[k].m, FLOORS[k].draw)), bumpMap: FLOORS[k].map, bumpScale: 1.2, roughness: FLOORS[k].r }));

/* ---------- Сборщик сеток: один меш на материал, у каждого треугольника есть метка ---------- */
class Mesher {
  constructor() { this.k = new Map(); }
  get(m) { let b = this.k.get(m); if (!b) this.k.set(m, (b = { p: [], n: [], u: [], tags: [] })); return b; }
  tri(m, a, b, c, n, tag, uv) {
    const cx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), cy = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), cz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) [b, c] = [c, b];
    const B = this.get(m);
    for (const v of [a, b, c]) { B.p.push(...v); B.n.push(...n); B.u.push(...(uv ? uv(v) : Math.abs(n[1]) < 0.5 ? [n[0] * v[2] - n[2] * v[0], v[1]] : [v[0], v[2]])); }
    B.tags.push(tag);
  }
  quad(m, a, b, c, d, n, tag) { this.tri(m, a, b, c, n, tag); this.tri(m, a, c, d, n, tag); }
  poly(m, pts, holes, y, tag, up = 1) {
    const V = (l) => l.map((p) => new THREE.Vector2(p[0], p[1])), all = [pts, ...holes].flat();
    for (const t of THREE.ShapeUtils.triangulateShape(V(pts), holes.map(V))) this.tri(m, ...t.map((i) => [all[i][0], y, all[i][1]]), [0, up, 0], tag);
  }
  build(group) {
    for (const [m, B] of this.k) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2));
      const o = new THREE.Mesh(g, m);
      o.userData.tags = B.tags; o.castShadow = m !== M.ceil; o.receiveShadow = true;
      group.add(o);
    }
  }
}
const M = {
  cap: new THREE.MeshBasicMaterial({ color: '#14191c' }),
  // наружные стены в срезе заштрихованы, как на плане
  capExt: new THREE.MeshBasicMaterial({ map: canvasTex(256, 0.5, (g, P) => {
    g.fillStyle = '#4b5a62'; g.fillRect(0, 0, P, P); g.strokeStyle = '#93a4ab'; g.lineWidth = 5; g.beginPath();
    for (let i = -4; i <= 4; i++) { g.moveTo((i * P) / 4 - 8, P + 8); g.lineTo((i * P) / 4 + P + 8, -8); }
    g.stroke();
  }) }),
  facade: new THREE.MeshStandardMaterial({ color: '#f3f5f4', roughness: 0.95 }),
  white: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55 }),
  thresh: new THREE.MeshStandardMaterial({ color: '#a98560', roughness: 0.7 }),
  slab: new THREE.MeshStandardMaterial({ color: '#dfe6e8', roughness: 0.95 }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#bfe6f5', transparent: true, opacity: 0.28, roughness: 0.04, metalness: 0, side: THREE.DoubleSide, depthWrite: false }),
  ceil: new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: 0.96, emissive: '#ffffff', emissiveIntensity: 0.22 }),
  rod: new THREE.MeshStandardMaterial({ color: '#23292d', roughness: 0.35, metalness: 0.6 }),
  sheer: new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.42, roughness: 1, side: THREE.DoubleSide, depthWrite: false }),
  leaf: new THREE.MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.5 }),
  entry: new THREE.MeshStandardMaterial({ color: '#3b4a52', roughness: 0.5 }),
  arc: new THREE.LineBasicMaterial({ color: '#14191c', transparent: true, opacity: 0.65 }),
  select: new THREE.MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0.72, depthWrite: false }),
  hover: new THREE.MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0.34, depthWrite: false }),
  mark: new THREE.MeshBasicMaterial({ color: '#ffd21f', transparent: true, depthTest: false }),
  dim: new THREE.MeshBasicMaterial({ color: '#14191c', transparent: true, depthTest: false }),
  dimBack: new THREE.MeshBasicMaterial({ color: '#ffd21f', transparent: true, depthTest: false }),
};

const LOW = 0.04; // скрытая стена остаётся следом на полу
const curtainMats = {};
const curtainMat = (c) => (curtainMats[c] ||= new THREE.MeshStandardMaterial({ color: c, roughness: 1, side: THREE.DoubleSide, ...stuff('cloth') }));

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.02;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  // в 3D и на плане — ровный студийный свет и чистый фон, в прогулке — модель города
  const studio = pm.fromScene(new RoomEnvironment(), 0.04).texture; let city = null, cityLight = null;
  function backdrop() {
    const on = view === 'walk';
    if (on && !city) { city = makeCity(renderer, Math.min(innerWidth, innerHeight) < 600 ? 768 : 1280); cityLight = pm.fromCubemap(city).texture; }
    scene.background = on ? city : null; scene.environment = on ? cityLight : studio; scene.environmentIntensity = on ? 0.6 : 0.55; ground.visible = !on;
  }
  const sun = new THREE.DirectionalLight('#fff3dd', 2.5);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025; sun.shadow.radius = 5;
  scene.add(sun, sun.target, new THREE.HemisphereLight('#eaf6ff', '#d9c7ae', 0.75));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.2 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.3; ground.receiveShadow = true; scene.add(ground);

  ground.userData.noAO = true;
  const flat = new THREE.Group(), items = new THREE.Group(), over = new THREE.Group();
  over.userData.noAO = true; scene.add(flat, items, over);

  const persp = new THREE.PerspectiveCamera(34, 1, 0.05, 200), ortho = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  const walk = new THREE.PerspectiveCamera(68, 1, 0.03, 100); walk.rotation.order = 'YXZ';
  const c3 = new OrbitControls(persp, canvas), c2 = new OrbitControls(ortho, canvas);
  c3.enableDamping = c2.enableDamping = true; c3.dampingFactor = c2.dampingFactor = 0.12;
  c3.maxPolarAngle = 1.5; c3.minDistance = 2; c3.maxDistance = 60;
  c2.enableRotate = false; c2.screenSpacePanning = true; c2.minZoom = 0.4; c2.maxZoom = 8;
  c2.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  c2.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };

  /* ----- затенение в углах (ambient occlusion) ----- */
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  const base = new RenderPass(scene, persp); base.clearAlpha = 0;
  const ao = new GTAOPass(scene, persp, 4, 4, undefined, { radius: 0.42, distanceExponent: 1.4, thickness: 0.8, scale: 1.25, samples: 16, distanceFallOff: 1 }, { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: 12 });
  const hideAll = ao.overrideVisibility.bind(ao);
  const showAll = ao.restoreVisibility.bind(ao); let sky = null;
  ao.restoreVisibility = () => { showAll(); scene.background = sky; };
  ao.overrideVisibility = () => { hideAll(); sky = scene.background; scene.background = null; scene.traverse((o) => { if (o.userData.noAO || o.material?.transparent) o.visible = false; }); };
  composer.addPass(base); composer.addPass(ao); composer.addPass(new OutputPass());
  let ratio = Math.min(devicePixelRatio, 2);
  function draw() {
    const c = cam(); base.camera = ao.camera = c;
    const p = c.isPerspectiveCamera ? 1 : 0;
    if (ao.gtaoMaterial.defines.PERSPECTIVE_CAMERA !== p) { ao.gtaoMaterial.defines.PERSPECTIVE_CAMERA = p; ao.gtaoMaterial.needsUpdate = true; }
    composer.render();
  }

  let view = '3d', st = null, F = null, box = [0, 0, 7, 10], dirty = true, cut = HEIGHT, W = 1, H = 1, showItems = true, showWalls = true, inset = 0, low = new Set(), lowKey = '', sel = null;
  const api = { onRender: null, onFrame: null, walk: { x: 1, y: 3, yaw: 0, pitch: -0.05 } };
  const cam = () => (view === 'plan' ? ortho : view === 'walk' ? walk : persp);
  const cutNow = () => (view === 'plan' ? 1.15 : view === 'walk' ? HEIGHT : cut);
  // плавное скрытие: у каждой стены своя непрозрачность; полупрозрачные собираются отдельными группами
  const alpha = new Map(), fades = new Map(), fadeMats = new Map(), calm = matchMedia('(prefers-reduced-motion: reduce)');
  let out = flat, only = null, moving = false, tick = 0;
  const hcOf = (w) => (only ? (w.id === only ? cutNow() : 0) : alpha.get(w.id) === 1 ? cutNow() : LOW);
  const hcAim = (w) => (low.has(w.id) ? LOW : cutNow());
  const invalidate = () => { dirty = true; };
  backdrop();
  c3.addEventListener('change', invalidate); c2.addEventListener('change', invalidate);

  function resize() {
    W = canvas.clientWidth || 1; H = canvas.clientHeight || 1;
    renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); composer.setPixelRatio(ratio); composer.setSize(W, H);
    persp.aspect = walk.aspect = W / H; persp.setViewOffset(W, H, inset / 2, W < 821 ? H * 0.09 : 0, W, H); // панель лежит справа, на телефоне снизу
    walk.updateProjectionMatrix();
    fitOrtho(); invalidate();
    if (st) { draw(); api.onRender?.(); } // смена размера очищает холст, рисуем в том же кадре
  }
  function fitOrtho() {
    // слева место под инструменты, справа под балкон, снизу под переключатели
    const L = W < 821 ? 66 : 96, B = W < 821 ? 66 + H * 0.16 : 66, T = 72, R = inset, w = box[2] - box[0] + 2.7, h = box[3] - box[1] + 0.3, s = Math.max(w / (W - L - 8 - R), h / (H - B - T));
    const ox = ((L - 8 - R) / 2) * s, oy = ((B - T) / 2) * s;
    ortho.left = (-W * s) / 2 - ox; ortho.right = (W * s) / 2 - ox; ortho.top = (H * s) / 2 - oy; ortho.bottom = (-H * s) / 2 - oy; ortho.updateProjectionMatrix();
  }
  function home() {
    const cx = (box[0] + box[2]) / 2, cz = (box[1] + box[3]) / 2, r = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + 0.3;
    const vf = (persp.fov * Math.PI) / 360, hf = Math.atan(Math.tan(vf) * ((W - inset) / H)), d = r / Math.sin(Math.min(vf, hf)) * ((W - inset) / H < 1 ? 0.86 : 0.97);
    const dir = new THREE.Vector3(-0.42, 1.12, 0.72).normalize();
    c3.target.set(cx, 0.4, cz); persp.position.copy(c3.target).addScaledVector(dir, d); c3.update();
    ortho.zoom = 1; fitOrtho(); ortho.position.set(cx + 0.1, 30, cz); c2.target.set(cx + 0.1, 0, cz); ortho.up.set(0, 0, -1); c2.update();
    invalidate();
  }
  function setView(v) { view = v; backdrop(); c3.enabled = v === '3d'; c2.enabled = v === 'plan'; if (st) rebuild(st, F); invalidate(); }

  /* ----- какие стены рисовать -----
     Дальние наружные видны всегда, ближние к камере скрыты.
     Перегородка скрывается, если загораживает выбранный объект. */
  function hostOf(e) {
    if (!e) return null;
    if (e.type === 'wall') return e.id;
    if (e.type === 'op') return opById(st, e.id)?.wall;
    const it = e.type === 'item' && st.items.find((i) => i.id === e.id);
    return it && CATALOG[it.type].wall ? nearestWall(st, it.x, it.y, 0.15)?.w.id : null;
  }
  function targets() {
    if (!sel) return [];
    const on = (w, s0, s1) => { const g = wallGeo(st, w), out = []; for (const k of [0.1, 0.5, 0.9]) for (const z of [0.3, 1.3, 2.2]) out.push([g.a[0] + g.ux * (s0 + (s1 - s0) * k), g.a[1] + g.uy * (s0 + (s1 - s0) * k), z]); return out; };
    if (sel.type === 'wall') { const w = wallById(st, sel.id); return w ? on(w, ...wallRange(st, w)) : []; }
    if (sel.type === 'op') { const o = opById(st, sel.id); return o ? on(wallById(st, o.wall), o.pos - o.w / 2, o.pos + o.w / 2) : []; }
    if (sel.type === 'item') {
      const i = st.items.find((q) => q.id === sel.id); if (!i) return [];
      const [x, y] = itemSize(i), z = CATALOG[i.type].wall ? [i.z - 0.3, i.z + 0.3] : [0.05, 0.7];
      return z.flatMap((h) => [[0, 0], [-x, -y], [x, -y], [x, y], [-x, y]].map((p) => [i.x + p[0], i.y + p[1], h]));
    }
    const f = F.rooms.find((q) => q.room.id === sel.id); if (!f) return [];
    const c = f.room, L = f.pts.map((p, i) => { const q = f.pts[(i + 1) % f.pts.length]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; });
    return [[c.x, c.y], ...f.pts, ...L].map((p) => [p[0] + (c.x - p[0]) * 0.12, p[1] + (c.y - p[1]) * 0.12, 0.05]);
  }
  function visibility() {
    const L = new Set();
    if (view !== '3d') return L;
    if (!showWalls) { for (const w of st.walls) L.add(w.id); return L; }
    const C = persp.position, host = hostOf(sel), T = targets(), hc = cutNow(), limit = sel?.type === 'room' ? 0.1 : 0;
    for (const w of st.walls) {
      if (w.id === host) continue;
      const g = wallGeo(st, w), nx = -g.uy, ny = g.ux;
      if (w.ext) {
        const out = -innerSide(w), d = ((C.x - g.a[0]) * nx + (C.z - g.a[1]) * ny) * out;
        if (d > w.t / 2) L.add(w.id);
        continue;
      }
      if (!T.length) continue;
      let hit = 0;
      const dc = (C.x - g.a[0]) * nx + (C.z - g.a[1]) * ny, sc = (C.x - g.a[0]) * g.ux + (C.z - g.a[1]) * g.uy;
      for (const [x, y, z] of T) {
        const dt = (x - g.a[0]) * nx + (y - g.a[1]) * ny; if (dc * dt >= 0 || Math.abs(dt) < 0.04) continue;
        const k = dc / (dc - dt), s = sc + ((x - g.a[0]) * g.ux + (y - g.a[1]) * g.uy - sc) * k;
        if (s > 0 && s < g.len && C.y + (z - C.y) * k < hc) hit++;
      }
      if (hit / T.length > limit) L.add(w.id);
    }
    return L;
  }
  /** Пересчитывает видимость; true, если набор скрытых стен изменился. */
  function look() { low = visibility(); const k = [...low].sort().join(); if (k === lowKey) return false; lowKey = k; return true; }

  /* ----- геометрия квартиры ----- */
  function side(ms, f, material, isRoom) {
    const N = f.pts.length;
    f.pts.forEach((p, i) => {
      const q = f.pts[(i + 1) % f.pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 1e-5) return;
      const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L, n = [-uy, 0, ux], w = f.src[i], hc = hcOf(w || f.src[(i + N - 1) % N] || f.src[(i + 1) % N]), tag = w ? { type: 'wall', id: w.id } : null;
      const strip = (s0, s1, y0, y1, m = material, tg = tag, off = 0) => {
        if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return;
        const A = [p[0] + ux * s0 + n[0] * off, p[1] + uy * s0 + n[2] * off], B = [p[0] + ux * s1 + n[0] * off, p[1] + uy * s1 + n[2] * off];
        ms.quad(m, [A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], n, tg);
      };
      const skirt = (s0, s1) => { if (isRoom && hc > 0.1 && s1 - s0 > 0.02) { strip(s0, s1, 0, Math.min(0.08, hc), M.white, tag, 0.012); const a = (s) => [p[0] + ux * s, p[1] + uy * s]; const A = a(s0), B = a(s1), y = Math.min(0.08, hc); ms.quad(M.white, [A[0], y, A[1]], [B[0], y, B[1]], [B[0] + n[0] * 0.012, y, B[1] + n[2] * 0.012], [A[0] + n[0] * 0.012, y, A[1] + n[2] * 0.012], [0, 1, 0], tag); } };
      if (!w) { strip(0, L, 0, hc); skirt(0, L); return; }
      const g = wallGeo(st, w), dir = g.ux * ux + g.uy * uy > 0 ? 1 : -1, s0 = ((p[0] - g.a[0]) * g.ux + (p[1] - g.a[1]) * g.uy);
      const ops = st.ops.filter((o) => o.wall === w.id).map((o) => {
        const c = (o.pos - s0) * dir;
        return { o, a: Math.max(0, c - o.w / 2), b: Math.min(L, c + o.w / 2) };
      }).filter((e) => e.b > e.a).sort((x, y) => x.a - y.a);
      let e = 0;
      for (const { o, a, b } of ops) {
        strip(e, a, 0, hc); skirt(e, a);
        if (o.sill > 0) { strip(a, b, 0, Math.min(o.sill, hc)); skirt(a, b); }
        if (o.h < hc) strip(a, b, o.h, hc);
        e = b;
      }
      strip(e, L, 0, hc); skirt(e, L);
    });
  }
  const line = (pts, m) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p))), m); return l; };

  function openingParts(ms, o) {
    if (only && o.wall !== only) return;
    const w = wallById(st, o.wall), g = wallGeo(st, w), hc = hcOf(w), t = w.t / 2, tag = { type: 'op', id: o.id };
    const nx = -g.uy, ny = g.ux, P = (s, d) => [g.a[0] + g.ux * s + nx * d, g.a[1] + g.uy * s + ny * d];
    const s0 = o.pos - o.w / 2, s1 = o.pos + o.w / 2, top = Math.min(o.h, hc), y0 = Math.min(o.sill, hc);
    const face = (s, sg) => { const A = P(s, -t), B = P(s, t); ms.quad(M.white, [A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], top, B[1]], [A[0], top, A[1]], [g.ux * sg, 0, g.uy * sg], tag); };
    face(s0, 1); face(s1, -1);
    const flatQ = (m, y, up) => { const [A, B, C, D] = [P(s0, -t), P(s1, -t), P(s1, t), P(s0, t)]; ms.quad(m, [A[0], y, A[1]], [B[0], y, B[1]], [C[0], y, C[1]], [D[0], y, D[1]], [0, up, 0], tag); };
    if (o.sill < hc && !(only && o.sill === 0)) flatQ(o.sill > 0 ? M.white : M.thresh, o.sill > 0 ? o.sill : 0.004, 1);
    if (o.h < hc - 0.01) flatQ(M.white, o.h, -1);
    // брус: вдоль s, поперёк d, по высоте y
    const bar = (m, a, b, da, db, ya, yb) => {
      yb = Math.min(yb, hc); if (yb <= ya || b <= a) return;
      const x = new THREE.Mesh(new THREE.BoxGeometry(b - a, yb - ya, Math.abs(db - da)), m), c = P((a + b) / 2, (da + db) / 2);
      x.position.set(c[0], (ya + yb) / 2, c[1]); x.rotation.y = -Math.atan2(g.uy, g.ux);
      x.castShadow = m !== M.glass; x.receiveShadow = true; x.userData.tag = tag; out.add(x);
    };
    if (o.kind === 'arch' || hc < 0.1) return;
    if (o.kind === 'window') {
      const f = 0.055, z = 0.035;
      bar(M.white, s0, s1, -z, z, o.sill, o.sill + f); bar(M.white, s0, s1, -z, z, o.h - f, o.h);
      bar(M.white, s0, s0 + f, -z, z, o.sill, o.h); bar(M.white, s1 - f, s1, -z, z, o.sill, o.h);
      if (o.w > 1) bar(M.white, o.pos - f / 2, o.pos + f / 2, -z, z, o.sill, o.h);
      bar(M.glass, s0 + f, s1 - f, -0.006, 0.006, o.sill + f, o.h - f);
      const inn = innerSide(w); // подоконник внутрь
      if (w.ext) bar(M.white, s0 - 0.03, s1 + 0.03, inn * t, inn * (t + 0.1), o.sill - 0.03, o.sill);
      return;
    }
    // дверь: наличник, полотно, дуга открывания
    const c = 0.05, e = t + 0.012;
    if (o.kind === 'door') { bar(M.leaf, s0, s0 + 0.03, -e, e, 0, o.h); bar(M.leaf, s1 - 0.03, s1, -e, e, 0, o.h); bar(M.leaf, s0, s1, -e, e, o.h - 0.03, o.h); }
    else { bar(M.white, s0, s0 + c, -0.035, 0.035, 0, o.h); bar(M.white, s1 - c, s1, -0.035, 0.035, 0, o.h); bar(M.white, s0, s1, -0.035, 0.035, o.h - c, o.h); }
    const hs = o.hinge ? s1 - 0.03 : s0 + 0.03, k = o.hinge ? -1 : 1, lw = o.w - 0.06, ang = view === 'plan' ? Math.PI / 2 : o.entry ? 0 : 1.25;
    const hd = o.kind === 'glass' ? 0 : o.side * t, piv = P(hs, hd), lh = Math.min(o.h - 0.035, hc) - 0.01;
    const tipAt = (a) => [g.ux * k * Math.cos(a) + nx * o.side * Math.sin(a), g.uy * k * Math.cos(a) + ny * o.side * Math.sin(a)];
    const d = tipAt(ang), G = new THREE.Group();
    G.position.set(piv[0], 0.01, piv[1]); G.rotation.y = -Math.atan2(d[1], d[0]);
    const add = (m, x0, x1, ya, yb, z) => { yb = Math.min(yb, lh); if (yb <= ya) return; const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, yb - ya, z), m); b.position.set((x0 + x1) / 2, (ya + yb) / 2, 0); b.castShadow = m !== M.glass; b.receiveShadow = true; G.add(b); };
    if (o.kind === 'glass') { add(M.white, 0, 0.07, 0, lh, 0.05); add(M.white, lw - 0.07, lw, 0, lh, 0.05); add(M.white, 0, lw, 0, 0.32, 0.05); add(M.white, 0, lw, o.h - 0.12, o.h, 0.05); add(M.glass, 0.07, lw - 0.07, 0.32, o.h - 0.12, 0.012); }
    else { add(o.entry ? M.entry : M.leaf, 0, lw, 0, lh, 0.042); add(mat('#8d979b', { metalness: 0.8, roughness: 0.3 }), lw - 0.17, lw - 0.05, 0.98, 1.0, 0.13); }
    G.userData.tag = tag; out.add(G);
    if (view === 'plan') {
      const arc = [];
      for (let i = 0; i <= 24; i++) { const v = tipAt((i / 24) * (Math.PI / 2)); arc.push([piv[0] + v[0] * lw, 1.2, piv[1] + v[1] * lw]); }
      flat.add(line(arc, M.arc), line([[piv[0], 1.2, piv[1]], arc[24]], M.arc));
    }
  }
  const innerSide = (w) => { const g = wallGeo(st, w), x = (g.a[0] + g.b[0]) / 2 - g.uy * (w.t / 2 + 0.1), y = (g.a[1] + g.b[1]) / 2 + g.ux * (w.t / 2 + 0.1); return F.rooms.some((f) => inside(f.pts, x, y)) ? 1 : -1; };

  function caps(ms) {
    for (const w of st.walls) {
      if (only && w.id !== only) continue;
      const g = wallGeo(st, w), t = w.t / 2, hc = hcOf(w), tag = { type: 'wall', id: w.id };
      const E = [w.a, w.b].map((n) => endMargin(st, w, n) * (!w.ext && st.walls.some((v) => v.ext && (v.a === n || v.b === n)) ? -1 : 1));
      let e = -E[0];
      const piece = (a, b) => {
        if (b - a < 1e-4) return;
        const P = (s, d) => [g.a[0] + g.ux * s - g.uy * d, hc, g.a[1] + g.uy * s + g.ux * d];
        ms.quad(w.ext ? M.capExt : M.cap, P(a, -t), P(b, -t), P(b, t), P(a, t), [0, 1, 0], tag);
      };
      for (const o of st.ops.filter((q) => q.wall === w.id && q.sill < hc - 0.001 && q.h > hc - 0.011).sort((x, y) => x.pos - y.pos)) { piece(e, o.pos - o.w / 2); e = o.pos + o.w / 2; }
      piece(e, g.len + E[1]);
      // торцы: видны, когда соседняя стена скрыта
      if (hc > 0.1) [w.a, w.b].forEach((n, k) => {
        const m = endMargin(st, w, n), sg = k ? -1 : 1, z = 0.003, mt = w.ext ? M.capExt : M.cap;
        const S = (v) => (k ? g.len - v : v), s0 = -E[k] + z, P = (s, d, y) => [g.a[0] + g.ux * S(s) - g.uy * d, y, g.a[1] + g.uy * S(s) + g.ux * d], q = t - z;
        ms.quad(mt, P(s0, -q, 0), P(s0, q, 0), P(s0, q, hc), P(s0, -q, hc), [-g.ux * sg, 0, -g.uy * sg], tag);
        if (s0 < m) for (const d of [-1, 1]) ms.quad(mt, P(s0, d * q, 0), P(m, d * q, 0), P(m, d * q, hc), P(s0, d * q, hc), [-g.uy * d, 0, g.ux * d], tag);
      });
    }
  }
  /* ----- карнизы и шторы: соседние проёмы получают общий карниз ----- */
  function curtains() {
    for (const w of st.walls) {
      const hc = hcOf(w), L = st.ops.filter((o) => o.wall === w.id && (o.kind === 'window' || o.kind === 'glass') && (o.curtain ?? (w.ext ? 'open' : 'none')) !== 'none').sort((a, b) => a.pos - b.pos);
      if (hc < 0.5 || !L.length) continue;
      const g = wallGeo(st, w), k = innerSide(w), [lo, hi] = wallRange(st, w), sets = [];
      for (const o of L) { const q = sets.at(-1), a = o.pos - o.w / 2, b = o.pos + o.w / 2; if (q && a - q.b < 0.35) { q.b = b; q.top = Math.max(q.top, o.h); q.ops.push(o); } else sets.push({ a, b, top: o.h, ops: [o] }); }
      for (const q of sets) {
        const o = q.ops[0], a = Math.max(lo + 0.03, q.a - 0.24), b = Math.min(hi - 0.03, q.b + 0.24), y = Math.min(HEIGHT - 0.07, q.top + 0.28), top = Math.min(y - 0.02, hc), D = w.t / 2 + 0.16;
        const P = (s, d) => [g.a[0] + g.ux * s - g.uy * k * d, g.a[1] + g.uy * s + g.ux * k * d], G = new THREE.Group();
        const fabric = (s0, s1, d, amp, folds, m) => {
          const n = Math.max(8, Math.round(folds * 10)), pos = [], uv = [], idx = [];
          for (let i = 0; i <= n; i++) { const v = i / n, wv = Math.sin(v * folds * Math.PI * 2) * amp; for (const [h, f] of [[0.02, 1.15], [top, 0.8]]) { const p = P(s0 + (s1 - s0) * v, d + wv * f); pos.push(p[0], h, p[1]); uv.push(v * folds * 0.16, h); } if (i < n) { const j = i * 2; idx.push(j, j + 2, j + 1, j + 1, j + 2, j + 3); } }
          const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); e.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); e.setIndex(idx); e.computeVertexNormals();
          const x = new THREE.Mesh(e, m); x.castShadow = m !== M.sheer; x.receiveShadow = true; G.add(x);
        };
        const mt = curtainMat(o.cloth || '#e9e4d8'), closed = (o.curtain || 'open') === 'closed', len = b - a, part = closed ? len / 2 - 0.01 : Math.min(0.34, len * 0.2);
        fabric(a, a + part, D, 0.045, closed ? len * 3.2 : 4, mt); fabric(b - part, b, D, 0.045, closed ? len * 3.2 : 4, mt);
        if (!closed) fabric(a + 0.05, b - 0.05, D - 0.05, 0.018, len * 5, M.sheer);
        if (hc > y) {
          const c = P((a + b) / 2, D), rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, len + 0.1, 14), M.rod);
          rod.position.set(c[0], y, c[1]); rod.rotation.set(0, -Math.atan2(g.uy, g.ux), Math.PI / 2, 'YXZ'); rod.castShadow = true; G.add(rod);
          for (const s of [a - 0.05, b + 0.05]) { const e = P(s, D), ball = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 10), M.rod); ball.position.set(e[0], y, e[1]); G.add(ball); }
          for (const s of [a + 0.02, b - 0.02]) { const e = P(s, (D + w.t / 2) / 2), x = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, D - w.t / 2), M.rod); x.position.set(e[0], y, e[1]); x.rotation.y = -Math.atan2(g.uy, g.ux); G.add(x); }
        }
        G.userData.tag = { type: 'op', id: o.id }; out.add(G);
      }
    }
  }
  api.balcony = null;
  function balcony() {
    api.balcony = null;
    const o = st.ops.find((q) => q.kind === 'glass' && wallById(st, q.wall)?.ext); if (!o) return;
    const w = wallById(st, o.wall), g = wallGeo(st, w), out = -innerSide(w), nx = -g.uy * out, ny = g.ux * out, sg = g.ux + g.uy > 0 ? 1 : -1;
    const cx = g.a[0] + g.ux * o.pos, cy = g.a[1] + g.uy * o.pos, len = 3.14, dep = 1.02, u = [g.ux * sg, g.uy * sg];
    const P = (s, d) => [cx + u[0] * s + nx * (w.t / 2 + d), cy + u[1] * s + ny * (w.t / 2 + d)], G = new THREE.Group();
    const add = (m, s0, s1, d0, d1, y0, y1) => { const c = P((s0 + s1) / 2, (d0 + d1) / 2), b = new THREE.Mesh(new THREE.BoxGeometry(s1 - s0, y1 - y0, d1 - d0), m); b.position.set(c[0], (y0 + y1) / 2, c[1]); b.rotation.y = -Math.atan2(u[1], u[0]); b.castShadow = m !== M.glass; b.receiveShadow = true; G.add(b); };
    const a = -0.72, b = a + len;
    add(M.slab, a - 0.05, b + 0.05, 0, dep + 0.05, -0.2, -0.03); add(mat('#c9c2b4'), a, b, 0, dep, -0.03, -0.02);
    add(M.glass, a, b, dep - 0.02, dep, 0, 0.98); add(M.glass, a, a + 0.02, 0, dep, 0, 0.98); add(M.glass, b - 0.02, b, 0, dep, 0, 0.98);
    add(M.entry, a, b, dep - 0.04, dep + 0.02, 0.98, 1.03); add(M.entry, a - 0.02, a + 0.04, 0, dep, 0.98, 1.03); add(M.entry, b - 0.04, b + 0.02, 0, dep, 0.98, 1.03);
    for (const s of [a, a + len / 3, a + (2 * len) / 3, b]) add(M.entry, s - 0.02, s + 0.02, dep - 0.03, dep + 0.01, -0.02, 1);
    flat.add(G);
    api.balcony = P((a + b) / 2 + 0.45, dep / 2);
  }
  const dispose = (g) => { g.traverse((o) => o.geometry?.dispose()); g.clear(); };

  function rebuild(state, fc) {
    st = state; F = fc; look();
    dispose(flat); fades.clear();
    const live = new Set(st.walls.map((w) => w.id)), going = [];
    for (const id of alpha.keys()) if (!live.has(id)) alpha.delete(id);
    for (const w of st.walls) {
      const aim = low.has(w.id) ? 0 : 1;
      if (!alpha.has(w.id) || view !== '3d' || calm.matches) alpha.set(w.id, aim);
      const a = alpha.get(w.id); if (a !== aim || (a > 0 && a < 1)) { going.push(w); if (a === 1) alpha.set(w.id, 0.999); }
    }
    moving = going.length > 0;
    const ms = new Mesher();
    for (const f of F.rooms) {
      const r = f.room, hs = f.holes.map((h) => h.pts), tag = { type: 'room', id: r.id };
      ms.poly(floorMat(r.floor), f.pts, hs, 0, tag);
      if (view === 'walk') ms.poly(M.ceil, f.pts, hs, HEIGHT, null, -1);
      for (const e of [f, ...f.holes]) side(ms, e, wallMat(r.wall, r.tex), true);
    }
    let bb = [1e9, 1e9, -1e9, -1e9];
    for (const f of F.outer) {
      side(ms, f, M.facade, false);
      const P = [...f.pts].reverse();
      ms.poly(M.thresh, P, [], -0.006, null);
      P.forEach((p, i) => { const q = P[(i + 1) % P.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; ms.quad(M.slab, [p[0], -0.3, p[1]], [q[0], -0.3, q[1]], [q[0], 0, q[1]], [p[0], 0, p[1]], [(q[1] - p[1]) / L, 0, -(q[0] - p[0]) / L], null); bb = [Math.min(bb[0], p[0]), Math.min(bb[1], p[1]), Math.max(bb[2], p[0]), Math.max(bb[3], p[1])]; });
    }
    if (bb[0] < 1e8) box = bb;
    caps(ms);
    for (const o of st.ops) openingParts(ms, o);
    ms.build(flat); curtains(); balcony();
    for (const w of going) { // та же стена в полный рост, но полупрозрачная
      only = w.id; out = new THREE.Group(); flat.add(out);
      const fm = new Mesher(), list = [];
      for (const f of F.rooms) for (const e of [f, ...f.holes]) side(fm, e, wallMat(f.room.wall, f.room.tex), true);
      for (const f of F.outer) side(fm, f, M.facade, false);
      caps(fm); for (const o of st.ops) openingParts(fm, o);
      fm.build(out); curtains();
      out.traverse((o) => {
        if (!o.isMesh) return;
        const k = o.material.uuid + w.id; let m = fadeMats.get(k);
        if (!m) { m = o.material.clone(); m.userData.full = o.material.opacity; m.transparent = true; fadeMats.set(k, m); }
        o.material = m; o.castShadow &&= !low.has(w.id); list.push(m);
      });
      fades.set(w.id, list); only = null; out = flat;
    }
    if (fadeMats.size > 600) fadeMats.clear();
    applyFade();
    const cx = (box[0] + box[2]) / 2, cz = (box[1] + box[3]) / 2, R = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + 1.5;
    sun.position.set(cx - 7, view === 'plan' ? 26 : 15, cz - 6); sun.target.position.set(cx, 0, cz);
    Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 50 }); sun.shadow.camera.updateProjectionMatrix();
    syncItems(); invalidate();
  }
  function applyFade() { for (const [id, L] of fades) for (const m of L) m.opacity = m.userData.full * alpha.get(id); hang(); }
  /** Картины проявляются и тают вместе со своей стеной. */
  function hang() {
    if (!st) return;
    for (const g of items.children) {
      const it = g.userData.it; if (!it || !CATALOG[it.type].wall) continue;
      const host = view !== 'plan' && nearestWall(st, it.x, it.y, 0.15)?.w;
      let a = host ? alpha.get(host.id) ?? 1 : 1; if (host && cutNow() < it.z + 0.2) a = 0;
      g.visible = a > 0.01;
      g.traverse((o) => { if (!o.isMesh) return; const m = o.material, t = a < 1; m.opacity = a; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } });
    }
  }
  function stepFade(now) {
    const dt = Math.min(0.05, (now - tick) / 1000); tick = now;
    if (!moving) return;
    let done = false; moving = false;
    for (const id of fades.keys()) {
      const aim = low.has(id) ? 0 : 1, a = alpha.get(id), b = aim ? Math.min(1, a + dt / 0.32) : Math.max(0, a - dt / 0.32);
      alpha.set(id, b); if (b === aim) done = true; else moving = true;
    }
    if (done) rebuild(st, F); else applyFade();
    dirty = true;
  }
  function syncItems() {
    const live = new Map(items.children.map((g) => [g.userData.tag.id, g]));
    for (const it of st.items) {
      let g = live.get(it.id);
      if (!g) { g = makeItem(it.type); g.userData.tag = { type: 'item', id: it.id }; if (CATALOG[it.type].wall) g.traverse((o) => { if (o.isMesh) o.material = o.material.clone(); }); items.add(g); }
      g.userData.it = it;
      live.delete(it.id);
      g.position.set(it.x, it.z || 0, it.y); g.rotation.y = (-it.r * Math.PI) / 2; g.scale.set(it.s || 1, it.s || 1, 1);
    }
    for (const g of live.values()) items.remove(g);
    items.visible = showItems; hang();
  }

  /* ----- подсветка и размерные линии ----- */
  function overlay(o) {
    sel = o.sel; if (look()) rebuild(st, F);
    const { hover, dims = [], ghost } = o, hc = cutNow();
    dispose(over);
    const wallBox = (id, m) => {
      const w = wallById(st, id); if (!w) return;
      const g = wallGeo(st, w), a = endMargin(st, w, w.a), b = endMargin(st, w, w.b), L = g.len - a - b, hc = hcAim(w);
      const x = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.02, L), hc + 0.012, w.t + 0.024), m), s = a + L / 2;
      x.position.set(g.a[0] + g.ux * s, hc / 2 + 0.006, g.a[1] + g.uy * s); x.rotation.y = -Math.atan2(g.uy, g.ux); x.renderOrder = 5; over.add(x);
    };
    const opBox = (o, m) => {
      const w = wallById(st, o.wall); if (!w) return;
      const g = wallGeo(st, w), hc = hcAim(w), top = Math.min(o.h, hc), y0 = Math.min(o.sill, hc);
      const x = new THREE.Mesh(new THREE.BoxGeometry(o.w, Math.max(0.03, top - y0 + 0.02), w.t + 0.05), m);
      x.position.set(g.a[0] + g.ux * o.pos, (top + y0) / 2 + 0.01, g.a[1] + g.uy * o.pos); x.rotation.y = -Math.atan2(g.uy, g.ux); x.renderOrder = 5; over.add(x);
    };
    const strip = (a, b, w, m, y = 0.03, order = 20) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-4) return;
      const x = new THREE.Mesh(new THREE.PlaneGeometry(L, w), m); x.rotation.set(-Math.PI / 2, 0, -Math.atan2(b[1] - a[1], b[0] - a[0]));
      x.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2); x.renderOrder = order; over.add(x);
    };
    const mark = (e, on) => {
      if (!e) return;
      const m = on ? M.select : M.hover;
      if (e.type === 'wall') wallBox(e.id, m);
      if (e.type === 'op') { const o = opById(st, e.id); if (o) opBox(o, m); }
      if (e.type === 'room') { const f = F.rooms.find((q) => q.room.id === e.id); if (f && on) f.pts.forEach((p, i) => strip(p, f.pts[(i + 1) % f.pts.length], 0.07, M.mark, 0.02, 10)); }
      if (e.type === 'item') { const it = st.items.find((q) => q.id === e.id); if (it && showItems && CATALOG[it.type].wall) { const A = CATALOG[it.type], k = it.s || 1, h = A.high * k + 0.08, [x, y] = itemSize(it), b = new THREE.Mesh(new THREE.BoxGeometry(x * 2 + 0.05, h, y * 2 + 0.05), m); if (nearestWall(st, it.x, it.y, 0.15) && hcAim(nearestWall(st, it.x, it.y, 0.15).w) > 1) { b.position.set(it.x, it.z, it.y); over.add(b); } } else if (it && showItems) { const [x, y] = itemSize(it), a = x + 0.05, b = y + 0.05, c = [[-a, -b], [a, -b], [a, b], [-a, b]].map((p) => [it.x + p[0], it.y + p[1]]); c.forEach((p, i) => strip(p, c[(i + 1) % 4], on ? 0.05 : 0.025, M.mark, 0.03)); } }
    };
    if (hover && !(sel && hover.id === sel.id)) mark(hover, false);
    mark(sel, true);
    if (ghost?.op) opBox(ghost.op, M.select);
    if (ghost?.wall) { const [p, q] = ghost.wall, L = Math.hypot(q[0] - p[0], q[1] - p[1]); const x = new THREE.Mesh(new THREE.BoxGeometry(L + 0.1, hc, 0.1), M.select); x.position.set((p[0] + q[0]) / 2, hc / 2, (p[1] + q[1]) / 2); x.rotation.y = -Math.atan2(q[1] - p[1], q[0] - p[0]); over.add(x); }
    if (ghost?.dot) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.09, 24), M.mark); d.rotation.x = -Math.PI / 2; d.position.set(ghost.dot[0], hc + 0.02, ghost.dot[1]); d.renderOrder = 30; over.add(d); }
    for (const { a, b } of dims) {
      strip(a, b, 0.045, M.dimBack, 0.03, 21); strip(a, b, 0.014, M.dim, 0.03, 22);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(-(b[1] - a[1]) / L) * 0.09, ((b[0] - a[0]) / L) * 0.09];
      for (const p of [a, b]) strip([p[0] - n[0], p[1] - n[1]], [p[0] + n[0], p[1] + n[1]], 0.022, M.dim, 0.03, 22);
    }
    invalidate();
  }

  /* ----- лучи и проекции ----- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), v3 = new THREE.Vector3(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const aim = (cx, cy) => { const r = canvas.getBoundingClientRect(); ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); cam().updateMatrixWorld(); ray.setFromCamera(ndc, cam()); };
  function pick(cx, cy) {
    aim(cx, cy);
    for (const h of ray.intersectObjects(showItems ? [flat, items] : [flat], true)) {
      let hid = false; for (let q = h.object; q; q = q.parent) if (!q.visible) hid = true;
      if (hid || h.object.isLine) continue;
      let o = h.object, tag = o.userData.tags ? o.userData.tags[h.faceIndex] : null;
      while (!tag && o) { tag = o.userData.tag; o = o.parent; }
      if (tag) return { ...tag, p: h.point };
      if (h.object.userData.tags) return null;
    }
    return null;
  }
  function planPoint(cx, cy, y = 0) { aim(cx, cy); plane.constant = -y; return ray.ray.intersectPlane(plane, v3) ? [v3.x, v3.z] : null; }
  function project(x, y, h = 0) { v3.set(x, h, y).project(cam()); return { x: ((v3.x + 1) / 2) * W, y: ((1 - v3.y) / 2) * H, ok: v3.z < 1 }; }

  let slow = 0, prev = 0;
  function frame() {
    requestAnimationFrame(frame);
    api.onFrame?.();
    if (view === '3d') c3.update(); else if (view === 'plan') c2.update();
    else { const w = api.walk; walk.position.set(w.x, 1.6, w.y); walk.rotation.set(w.pitch, w.yaw, 0); }
    if (st) stepFade(performance.now());
    if (!dirty) { slow = 0; prev = 0; return; }
    dirty = false;
    if (view === '3d' && st && look()) { rebuild(st, F); api.onWalls?.(); dirty = false; }
    draw(); api.onRender?.();
    // если видеокарта не успевает, снижаем чёткость
    const t = performance.now(); if (prev && t - prev > 48) slow++; prev = t;
    if (slow > 14 && ratio > 1) { ratio = 1; slow = 0; resize(); }
  }
  function snapshot(bg) {
    over.visible = false; draw();
    const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
    const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.drawImage(canvas, 0, 0);
    over.visible = true; invalidate();
    return new Promise((ok) => c.toBlob(ok, 'image/png'));
  }
  const camera = () => ({ p: persp.position.toArray(), t: c3.target.toArray(), o: [ortho.position.x, ortho.position.z, ortho.zoom] });
  function setCamera(c) {
    if (!c || ![...c.p, ...c.t, ...c.o].every(Number.isFinite)) return;
    persp.position.fromArray(c.p); c3.target.fromArray(c.t); ortho.position.set(c.o[0], 30, c.o[1]); c2.target.set(c.o[0], 0, c.o[1]); ortho.zoom = c.o[2]; ortho.updateProjectionMatrix(); invalidate();
  }
  for (const c of [c3, c2]) c.addEventListener('end', () => api.onCamera?.());
  new ResizeObserver(resize).observe(canvas); document.addEventListener('visibilitychange', invalidate);
  resize(); requestAnimationFrame(frame);
  Object.defineProperty(api, 'view', { get: () => view });
  return Object.assign(api, {
    camera, setCamera, setInset(v) { inset = v; resize(); }, heightOf: (id) => hcAim(wallById(st, id)), setWalls(v) { showWalls = v; if (st) rebuild(st, F); },
    rebuild, overlay, pick, planPoint, project, setView, home, invalidate, snapshot, cutNow,
    setCut(v) { cut = v; if (st) rebuild(st, F); }, setItems(v) { showItems = v; items.visible = v; invalidate(); },
    lock(on) { c3.enabled = !on && view === '3d'; c2.enabled = !on && view === 'plan'; },
    zoom(k) { if (view === 'plan') { ortho.zoom = Math.max(0.4, Math.min(8, ortho.zoom * k)); ortho.updateProjectionMatrix(); } else persp.position.sub(c3.target).divideScalar(k).add(c3.target); invalidate(); },
  });
}
