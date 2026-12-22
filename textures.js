// Процедурные текстуры: рисуем на canvas, внешних картинок нет.
import * as THREE from 'three';

export const rnd = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
export function canvasTex(px, metres, draw, colour = true) {
  const c = document.createElement('canvas'); c.width = c.height = px;
  draw(c.getContext('2d'), px, rnd(42));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / metres, 1 / metres);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const fill = (g, P, c) => { g.fillStyle = c; g.fillRect(0, 0, P, P); };
const speck = (g, P, R, n, a, max) => { for (let i = 0; i < n; i++) { g.fillStyle = R() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(70,66,60,${a})`; g.beginPath(); g.ellipse(R() * P, R() * P, 1 + R() * max, 1 + R() * max * 0.6, R() * 3, 0, 7); g.fill(); } };

/** Фактуры стен почти белые: цвет комнаты умножается на них. */
export const WALLTEX = {
  paint: { name: 'Краска', m: 1.6, bump: 0.5, r: 0.94, draw: (g, P, R) => { fill(g, P, '#fbfbfa'); speck(g, P, R, 5200, 0.022, 2.2); } },
  paper: { name: 'Обои', m: 0.6, bump: 0.6, r: 0.88, draw: (g, P) => {
    fill(g, P, '#ffffff'); g.fillStyle = '#f4f2ee'; for (let i = 0; i < 4; i += 2) g.fillRect((i * P) / 4, 0, P / 4, P);
    const leaf = (x, y, k) => { g.save(); g.translate(x, y); g.scale(k, k); g.fillStyle = '#e4e0d8'; for (const a of [-0.9, 0, 0.9]) { g.save(); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(16, -30, 0, -62); g.quadraticCurveTo(-16, -30, 0, 0); g.fill(); g.restore(); } g.beginPath(); g.arc(0, 10, 6, 0, 7); g.fill(); g.restore(); };
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { leaf(P * (0.125 + i * 0.5), P * (0.3 + j * 0.5), P / 420); leaf(P * (0.375 + i * 0.5), P * (0.05 + j * 0.5 + 0.02) + P * 0.02, P / 520); } } },
  brick: { name: 'Кирпич', m: 1.04, bump: 5, r: 0.95, draw: (g, P, R) => {
    fill(g, P, '#b9b4ab'); const rows = 14, h = P / rows, w = P / 4;
    for (let j = 0; j < rows; j++) for (let i = -1; i < 4; i++) { const L = 88 + rnd(((i + 4) % 4) * 71 + j * 13 + 3)() * 12; g.fillStyle = `hsl(30 6% ${L}%)`; g.fillRect(i * w + (j % 2 ? w / 2 : 0) + 3, j * h + 3, w - 6, h - 6); }
    speck(g, P, R, 1800, 0.07, 3); } },
  tile: { name: 'Плитка', m: 0.8, bump: 3, r: 0.22, draw: (g, P) => {
    fill(g, P, '#c4cbcc'); const h = P / 8, w = P / 4;
    for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { g.fillStyle = `hsl(195 10% ${95 + rnd(((i + 4) % 4) * 17 + j * 5 + 1)() * 4}%)`; g.beginPath(); g.roundRect(i * w + (j % 2 ? w / 2 : 0) + 2.5, j * h + 2.5, w - 5, h - 5, 4); g.fill(); } } },
  slats: { name: 'Рейки', m: 0.48, bump: 5, r: 0.7, draw: (g, P, R) => { fill(g, P, '#6b645b'); for (let i = 0; i < 12; i++) { const x = (i * P) / 12, w = P / 12 - 9; g.fillStyle = `hsl(34 20% ${88 + R() * 8}%)`; g.fillRect(x, 0, w, P); g.strokeStyle = 'rgba(90,70,50,.14)'; for (let k = 0; k < 4; k++) { g.beginPath(); const o = x + R() * w; g.moveTo(o, 0); g.lineTo(o, P); g.stroke(); } } } },
};
const wall = {};
export function wallMat(color, tex = 'paint') {
  const k = color + tex, T = WALLTEX[tex] || WALLTEX.paint;
  T.map ||= canvasTex(512, T.m, T.draw);
  return (wall[k] ||= new THREE.MeshStandardMaterial({ color, map: T.map, bumpMap: T.map, bumpScale: T.bump, roughness: T.r }));
}

/** Фактуры мебели: дерево, ткань, ворс. */
const STUFF = {
  wood: { m: 0.9, bump: 0.7, draw: (g, P, R) => { fill(g, P, '#f6f1ea'); for (let i = 0; i < 90; i++) { const y = R() * P, k = (R() - 0.5) * 26; g.strokeStyle = `rgba(80,45,15,${0.05 + R() * 0.16})`; g.lineWidth = 0.7 + R() * 2.6; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(P * 0.33, y + k, P * 0.66, y - k, P, y); g.stroke(); } } },
  cloth: { m: 0.12, bump: 1.6, draw: (g, P) => { fill(g, P, '#e4e4e4'); const n = 16, s = P / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? '#ffffff' : '#cfcfcf'; g.beginPath(); g.roundRect(i * s + 1, j * s + 1, s - 2, s - 2, 6); g.fill(); } } },
  pile: { m: 0.3, bump: 3, draw: (g, P, R) => { fill(g, P, '#e2e2e2'); for (let i = 0; i < 5200; i++) { const x = R() * P, y = R() * P, a = R() * 6.3; g.strokeStyle = R() > 0.5 ? 'rgba(255,255,255,.6)' : 'rgba(90,90,90,.22)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); g.stroke(); } } },
};
export function stuff(kind) { const S = STUFF[kind]; S.map ||= canvasTex(kind === 'wood' ? 512 : 256, S.m, S.draw); return { map: S.map, bumpMap: S.map, bumpScale: S.bump }; }

/** Развёртка в метрах по граням; рисунок дерева идёт вдоль длинной стороны. */
export function metricUV(geo, w, h, d) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv, S = [w, h, d];
  for (let i = 0; i < p.count; i++) {
    const N = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))], V = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = N.indexOf(Math.max(...N)), ax = [0, 1, 2].filter((q) => q !== k); if (S[ax[1]] > S[ax[0]]) ax.reverse();
    uv.setXY(i, V[ax[0]] + w, V[ax[1]] + d);
  }
  return geo;
}
