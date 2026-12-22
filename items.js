// Каталог мебели. Каждый предмет собран из скруглённых блоков; спинка смотрит на -z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { stuff, metricUV } from './textures.js';
import { ARTS, artTexture } from './art.js';

const C = {
  white: '#f6f5f1', snow: '#ffffff', sheet: '#fdfbf6', oak: '#c99d6b', walnut: '#7c5337', dark: '#23292d', steel: '#a9b2b6',
  linen: '#e9e4d8', blue: '#3f7f9c', sky: '#a8cfdd', mustard: '#e3b22b', leaf: '#4c7d4a', leaf2: '#6b9a58', clay: '#c9775a', stone: '#d9dbd8',
};
const KIND = { [C.oak]: 'wood', [C.walnut]: 'wood', [C.linen]: 'cloth', [C.sheet]: 'cloth', [C.blue]: 'cloth', [C.sky]: 'cloth', [C.mustard]: 'cloth', '#4c8dab': 'cloth', '#eec24a': 'cloth', '#e8e2d2': 'pile', '#8fb9c8': 'pile', '#efe9dc': 'pile' };
const mats = {};
export const mat = (c, o = {}) => (mats[c + JSON.stringify(o)] ||= new THREE.MeshStandardMaterial({ color: c, roughness: KIND[c] && KIND[c] !== 'wood' ? 0.95 : 0.7, ...(KIND[c] ? stuff(KIND[c]) : {}), ...o }));

const box = (w, h, d, x, y, z, c, r = 0.015, o) => {
  const m = new THREE.Mesh(metricUV(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), w, h, d), mat(c, o));
  m.position.set(x, y + h / 2, z);
  return m;
};
const cyl = (r, h, x, y, z, c, r2 = r, o) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, 28), mat(c, o));
  m.position.set(x, y + h / 2, z);
  return m;
};
const legs = (w, d, h, c, t = 0.04) => [-1, 1].flatMap((i) => [-1, 1].map((j) => box(t, h, t, i * (w / 2 - t), 0, j * (d / 2 - t), c, 0.008)));
const chair = (x, z, turn) => {
  const g = new THREE.Group();
  g.add(...legs(0.42, 0.42, 0.44, C.walnut, 0.03), box(0.44, 0.05, 0.44, 0, 0.43, 0, C.blue, 0.02), box(0.42, 0.34, 0.03, 0, 0.52, -0.2, C.blue, 0.015));
  g.position.set(x, 0, z); g.rotation.y = turn;
  return g;
};
const bed = (w) => [
  box(w, 0.26, 2.0, 0, 0.06, 0.02, C.oak, 0.02), box(w - 0.06, 0.2, 1.9, 0, 0.3, 0.05, C.sheet, 0.07),
  box(w + 0.02, 0.14, 1.28, 0, 0.4, 0.38, C.sky, 0.06), box(w + 0.03, 0.08, 0.42, 0, 0.5, 0.72, C.mustard, 0.035),
  box(w + 0.06, 1.0, 0.07, 0, 0, -0.99, C.oak, 0.03),
  ...(w > 1.2 ? [-1, 1].map((i) => box(w / 2 - 0.12, 0.13, 0.42, (i * w) / 4, 0.48, -0.68, C.sheet, 0.06)) : [box(w - 0.22, 0.13, 0.42, 0, 0.48, -0.68, C.sheet, 0.06)]),
];
const shelfDoors = (w, d, h, n, c) => [
  box(w, h, d, 0, 0, 0, c, 0.012),
  ...Array.from({ length: n }, (_, i) => box(w / n - 0.012, h - 0.06, 0.018, -w / 2 + (w / n) * (i + 0.5), 0.03, d / 2 + 0.004, C.white, 0.006)),
  ...Array.from({ length: n }, (_, i) => box(0.012, 0.3, 0.02, -w / 2 + (w / n) * (i + (i % 2 ? 0.1 : 0.9)), h * 0.42, d / 2 + 0.02, C.dark, 0.004)),
];

export const CATALOG = {
  bed2: { name: 'Кровать двуспальная', size: [1.66, 2.06], make: () => bed(1.6) },
  bed1: { name: 'Кровать односпальная', size: [0.96, 2.06], make: () => bed(0.9) },
  stand: { name: 'Тумба', size: [0.45, 0.4], make: () => [box(0.45, 0.42, 0.4, 0, 0.04, 0, C.oak), box(0.41, 0.17, 0.02, 0, 0.25, 0.2, C.white, 0.006), cyl(0.05, 0.2, 0, 0.46, 0, C.clay, 0.03), cyl(0.11, 0.15, 0, 0.62, 0, C.linen, 0.075, { emissive: '#ffcf80', emissiveIntensity: 0.35 })] },
  wardrobe: { name: 'Шкаф', size: [1.8, 0.6], make: () => shelfDoors(1.8, 0.58, 2.25, 4, C.oak) },
  closet: { name: 'Система хранения', size: [1.7, 0.55], make: () => [
    box(1.7, 2.2, 0.02, 0, 0, -0.265, C.oak, 0.005), ...[-0.84, 0, 0.84].map((x) => box(0.025, 2.2, 0.54, x, 0, 0, C.oak, 0.005)),
    ...[0.1, 0.5, 1.95].map((y) => box(1.68, 0.025, 0.54, 0, y, 0, C.oak, 0.005)), box(0.82, 0.025, 0.54, -0.42, 1.2, 0, C.oak, 0.005),
    ...[C.blue, C.linen, C.clay, C.dark, C.sky, C.mustard].map((c, i) => box(0.05, 0.95, 0.42, 0.14 + i * 0.11, 0.85, 0, c, 0.02)),
    box(0.34, 0.16, 0.38, -0.6, 0.53, 0.02, C.sky, 0.03), box(0.34, 0.2, 0.38, -0.22, 1.23, 0.02, C.linen, 0.03), box(0.4, 0.22, 0.38, -0.5, 1.98, 0.02, C.mustard, 0.03)] },
  sofa: { name: 'Диван', size: [2.0, 0.92], make: () => [
    box(2.0, 0.26, 0.9, 0, 0.12, 0, C.blue, 0.05), box(2.0, 0.62, 0.22, 0, 0.14, -0.35, C.blue, 0.08), ...[-0.92, 0.92].map((x) => box(0.17, 0.48, 0.9, x, 0.12, 0, C.blue, 0.07)),
    ...[-0.42, 0.42].map((x) => box(0.82, 0.16, 0.64, x, 0.36, 0.1, '#4c8dab', 0.06)), box(0.4, 0.36, 0.13, -0.6, 0.5, -0.17, C.mustard, 0.06), box(0.4, 0.36, 0.13, 0.62, 0.5, -0.17, C.linen, 0.06)] },
  armchair: { name: 'Кресло', size: [0.8, 0.8], make: () => [box(0.8, 0.24, 0.78, 0, 0.14, 0, C.mustard, 0.06), box(0.8, 0.6, 0.18, 0, 0.18, -0.3, C.mustard, 0.08), ...[-0.33, 0.33].map((x) => box(0.14, 0.42, 0.76, x, 0.14, 0, C.mustard, 0.06)), box(0.5, 0.14, 0.52, 0, 0.36, 0.08, '#eec24a', 0.05)] },
  tv: { name: 'ТВ и тумба', size: [1.4, 0.4], make: () => [box(1.4, 0.38, 0.38, 0, 0.08, 0, C.oak), ...[-0.35, 0.35].map((x) => box(0.68, 0.32, 0.02, x, 0.11, 0.19, C.white, 0.006)), box(1.15, 0.66, 0.035, 0, 0.6, -0.12, C.dark, 0.012, { roughness: 0.25 }), box(0.3, 0.14, 0.14, 0, 0.46, -0.1, C.dark)] },
  dining: { name: 'Стол и 4 стула', size: [1.4, 1.6], make: () => [box(1.4, 0.04, 0.8, 0, 0.71, 0, C.oak, 0.018), ...legs(1.3, 0.7, 0.71, C.oak, 0.05), chair(-0.35, -0.55, 0), chair(0.35, -0.55, 0), chair(-0.35, 0.55, Math.PI), chair(0.35, 0.55, Math.PI), cyl(0.13, 0.06, 0, 0.75, 0, C.white, 0.17), cyl(0.04, 0.05, 0.03, 0.79, 0.02, C.clay, 0.05)] },
  desk: { name: 'Рабочий стол', size: [1.2, 0.6], make: () => [box(1.2, 0.035, 0.6, 0, 0.71, 0, C.oak), ...legs(1.14, 0.54, 0.71, C.dark, 0.035), box(0.56, 0.34, 0.025, 0, 0.84, -0.17, C.dark, 0.01, { roughness: 0.25 }), box(0.2, 0.1, 0.12, 0, 0.745, -0.17, C.dark), box(0.42, 0.015, 0.13, 0, 0.746, 0.08, C.white, 0.006), chair(0, 0.55, Math.PI)] },
  kitchen: { name: 'Кухонный гарнитур', size: [3.0, 0.62], make: () => [
    box(3.0, 0.8, 0.56, 0, 0.08, -0.01, C.white, 0.008), box(3.0, 0.08, 0.5, 0, 0, -0.03, C.dark, 0.004), box(3.02, 0.04, 0.62, 0, 0.88, 0, C.walnut, 0.008),
    ...Array.from({ length: 5 }, (_, i) => box(0.588, 0.74, 0.02, -1.2 + i * 0.6, 0.11, 0.28, i === 3 ? C.dark : '#87aeb9', 0.006)),
    box(3.0, 0.66, 0.32, 0, 1.5, -0.14, '#87aeb9', 0.008),
    box(0.54, 0.015, 0.42, -0.9, 0.918, 0.01, C.steel, 0.006, { metalness: 0.7, roughness: 0.3 }), box(0.44, 0.01, 0.32, -0.9, 0.93, 0.03, '#6f797d', 0.004, { metalness: 0.6, roughness: 0.4 }),
    cyl(0.014, 0.28, -0.9, 0.92, -0.22, C.steel, 0.014, { metalness: 0.8, roughness: 0.25 }), box(0.025, 0.02, 0.18, -0.9, 1.19, -0.14, C.steel, 0.008, { metalness: 0.8, roughness: 0.25 }),
    box(0.56, 0.012, 0.5, 0.6, 0.918, 0, C.dark, 0.004, { roughness: 0.15 }), ...[[-0.13, -0.11], [0.13, -0.11], [-0.13, 0.12], [0.13, 0.12]].map(([x, z]) => cyl(0.085, 0.004, 0.6 + x, 0.93, z, '#566067'))] },
  fridge: { name: 'Холодильник', size: [0.6, 0.66], make: () => [box(0.6, 1.95, 0.62, 0, 0.02, -0.02, C.stone, 0.02, { metalness: 0.35, roughness: 0.4 }), box(0.585, 1.18, 0.02, 0, 0.76, 0.3, '#e6e8e6', 0.008, { metalness: 0.35, roughness: 0.4 }), box(0.585, 0.7, 0.02, 0, 0.04, 0.3, '#e6e8e6', 0.008, { metalness: 0.35, roughness: 0.4 }), box(0.02, 0.5, 0.03, -0.25, 0.86, 0.325, C.dark, 0.006)] },
  washer: { name: 'Стиральная машина', size: [0.6, 0.55], make: () => { const o = cyl(0.19, 0.03, 0, 0.34, 0.26, C.dark, 0.19, { roughness: 0.2 }); o.rotation.x = Math.PI / 2; o.position.y = 0.42; return [box(0.6, 0.85, 0.52, 0, 0, 0, C.snow, 0.02), o, box(0.5, 0.07, 0.01, 0, 0.75, 0.262, C.stone, 0.004)]; } },
  toilet: { name: 'Унитаз', size: [0.38, 0.66], make: () => { const b = cyl(0.13, 0.36, 0, 0, 0.1, C.snow, 0.19, { roughness: 0.25 }), s = cyl(0.195, 0.035, 0, 0.37, 0.1, C.snow, 0.195, { roughness: 0.25 }); b.scale.z = s.scale.z = 1.22; return [b, s, box(0.38, 0.42, 0.17, 0, 0.37, -0.24, C.snow, 0.03, { roughness: 0.25 }), box(0.22, 0.37, 0.3, 0, 0, -0.16, C.snow, 0.03, { roughness: 0.25 })]; } },
  basin: { name: 'Раковина с тумбой', size: [0.6, 0.46], make: () => [box(0.58, 0.46, 0.42, 0, 0.3, -0.01, C.oak), box(0.6, 0.1, 0.46, 0, 0.76, 0, C.snow, 0.025, { roughness: 0.25 }), box(0.46, 0.012, 0.28, 0, 0.855, 0.03, '#d3dee1', 0.005), cyl(0.013, 0.14, 0, 0.86, -0.17, C.steel, 0.013, { metalness: 0.8, roughness: 0.25 }), box(0.022, 0.018, 0.13, 0, 0.99, -0.11, C.steel, 0.006, { metalness: 0.8, roughness: 0.25 }), box(0.56, 0.72, 0.02, 0, 1.15, -0.21, '#cfe3ea', 0.01, { metalness: 0.9, roughness: 0.08 })] },
  bath: { name: 'Ванна', size: [1.7, 0.74], make: () => [
    ...[-0.34, 0.34].map((z) => box(1.7, 0.56, 0.06, 0, 0, z, C.snow, 0.025, { roughness: 0.25 })), ...[-0.81, 0.81].map((x) => box(0.08, 0.56, 0.74, x, 0, 0, C.snow, 0.025, { roughness: 0.25 })),
    box(1.6, 0.16, 0.66, 0, 0, 0, C.snow), box(1.56, 0.02, 0.64, 0, 0.4, 0, '#9fd3e2', 0.005, { transparent: true, opacity: 0.75, roughness: 0.05 }), cyl(0.014, 0.16, 0.72, 0.54, 0, C.steel, 0.014, { metalness: 0.8, roughness: 0.25 }), box(0.16, 0.02, 0.025, 0.66, 0.69, 0, C.steel, 0.008, { metalness: 0.8, roughness: 0.25 })] },
  shower: { name: 'Душевая', size: [0.9, 0.9], make: () => [box(0.9, 0.06, 0.9, 0, 0, 0, C.snow, 0.02), box(0.012, 1.95, 0.88, 0.44, 0.06, 0, '#bfe3ee', 0.004, { transparent: true, opacity: 0.35, roughness: 0.05 }), box(0.88, 1.95, 0.012, 0, 0.06, 0.44, '#bfe3ee', 0.004, { transparent: true, opacity: 0.35, roughness: 0.05 }), cyl(0.012, 1.1, -0.36, 1.0, -0.36, C.steel, 0.012, { metalness: 0.8, roughness: 0.25 }), cyl(0.11, 0.015, -0.25, 2.08, -0.25, C.steel, 0.11, { metalness: 0.8, roughness: 0.25 })] },
  bench: { name: 'Банкетка', size: [0.95, 0.36], make: () => [...legs(0.9, 0.32, 0.38, C.oak, 0.035), box(0.92, 0.02, 0.32, 0, 0.14, 0, C.oak, 0.006), box(0.95, 0.09, 0.36, 0, 0.38, 0, C.mustard, 0.035), box(0.24, 0.09, 0.1, -0.2, 0.16, 0, C.dark, 0.03), box(0.24, 0.09, 0.1, 0.15, 0.16, 0, C.clay, 0.03)] },
  rug: { name: 'Ковёр', size: [2.2, 1.5], flat: true, make: () => [box(2.2, 0.012, 1.5, 0, 0.004, 0, '#e8e2d2', 0.004, { roughness: 1 }), box(2.0, 0.004, 1.3, 0, 0.015, 0, '#8fb9c8', 0.001, { roughness: 1 }), box(1.9, 0.004, 1.2, 0, 0.018, 0, '#efe9dc', 0.001, { roughness: 1 })] },
  plant: { name: 'Растение', size: [0.5, 0.5], make: () => { const L = Array.from({ length: 13 }, (_, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), mat(i % 3 ? C.leaf : C.leaf2)), a = i * 2.4, r = 0.05 + (i % 4) * 0.045; m.scale.set(1.25, 0.36, 0.7); m.position.set(Math.cos(a) * r, 0.52 + i * 0.05, Math.sin(a) * r); m.rotation.set(0.35 * Math.sin(a), -a, 0.55); return m; }); return [cyl(0.13, 0.32, 0, 0, 0, C.clay, 0.17), cyl(0.012, 0.75, 0, 0.3, 0, C.walnut), ...L]; } },
};

// картины висят на стене, центр на высоте it.z
for (const [k, A] of Object.entries(ARTS)) CATALOG['art-' + k] = { name: A.name, wall: true, high: A.h, size: [A.w, 0.036], make: () => {
  const f = 0.028, z = 0.034, c = A.frame, p = new THREE.Mesh(new THREE.PlaneGeometry(A.w - f * 2, A.h - f * 2), new THREE.MeshStandardMaterial({ map: artTexture(k), roughness: 0.8 }));
  p.position.z = 0.004;
  return [box(A.w, f, z, 0, A.h / 2 - f, 0, c, 0.004), box(A.w, f, z, 0, -A.h / 2, 0, c, 0.004), box(f, A.h, z, -A.w / 2 + f / 2, -A.h / 2, 0, c, 0.004), box(f, A.h, z, A.w / 2 - f / 2, -A.h / 2, 0, c, 0.004), box(A.w - f, A.h - f, 0.01, 0, -A.h / 2 + f / 2, -0.01, C.white, 0.002), p];
} };

export function itemSize(it) {
  const k = it.s || 1, [w, d] = [CATALOG[it.type].size[0] * k, CATALOG[it.type].size[1]];
  return it.r % 2 ? [d / 2, w / 2] : [w / 2, d / 2];
}
export function makeItem(type) {
  const g = new THREE.Group();
  g.add(...CATALOG[type].make());
  g.traverse((o) => { if (o.isMesh) { o.castShadow = !CATALOG[type].flat && !o.material.transparent; o.receiveShadow = true; } });
  return g;
}
