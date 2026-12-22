// Городская панорама: один раз строим квартал вокруг дома и снимаем его в кубическую карту.
// Она служит фоном в прогулке и источником рассеянного света за окнами.
import * as THREE from 'three';
import { rnd } from './textures.js';

const FLOOR = 34; // высота, на которой «стоит» квартира
const R0 = rnd(2024), pick = (a) => a[Math.floor(R0() * a.length)];

function windows() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), R = rnd(5), s = 64;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const x = i * s, y = j * s, k = R();
    g.fillStyle = '#d9dcda'; g.fillRect(x, y + s - 5, s, 5);
    g.fillStyle = k > 0.86 ? '#ffe2a6' : k > 0.4 ? '#6f8c9c' : '#8fabb8'; g.fillRect(x + 15, y + 14, 34, 34);
    g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(x + 31, y + 14, 2.5, 34);
    g.fillStyle = 'rgba(30,45,55,.3)'; g.fillRect(x + 15, y + 14, 34, 4);
    if (i % 4 === 1) { g.fillStyle = '#c3cacb'; g.fillRect(x + 7, y + 36, 50, 17); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 24, 1 / 24); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  return t;
}
function sky() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 1024;
  const g = c.getContext('2d'), R = rnd(77), q = g.createLinearGradient(0, 0, 0, 540);
  [[0, '#4f94c4'], [0.45, '#8dbfdc'], [0.8, '#cfe3ea'], [1, '#f3ead9']].forEach(([a, k]) => q.addColorStop(a, k));
  g.fillStyle = q; g.fillRect(0, 0, 2048, 1024);
  for (let i = 0; i < 26; i++) { // кучевые облака
    const x = R() * 2048, y = 170 + R() * 270, k = 0.35 + (440 - y) / 330;
    for (let j = 0; j < 26; j++) { const a = R() * 6.3, d = R(), px = x + Math.cos(a) * d * 120 * k, py = y - Math.abs(Math.sin(a)) * d * 34 * k, r = (14 + R() * 32) * k * (1.15 - d * 0.6);
      for (const o of [-2048, 0, 2048]) { const h = g.createRadialGradient(px + o, py, 0, px + o, py, r); h.addColorStop(0, 'rgba(255,253,248,.42)'); h.addColorStop(1, 'rgba(255,253,248,0)'); g.fillStyle = h; g.fillRect(px + o - r, py - r, r * 2, r * 2); } }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function makeCity(renderer, size) {
  const city = new THREE.Scene(), haze = '#dbe6e8'; city.fog = new THREE.Fog(haze, 160, 1150);
  const P = [], N = [], U = [], K = [], col = new THREE.Color();
  const face = (a, b, c, d, n, uv, k) => { for (const [v, w] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]]) { P.push(...v); N.push(...n); U.push(...uv[w]); K.push(k.r, k.g, k.b); } };
  const roofUV = Array(4).fill([1.2, 23]); // гладкий участок текстуры
  const block = (x, z, w, d, y0, y1, hex, plain) => {
    const X = x + w, Z = z + d, h = y1 - y0, k = col.set(hex).clone(), roof = col.set(plain ? hex : '#8d9698').clone(), W = (l) => (plain ? roofUV : [[0, 0], [l, 0], [l, h], [0, h]]);
    face([x, y0, Z], [X, y0, Z], [X, y1, Z], [x, y1, Z], [0, 0, 1], W(w), k); face([X, y0, z], [x, y0, z], [x, y1, z], [X, y1, z], [0, 0, -1], W(w), k);
    face([X, y0, Z], [X, y0, z], [X, y1, z], [X, y1, Z], [1, 0, 0], W(d), k); face([x, y0, z], [x, y0, Z], [x, y1, Z], [x, y1, z], [-1, 0, 0], W(d), k);
    face([x, y1, Z], [X, y1, Z], [X, y1, z], [x, y1, z], [0, 1, 0], roofUV, roof);
  };
  const tones = ['#e9d9bf', '#d8b99a', '#c98f73', '#efe9dc', '#cfd8d8', '#b9c9cf', '#dcc7a4', '#a9b9bf', '#e4c9b4'], trees = [];
  const river = (x) => 150 + Math.sin(x / 210) * 60, B = 78, S = 17;
  const lot = (x, z, w, d, hex) => block(x, z, w, d, 0, 0.4, hex, true);
  for (let i = -13; i <= 13; i++) for (let j = -13; j <= 13; j++) {
    const x = i * B - B / 2 + S / 2, z = j * B - B / 2 + S / 2, L = B - S, cx = x + L / 2, cz = z + L / 2, far = Math.hypot(cx, cz);
    if (Math.abs(cz - river(cx)) < 66 || far > 1050) continue;
    const near = !i && !j, park = near || R0() < 0.13;
    lot(x, z, L, L, park ? '#8fae78' : '#b9c0ae');
    if (park) { for (let t = 0; t < 26; t++) trees.push([x + 4 + R0() * (L - 8), z + 4 + R0() * (L - 8), 2.4 + R0() * 2.6]); continue; }
    const centre = Math.exp(-(((cx - 420) ** 2 + (cz + 330) ** 2) / 90000)), top = () => 12 + R0() * 17 + centre * R0() * 125 + (R0() > 0.93 ? 26 : 0);
    if (R0() < 0.55) { // квартал с двором
      const t = 13, h = [top(), top(), top(), top()];
      block(x, z, L, t, 0, h[0], pick(tones)); block(x, z + L - t, L, t, 0, h[1], pick(tones)); block(x, z + t, t, L - 2 * t, 0, h[2], pick(tones)); if (R0() > 0.35) block(x + L - t, z + t, t, L - 2 * t, 0, h[3], pick(tones));
      for (let q = 0; q < 6; q++) trees.push([x + t + 4 + R0() * (L - 2 * t - 8), z + t + 4 + R0() * (L - 2 * t - 8), 2 + R0() * 2]);
    } else for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const w = 17 + R0() * 9, d = 17 + R0() * 9, X = x + a * (L - w), Z = z + b * (L - d), h = top(); block(X, Z, w, d, 0, h, pick(tones));
      block(X + w * 0.3, Z + d * 0.3, w * 0.35, d * 0.35, h, h + 3, '#a4acad', true); trees.push([x + L / 2 + (R0() - 0.5) * 9, z + b * L * 0.8 + 5, 2.4 + R0()]);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [n, a, k] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', K, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  const wm = windows(), houses = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: wm, vertexColors: true })); houses.castShadow = houses.receiveShadow = true;
  const road = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshLambertMaterial({ color: '#8b9496' })); road.rotation.x = -Math.PI / 2; road.receiveShadow = true;
  const wp = []; for (let x = -1200; x < 1200; x += 40) { const a = river(x), b = river(x + 40); wp.push(x, 0.5, a - 42, x, 0.5, a + 42, x + 40, 0.5, b + 42, x, 0.5, a - 42, x + 40, 0.5, b + 42, x + 40, 0.5, b - 42); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.computeVertexNormals();
  const water = new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ color: '#6fa9c2', side: THREE.DoubleSide }));
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: '#ffffff' }), trees.length), m = new THREE.Matrix4();
  trees.forEach(([x, z, r], i) => { m.makeScale(r, r * 1.15, r).setPosition(x, r * 1.35, z); crown.setMatrixAt(i, m); crown.setColorAt(i, col.set(['#5f8a4e', '#78a05c', '#4f7a4c', '#93ab62'][i % 4])); }); crown.castShadow = crown.receiveShadow = true;
  const st = sky(), dome = new THREE.Mesh(new THREE.SphereGeometry(2400, 48, 32), new THREE.MeshBasicMaterial({ map: st, side: THREE.BackSide, fog: false })); dome.position.y = FLOOR;
  const sun = new THREE.DirectionalLight('#ffe9c8', 2.6); sun.position.set(-260, 420, -220); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
  Object.assign(sun.shadow.camera, { left: -520, right: 520, top: 520, bottom: -520, near: 10, far: 1300 });
  city.add(road, water, houses, crown, dome, sun, new THREE.HemisphereLight('#dcecf5', '#a7a08d', 1.7));

  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cam = new THREE.CubeCamera(1, 5000, rt); cam.position.set(0, FLOOR, 0); city.add(cam); city.updateMatrixWorld(true); cam.update(renderer, city);
  city.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); wm.dispose(); st.dispose(); sun.shadow.map?.dispose();
  return rt.texture;
}
