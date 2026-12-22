// Интерфейс: выбор и перетаскивание, размеры на модели, панель свойств, история, сохранение.
import * as M from './model.js';
import { createScene, FLOORS } from './scene.js';
import { WALLTEX } from './textures.js';
import { icon } from './icons.js';
import { CATALOG, itemSize } from './items.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (v, d = 2) => v.toFixed(d).replace('.', ',');
const parse = (s) => { const v = parseFloat(String(s).replace(',', '.').replace(/[^\d.-]/g, '')); return Number.isFinite(v) ? v : null; };
const KEY = 'flat-editor-190', PREF = 'flat-editor-190-prefs';
const WALLS = ['#f4f2ec', '#dfe6da', '#d5e1ea', '#bcd9dc', '#f3dcc6', '#e9c9b8', '#f2dc8d', '#7fa3b3', '#5d6d62', '#3d474d'];
const CLOTH = ['#e9e4d8', '#e3b22b', '#7fa3b3', '#3f7f9c', '#c9775a', '#6d7f6c', '#8c6f86', '#4a5459'];
const KIND = { door: 'Дверь', window: 'Окно', glass: 'Балконная дверь', arch: 'Проём без двери' };

let st, F, sel = null, hover = null, tool = 'select', drag = null, ghost = null, draw = null;
let undo = [], redo = [];
const pref = { mode: 'line', step: 5, cut: 2.7, furn: true, names: true, walls: true, view: '3d', cam: null, anchor: { x: 1, y: 1 } };
try { Object.assign(pref, JSON.parse(localStorage.getItem(PREF) || '{}')); } catch {}
const savePref = () => { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch {} };
const anchor = pref.anchor;

const scene = createScene($('gl'));
scene.onWalls = () => refresh();
scene.onCamera = () => { pref.cam = scene.camera(); savePref(); };
$('wait').hidden = true;

/* ---------- состояние ---------- */
const valid = (s) => s && s.nodes && Array.isArray(s.walls) && s.walls.length && Array.isArray(s.ops) && Array.isArray(s.rooms) && Array.isArray(s.items)
  && s.walls.every((w) => s.nodes[w.a] && s.nodes[w.b] && w.t > 0) && s.items.every((i) => CATALOG[i.type]) && s.rooms.every((r) => FLOORS[r.floor] && /^#[0-9a-f]{6}$/i.test(r.wall))
  && s.ops.every((o) => KIND[o.kind] && s.walls.some((w) => w.id === o.wall));
const locked = () => st.locked !== false;
const opts = () => ({ mode: pref.mode, locked: locked(), itemSize });

/** Показать состояние, не записывая его в историю (во время перетаскивания). */
function show(s) { st = s; F = M.syncRooms(st); scene.rebuild(st, F); refresh(); }
function commit(s, keepPanel) {
  const before = JSON.stringify(drag?.base || st);
  M.normalize(s); pictures(s); show(s);
  if (JSON.stringify(st) === before) return;
  undo.push(before); if (undo.length > 120) undo.shift(); redo = [];
  store(); if (!keepPanel) panel(); buttons();
}
/** После правок картины снова прижимаем к стенам; без стены картина снимается. */
function pictures(s) {
  const f = M.faces(s);
  s.items = s.items.filter((i) => !CATALOG[i.type].wall || M.snapPicture(s, f, i, itemSize({ ...i, r: 0 })[0], 0.3));
}
function edit(fn) { const s = M.clone(st), r = fn(s); if (r === false) return false; commit(s); return true; }
function jump(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(st)); show(JSON.parse(from.pop())); store(); panel(); buttons();
}
function buttons() {
  $('undo').disabled = !undo.length; $('redo').disabled = !redo.length;
}
const exists = (e) => !e || (e.type === 'wall' ? M.wallById(st, e.id) : e.type === 'op' ? M.opById(st, e.id) : e.type === 'room' ? M.roomById(st, e.id) : st.items.find((i) => i.id === e.id));
function select(e, quiet) { sel = e ? { type: e.type, id: e.id } : null; refresh(); if (!quiet) panel(); }

let tipT;
function tip(text, ms = 3600) { $('tip').textContent = text; $('tip').classList.add('show'); clearTimeout(tipT); if (ms) tipT = setTimeout(() => $('tip').classList.remove('show'), ms); }
const LOCK = 'Наружные стены закреплены. Чтобы двигать их, снимите выделение и уберите галку в панели «Планировка».';

/* ---------- размеры выбранного объекта ---------- */
function rayRoom(f, x, y, dx, dy, skip) {
  let best = null;
  for (const e of [f, ...f.holes]) e.pts.forEach((a, i) => {
    const b = e.pts[(i + 1) % e.pts.length], ex = b[0] - a[0], ey = b[1] - a[1], c = dx * ey - dy * ex;
    if (Math.abs(c) < 1e-6) return;
    const t = ((a[0] - x) * ey - (a[1] - y) * ex) / c, u = ((a[0] - x) * dy - (a[1] - y) * dx) / c;
    if (t > skip && u >= -1e-6 && u <= 1 + 1e-6 && (best === null || t < best)) best = t;
  });
  return best;
}
function dimensions() {
  if (!sel || scene.view === 'walk') return [];
  const out = [];
  if (sel.type === 'room') {
    const r = M.roomById(st, sel.id), f = F.rooms.find((q) => q.room === r); if (!f) return [];
    const [x0, y0, x1, y1] = r.box, y = y1 - 0.24, x = x0 + 0.24;
    out.push({ a: [x0, y], b: [x1, y], v: x1 - x0, label: 'Ширина комнаты, м', set: (v) => size('x', v) });
    out.push({ a: [x, y0], b: [x, y1], v: y1 - y0, label: 'Длина комнаты, м', set: (v) => size('y', v) });
  }
  if (sel.type === 'wall') {
    const w = M.wallById(st, sel.id); if (!w) return [];
    const g = M.wallGeo(st, w), n = M.normalOf(st, w);
    let s = g.len / 2; const o = st.ops.find((q) => q.wall === w.id && Math.abs(q.pos - s) < q.w / 2);
    if (o) s = o.pos - o.w / 2 > g.len - o.pos - o.w / 2 ? (o.pos - o.w / 2) / 2 : (g.len + o.pos + o.w / 2) / 2;
    for (const k of [-1, 1]) {
      const p = [g.a[0] + g.ux * s + (n[0] * k * w.t) / 2, g.a[1] + g.uy * s + (n[1] * k * w.t) / 2];
      const f = F.rooms.find((q) => M.inside(q.pts, p[0] + n[0] * k * 0.02, p[1] + n[1] * k * 0.02)); if (!f) continue;
      const d = rayRoom(f, p[0], p[1], n[0] * k, n[1] * k, 0.01); if (!d) continue;
      out.push({ a: p, b: [p[0] + n[0] * k * d, p[1] + n[1] * k * d], v: d, label: 'Расстояние до противоположной стены, м', set: (v) => pushWall(w.id, (d - v) * k) });
    }
  }
  if (sel.type === 'op') {
    const o = M.opById(st, sel.id); if (!o) return [];
    const w = M.wallById(st, o.wall), g = M.wallGeo(st, w), [lo, hi] = M.wallRange(st, w);
    const k = [1, -1].find((q) => { const c = M.opCenter(st, o), d = q * (w.t / 2 + 0.2); return F.rooms.some((f) => M.inside(f.pts, c[0] - g.uy * d, c[1] + g.ux * d)); }) || 1;
    const P = (s) => [g.a[0] + g.ux * s - g.uy * k * (w.t / 2 + 0.42), g.a[1] + g.uy * s + g.ux * k * (w.t / 2 + 0.42)];
    const L = o.pos - o.w / 2, R = o.pos + o.w / 2;
    if (L - lo > 0.02) out.push({ a: P(lo), b: P(L), v: L - lo, label: 'Отступ от угла, м', set: (v) => slide(o.id, lo + v + o.w / 2) });
    if (hi - R > 0.02) out.push({ a: P(R), b: P(hi), v: hi - R, label: 'Отступ от угла, м', set: (v) => slide(o.id, hi - v - o.w / 2) });
  }
  return out;
}
function size(axis, v) {
  if (!(v > 0.2 && v < 30)) return refresh();
  const r = M.resizeRoom(st, sel.id, axis, v, anchor[axis], opts());
  finish(r);
}
function finish(r) {
  if (r.locked) { tip(LOCK); refresh(); return; }
  commit(r.st);
  if (r.clamped) tip('Дальше мешает соседняя стена, дверь или окно. Поставил максимум.');
}
function pushWall(id, d) { finish(M.moveWalls(st, [id], d, opts())); }
const opLocked = (o) => locked() && M.wallById(st, o.wall)?.ext;
function slide(id, pos) {
  if (opLocked(M.opById(st, id))) { tip(LOCK); return refresh(); }
  edit((s) => { const o = M.opById(s, id), p = M.freeSpot(s, M.wallById(s, o.wall), pos, o.w, o.id); if (p === null) return false; o.pos = p; }); refresh();
}

/* ---------- слой подписей поверх сцены ---------- */
let dims = [];
function refresh() {
  if (!exists(sel)) { sel = null; }
  if (!exists(hover)) hover = null;
  dims = tool === 'select' ? dimensions() : [];
  scene.overlay({ sel: scene.view === 'walk' ? null : sel, hover, dims, ghost });
}
scene.onRender = () => {
  markMe();
  const L = $('labels'), walk = scene.view === 'walk';
  const list = pref.names && !walk ? st.rooms.map((r) => ({ x: r.x, y: r.y, n: r.name, a: r.area, on: sel?.id === r.id })) : [];
  if (list.length && scene.balcony) list.push({ x: scene.balcony[0], y: scene.balcony[1], n: 'Балкон', a: 3.2 });
  while (L.children.length > list.length) L.lastChild.remove();
  while (L.children.length < list.length) { const d = document.createElement('div'); d.append(document.createTextNode(''), document.createElement('span')); L.append(d); }
  list.forEach((r, i) => {
    const e = L.children[i], p = scene.project(r.x, r.y, scene.view === '3d' && pref.walls ? scene.cutNow() * 0.9 : 0.02);
    if (e.firstChild.data !== r.n) e.firstChild.data = r.n;
    const t = num(r.a) + ' м²'; if (e.lastChild.textContent !== t) e.lastChild.textContent = t;
    e.className = r.on ? 'on' : ''; e.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%)`;
  });
  // подпись комнаты уступает место размерному полю
  const spots = dims.map((d) => scene.project((d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2, 0.03));
  list.forEach((r, i) => { const p = scene.project(r.x, r.y, scene.view === '3d' && pref.walls ? scene.cutNow() * 0.9 : 0.02); L.children[i].style.visibility = spots.some((q) => Math.abs(q.x - p.x) < 78 && Math.abs(q.y - p.y) < 36) ? 'hidden' : ''; });
  const D = $('dims');
  while (D.children.length > dims.length) D.lastChild.remove();
  while (D.children.length < dims.length) {
    const e = document.createElement('input'); e.inputMode = 'decimal'; e.autocomplete = 'off'; e.id = 'dim' + D.children.length;
    e.onfocus = () => e.select();
    e.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') e.blur(); if (ev.key === 'Escape') { e.value = e.dataset.v; e.blur(); } };
    e.onblur = () => { const v = parse(e.value), d = dims[+e.id.slice(3)]; if (d && e.value !== e.dataset.v && v !== null) d.set(v); scene.invalidate(); };
    D.append(e);
  }
  dims.forEach((d, i) => {
    const e = D.children[i], p = scene.project((d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2, 0.03);
    e.setAttribute('aria-label', d.label);
    if (document.activeElement !== e) e.value = e.dataset.v = num(d.v);
    if (sel?.type === 'op') { // отодвигаем поле от ручки вдоль стены
      const o = M.opById(st, sel.id), g = M.wallGeo(st, M.wallById(st, o.wall)), c = M.opCenter(st, o);
      const s0 = d.a[0] * g.ux + d.a[1] * g.uy, c0 = c[0] * g.ux + c[1] * g.uy, sg = s0 < c0 ? -1 : 1, m = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], dm = Math.abs(m[0] * g.ux + m[1] * g.uy - c0);
      const z = scene.project(m[0] - g.ux * sg * dm, m[1] - g.uy * sg * dm, 0.03), vx = p.x - z.x, vy = p.y - z.y, L = Math.hypot(vx, vy) || 1, need = (Math.abs(vx) / L) * 38 + (Math.abs(vy) / L) * 21;
      if (L < need) { p.x = z.x + (vx / L) * need; p.y = z.y + (vy / L) * need; }
    }
    e.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%)`;
  });
  grip();
};
function grip() {
  const G = $('grip'); let p = null, dir = null;
  if (sel && tool === 'select' && scene.view !== 'walk') {
    const h = scene.cutNow();
    if (sel.type === 'wall') {
      const w = M.wallById(st, sel.id);
      if (w && !(w.ext && locked())) { const g = M.wallGeo(st, w), n = M.normalOf(st, w), c = [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2]; p = scene.project(c[0], c[1], h); dir = scene.project(c[0] + n[0] * 0.5, c[1] + n[1] * 0.5, h); }
    } else if (sel.type === 'op') {
      const o = M.opById(st, sel.id);
      if (o && !opLocked(o)) { const c = M.opCenter(st, o), g = M.wallGeo(st, M.wallById(st, o.wall)), y = Math.min(h, o.h) + 0.05; p = scene.project(c[0], c[1], y); dir = scene.project(c[0] + g.ux * 0.5, c[1] + g.uy * 0.5, y); }
    }
  }
  G.hidden = !p; if (!p) return;
  G.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%) rotate(${Math.atan2(dir.y - p.y, dir.x - p.x)}rad)`;
}

/* ---------- указатель ---------- */
const stage = $('stage'), cv = $('gl');
const snap = (v) => { const k = pref.step / 100; return Math.round(v / k) * k; };
/** На плане стены тонкие, поэтому ловим их с запасом в несколько пикселей. */
function pickAt(e) {
  const h = scene.pick(e.clientX, e.clientY);
  if (scene.view !== 'plan' || h?.type === 'op' || h?.type === 'wall' || (h && h.id === sel?.id)) return h;
  const p = scene.planPoint(e.clientX, e.clientY); if (!p) return h;
  const a = scene.project(p[0], p[1]), b = scene.project(p[0] + 1, p[1]), k = 1 / Math.abs(b.x - a.x);
  const n = M.nearestWall(st, p[0], p[1], (e.pointerType === 'touch' ? 12 : 5) * k);
  if (!n) return h;
  const o = st.ops.find((q) => q.wall === n.w.id && Math.abs(q.pos - n.s) < q.w / 2);
  return { type: o ? 'op' : 'wall', id: o ? o.id : n.w.id, p: { x: p[0], y: 0, z: p[1] } };
}
function startDrag(e, hit) {
  const o = hit.type === 'op' ? M.opById(st, hit.id) : null, w = hit.type === 'wall' ? M.wallById(st, hit.id) : null;
  if ((o && opLocked(o)) || (w && w.ext && locked())) { select(hit); tip(LOCK); return false; }
  const y = hit.p ? hit.p.y : hit.type === 'item' ? 0 : scene.cutNow(), p = scene.planPoint(e.clientX, e.clientY, y); if (!p) return false;
  drag = { hit, base: M.clone(st), p, y, moved: false, sx: e.clientX, sy: e.clientY };
  if (o) { const c = M.opCenter(st, o); drag.off = [c[0] - p[0], c[1] - p[1]]; }
  scene.lock(true); return true;
}
function moveDrag(e) {
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
  if (!drag.moved) { drag.moved = true; if (sel?.id !== drag.hit.id) select(drag.hit); }
  const q = scene.planPoint(e.clientX, e.clientY, drag.y); if (!q) return;
  const { base, hit, p } = drag;
  if (hit.type === 'wall') {
    const w = M.wallById(base, hit.id), n = M.normalOf(base, w), g = M.wallGeo(base, w), c0 = g.a[0] * n[0] + g.a[1] * n[1];
    let d = snap((q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1]);
    if (!e.shiftKey) for (const v of base.walls) { // прилипание к осям других стен
      const h = M.wallGeo(base, v); if (Math.abs(h.ux * g.uy - h.uy * g.ux) > 1e-3) continue;
      const k = h.a[0] * n[0] + h.a[1] * n[1] - c0; if (Math.abs(k) > 0.02 && Math.abs(k - d) < 0.06) { d = k; break; }
    }
    if (drag.d === d) return; drag.d = d;
    const r = M.moveWalls(base, [hit.id], d, opts()); show(r.st); live();
  } else if (hit.type === 'op') {
    const s = M.clone(base), o = M.opById(s, hit.id), x = q[0] + drag.off[0], y = q[1] + drag.off[1];
    const near = M.nearestWall(s, x, y, 0.9, (w) => !(w.ext && locked()) && M.freeSpot(s, w, 0, o.w, o.id) !== null);
    if (!near) return;
    const w = near.w, [lo] = M.wallRange(s, w), pos = lo + o.w / 2 + snap(near.s - lo - o.w / 2), old = M.wallById(base, M.opById(base, o.id).wall);
    if (w.id !== old.id) { // сохраняем, в какую сторону открывается
      const a = M.wallGeo(s, old), b = M.wallGeo(s, w); if (a.ux * b.ux + a.uy * b.uy < -0.5) { o.side = -o.side; o.hinge = 1 - o.hinge; }
    }
    o.wall = w.id; o.pos = M.freeSpot(s, w, pos, o.w, o.id); show(s); live();
  } else if (hit.type === 'item') {
    const s = M.clone(base), i = s.items.find((k) => k.id === hit.id);
    i.x += q[0] - p[0]; i.y += q[1] - p[1];
    if (CATALOG[i.type].wall) { M.snapPicture(s, M.faces(s), i, itemSize({ ...i, r: 0 })[0], 3); return show(s); }
    const f = F.rooms.find((k) => M.inside(k.pts, i.x, i.y)), [hx, hy] = itemSize(i);
    if (f && !e.shiftKey) { // прижимаем к стенам
      const T = 0.13, L = rayRoom(f, i.x, i.y, -1, 0, 0), R = rayRoom(f, i.x, i.y, 1, 0, 0), U = rayRoom(f, i.x, i.y, 0, -1, 0), D = rayRoom(f, i.x, i.y, 0, 1, 0);
      if (L !== null && L - hx < T) i.x += hx - L + 0.015; else if (R !== null && R - hx < T) i.x -= hx - R + 0.015;
      if (U !== null && U - hy < T) i.y += hy - U + 0.015; else if (D !== null && D - hy < T) i.y -= hy - D + 0.015;
    }
    show(s);
  }
}
let liveT; const live = () => { clearTimeout(liveT); liveT = setTimeout(() => drag && panel(), 60); };
function endDrag() {
  const d = drag; if (!d) return; scene.lock(false);
  if (d.moved) commit(M.clone(st)); else if (d.click) select(d.hit);
  drag = null; refresh(); panel();
}

$('grip').addEventListener('pointerdown', (e) => { if (!sel) return; e.preventDefault(); if (startDrag(e, { ...sel })) $('grip').setPointerCapture(e.pointerId); });
$('grip').addEventListener('pointermove', (e) => drag && moveDrag(e));
for (const t of ['pointerup', 'pointercancel']) $('grip').addEventListener(t, endDrag);

let down = null;
stage.addEventListener('pointerdown', (e) => {
  if (e.target !== cv || e.button) return;
  document.activeElement?.blur?.();
  down = { x: e.clientX, y: e.clientY };
  if (scene.view === 'walk') { down.yaw = scene.walk.yaw; down.pitch = scene.walk.pitch; cv.setPointerCapture(e.pointerId); return; }
  if (tool === 'wall') { const p = wallPoint(e); if (!p) return; scene.lock(true); if (!draw) draw = { a: p, b: p, fresh: true }; else { draw.b = ortho(draw.a, p, e); draw.fresh = false; } cv.setPointerCapture(e.pointerId); return; }
  if (tool !== 'select') return;
  const h = pickAt(e);
  const direct = h && h.type !== 'room' && (scene.view === 'plan' || sel?.id === h.id);
  if (direct && startDrag(e, h)) { drag.click = true; cv.setPointerCapture(e.pointerId); }
}, true);
stage.addEventListener('pointermove', (e) => {
  if (drag && e.target === cv) return moveDrag(e);
  if (e.target !== cv) return;
  if (scene.view === 'walk') { if (down) { scene.walk.yaw = down.yaw + (e.clientX - down.x) * 0.0045; scene.walk.pitch = Math.max(-1.2, Math.min(1.2, down.pitch + (e.clientY - down.y) * 0.004)); scene.invalidate(); } return; }
  if (tool === 'wall') {
    const p = wallPoint(e); if (!p) return;
    if (draw) { draw.b = ortho(draw.a, p, e); const L = Math.hypot(draw.b[0] - draw.a[0], draw.b[1] - draw.a[1]); tip(`Длина ${num(L)} м`, 0); ghost = { wall: [draw.a, draw.b], dot: draw.b }; } else ghost = { dot: p };
    return refresh();
  }
  if (['door', 'window', 'arch'].includes(tool)) { ghost = opGhost(e); return refresh(); }
  if (e.buttons || e.pointerType === 'touch') return;
  const h = pickAt(e), id = h?.id;
  cv.style.cursor = !h ? 'default' : h.type === 'room' ? 'pointer' : scene.view === 'plan' || sel?.id === id ? 'move' : 'pointer';
  if (id !== hover?.id) { hover = h; refresh(); }
});
stage.addEventListener('pointerup', (e) => {
  if (e.target !== cv) { down = null; return; }
  const click = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5; down = null;
  if (drag) return endDrag();
  if (scene.view === 'walk') { if (click) { const h = scene.pick(e.clientX, e.clientY); if (h && (h.type === 'room' || h.p.y < 0.1)) goal = [h.p.x, h.p.z]; } return; }
  if (tool === 'wall') {
    if (!draw) return;
    const L = Math.hypot(draw.b[0] - draw.a[0], draw.b[1] - draw.a[1]);
    if (L < 0.25) { if (!draw.fresh) draw = null; else draw.fresh = false; if (!draw) scene.lock(false); return; }
    const { a, b } = draw; draw = null; ghost = null; scene.lock(false);
    const known = new Set(st.walls.map((w) => w.id)); let id;
    edit((s) => { id = M.addWall(s, a, b); });
    setTool('select'); const w = M.wallById(st, id) || st.walls.find((q) => !known.has(q.id)); if (w) select({ type: 'wall', id: w.id });
    return tip('Стена добавлена');
  }
  if (!click) return;
  if (['door', 'window', 'arch'].includes(tool)) {
    const g = opGhost(e); if (!g) return tip('Нажмите на стену, где хватает места для проёма');
    let id; edit((s) => { const o = M.addOpening(s, g.op.wall, g.op.pos, tool); if (!o) return false; id = o.id; });
    ghost = null; setTool('select'); if (id) select({ type: 'op', id }); return;
  }
  select(pickAt(e));
});
stage.addEventListener('pointercancel', () => { down = null; if (drag) endDrag(); if (draw) { draw = null; ghost = null; scene.lock(false); refresh(); } });

function wallPoint(e) {
  const p = scene.planPoint(e.clientX, e.clientY, 0); if (!p) return null;
  const n = M.nearestWall(st, p[0], p[1], 0.18);
  if (n) { const g = M.wallGeo(st, n.w), s = Math.max(0, Math.min(g.len, snap(n.s))); return [g.a[0] + g.ux * s, g.a[1] + g.uy * s]; }
  return [snap(p[0]), snap(p[1])];
}
function ortho(a, p, e) {
  if (e.shiftKey) return p;
  const q = Math.abs(p[0] - a[0]) > Math.abs(p[1] - a[1]) ? [p[0], a[1]] : [a[0], p[1]], n = M.nearestWall(st, q[0], q[1], 0.18);
  if (n) { // доводим точно до оси найденной стены
    const g = M.wallGeo(st, n.w), h = q[1] === a[1];
    if (h && Math.abs(g.uy) > 0.01) q[0] = g.a[0] + ((q[1] - g.a[1]) / g.uy) * g.ux; else if (!h && Math.abs(g.ux) > 0.01) q[1] = g.a[1] + ((q[0] - g.a[0]) / g.ux) * g.uy;
  }
  return q;
}
function opGhost(e) {
  const h = pickAt(e), d = M.OP_DEFAULTS[tool]; let w, s;
  if (h?.type === 'wall') { w = M.wallById(st, h.id); const g = M.wallGeo(st, w); s = (h.p.x - g.a[0]) * g.ux + (h.p.z - g.a[1]) * g.uy; }
  else { const p = scene.planPoint(e.clientX, e.clientY); const n = p && M.nearestWall(st, p[0], p[1], 0.3); if (!n) return null; w = n.w; s = n.s; }
  if (w.ext && locked()) return null;
  const c = M.clone(st), o = M.addOpening(c, w.id, s, tool);
  return o ? { op: { ...d, ...o } } : null;
}

/* ---------- прогулка ---------- */
const keys = new Set(); let goal = null, last = performance.now();
function canStep(x, y, nx, ny) {
  for (const w of st.walls) {
    const g = M.wallGeo(st, w), r = M.distSeg(nx, ny, g.a, g.b); if (r.d > w.t / 2 + 0.16) continue;
    if (r.d >= M.distSeg(x, y, g.a, g.b).d) continue;
    if (!st.ops.some((o) => o.wall === w.id && o.sill === 0 && Math.abs(o.pos - r.s) < o.w / 2 - 0.1)) return false;
  }
  return F.rooms.some((f) => M.inside(f.axis, nx, ny));
}
scene.onFrame = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (scene.view !== 'walk') return;
  const w = scene.walk; let f = 0, s = 0, v = 1.9 * dt;
  if (keys.has('KeyW') || keys.has('ArrowUp')) f++; if (keys.has('KeyS') || keys.has('ArrowDown')) f--;
  if (keys.has('KeyD')) s++; if (keys.has('KeyA')) s--;
  if (keys.has('ArrowLeft')) w.yaw += 1.8 * dt; if (keys.has('ArrowRight')) w.yaw -= 1.8 * dt;
  let dx = -Math.sin(w.yaw) * f + Math.cos(w.yaw) * s, dy = -Math.cos(w.yaw) * f - Math.sin(w.yaw) * s;
  if (f || s) goal = null; else if (goal) { dx = goal[0] - w.x; dy = goal[1] - w.y; if (Math.hypot(dx, dy) < 0.06) { goal = null; dx = dy = 0; } }
  const L = Math.hypot(dx, dy);
  if (L) {
    dx = (dx / L) * v; dy = (dy / L) * v;
    if (canStep(w.x, w.y, w.x + dx, w.y + dy)) { w.x += dx; w.y += dy; } else if (Math.abs(dx) > 1e-4 && canStep(w.x, w.y, w.x + dx, w.y)) w.x += dx; else if (Math.abs(dy) > 1e-4 && canStep(w.x, w.y, w.x, w.y + dy)) w.y += dy; else goal = null;
  }
  if (L || keys.size) scene.invalidate();
};

/* ---------- панель свойств ---------- */
const field = (id, label, value, attrs = '') => `<label class="f"><span>${label}</span><input id="${id}" value="${esc(value)}" inputmode="decimal" autocomplete="off" ${attrs}></label>`;
const seg = (name, list, cur, off = {}) => `<div class="pick" role="group">${list.map(([v, t]) => `<button data-seg="${name}" data-v="${v}" aria-pressed="${String(v) === String(cur)}" ${off[v] ? 'disabled' : ''}>${t}</button>`).join('')}</div>`;
const modeSeg = () => `<h3>Как двигать стены</h3>${seg('mode', [['line', 'Всю линию'], ['part', 'Только участок']], pref.mode)}`;
const back = `<button class="back" data-do="none">${icon('back')}Назад</button>`;

function panel() {
  const P = $('panel'), top = P.dataset.k === (sel?.id || tool) ? P.scrollTop : 0;
  if (P.contains(document.activeElement) && drag) return;
  P.dataset.k = sel?.id || tool;
  P.innerHTML = `<i class="bar"></i><button class="x" data-do="hide" aria-label="Закрыть">${icon('close')}</button>` + (scene.view === 'walk' ? walkPanel() : tool === 'item' ? catalog() : !sel ? overview() : sel.type === 'room' ? roomPanel() : sel.type === 'wall' ? wallPanel() : sel.type === 'op' ? opPanel() : itemPanel());
  for (const b of P.querySelectorAll('.act')) { // соседние кнопки собираем в ряд
    if (b.previousElementSibling?.classList.contains('acts')) b.previousElementSibling.append(b); else { const g = document.createElement('div'); g.className = 'acts'; b.before(g); g.append(b); }
  }
  P.scrollTop = top; markMe();
  const key = scene.view === 'walk' ? 'walk' : tool === 'item' ? 'item' : sel ? sel.type + sel.id : '';
  if (key !== toastKey) { toastKey = key; toast(!!key); }
}
/* На телефоне панель — всплывающая карточка: появляется, когда что-то выбрано, и закрывается крестиком. */
let toastKey = '';
const small = matchMedia('(max-width:820px)'), side = () => scene.setInset(small.matches ? 0 : $('panel').offsetWidth + 24);
small.addEventListener('change', side); matchMedia('(max-width:1000px)').addEventListener('change', side);
function toast(on) {
  document.body.classList.toggle('toast', on);
  $('more').innerHTML = scene.view === 'walk' ? icon('plan') : icon('tune'); $('more').setAttribute('aria-label', scene.view === 'walk' ? 'Показать карту' : 'Настройки планировки');
}
function closeToast() { if (tool === 'item') setTool('select'); if (sel) select(null); toast(false); }
$('more').onclick = () => toast(true);
{ // смахивание карточки вниз
  const P = $('panel'); let s = null;
  P.addEventListener('touchstart', (e) => { s = small.matches && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp, on: false, d: 0 } : null; }, { passive: true });
  P.addEventListener('touchmove', (e) => {
    if (!s) return; const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y;
    if (!s.on) { if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return; if (P.scrollTop > 0 || dy < Math.abs(dx)) { s = null; return; } s.on = true; P.style.transition = 'none'; }
    if (e.cancelable) e.preventDefault(); s.d = Math.max(0, dy); P.style.transform = `translateY(${s.d}px)`;
  }, { passive: false });
  const end = (e) => {
    if (!s?.on) { s = null; return; } const hide = e.type === 'touchend' && (s.d > 80 || (s.d > 24 && s.d / (e.timeStamp - s.t) > 0.5)); s = null;
    P.style.transition = ''; P.offsetHeight; P.style.transform = ''; if (hide) closeToast();
  };
  P.addEventListener('touchend', end); P.addEventListener('touchcancel', end);
}
for (const t of ['gl', 'grip']) $(t).addEventListener('pointerdown', () => document.body.classList.add('moving'));
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => document.body.classList.remove('moving'));
const walkPanel = () => `<h2>Прогулка</h2>${miniMap()}<p id="here"></p>
  <p class="how">Нажмите на комнату на карте, чтобы перейти в неё. Тяните изображение, чтобы осмотреться, нажмите на пол, чтобы подойти. С клавиатуры: WASD или стрелки, Esc возвращает в 3D.</p>`;
/** Мини-карта прогулки: комнаты, проёмы и метка с направлением взгляда. */
const MK = 36;
function miniMap() {
  const all = F.outer.flatMap((f) => f.pts), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), pt = (p) => `${((p[0] - x0) * MK).toFixed(1)},${((p[1] - y0) * MK).toFixed(1)}`;
  const w = (Math.max(...xs) - x0) * MK, h = (Math.max(...ys) - y0) * MK, poly = (f) => `<polygon points="${f.pts.map(pt).join(' ')}"/>`;
  const rooms = F.rooms.map((f) => {
    const q = f.room, name = q.name.split(' '), across = (y) => Math.min(rayRoom(f, q.x, y, 1, 0, 0.01) || 0, rayRoom(f, q.x, y, -1, 0, 0.01) || 0) * 2 * MK, wide = Math.min(across(q.y - 0.2), across(q.y), across(q.y + 0.2)) - 3;
    const len = (s, k) => s.length * k, one = [name.join(' ')], [lines, fs] = [[one, 13], [name, 13], [one, 12], [name, 12]].find(([l, k]) => l.every((s) => len(s, k * 0.62) < wide)) || [[], 0], [cx, cy] = pt([q.x, q.y]).split(',').map(Number);
    return `<g class="mr" data-go="${q.id}" role="button" tabindex="0" aria-label="${esc(q.name)}, ${num(q.area)} м²" style="--c:${FLOORS[q.floor].css}"><title>${esc(q.name)}, ${num(q.area)} м²</title>${poly(f)}${lines.map((s, i) => `<text font-size="${fs}" x="${cx}" y="${cy + 4 + (i - (lines.length - 1) / 2) * 15}">${esc(s)}</text>`).join('')}</g>`;
  }).join('');
  const ops = st.ops.map((o) => {
    const wl = M.wallById(st, o.wall), g = M.wallGeo(st, wl), at = (s) => [g.a[0] + g.ux * s, g.a[1] + g.uy * s], [a1, a2] = [pt(at(o.pos - o.w / 2)).split(','), pt(at(o.pos + o.w / 2)).split(',')], win = o.sill > 0 || o.kind === 'glass';
    return `<line class="${win ? 'mw' : 'md'}" x1="${a1[0]}" y1="${a1[1]}" x2="${a2[0]}" y2="${a2[1]}" stroke-width="${win ? 3 : (wl.t * MK + 1).toFixed(1)}"/>`;
  }).join('');
  mapAt = { x0, y0 };
  return `<svg id="map" viewBox="-4 -4 ${(w + 8).toFixed(1)} ${(h + 8).toFixed(1)}" role="group" aria-label="Мини-карта квартиры"><g class="mo">${F.outer.map(poly).join('')}</g>${rooms}${ops}<g id="me"><path d="M0 0L-19 -36A41 41 0 0 1 19 -36Z"/><circle r="7"/></g></svg>`;
}
let mapAt = null;
function markMe() {
  const me = $('me'); if (!me || scene.view !== 'walk') return;
  const w = scene.walk, f = F.rooms.find((q) => M.inside(q.axis, w.x, w.y));
  me.setAttribute('transform', `translate(${((w.x - mapAt.x0) * MK).toFixed(1)} ${((w.y - mapAt.y0) * MK).toFixed(1)}) rotate(${((-w.yaw * 180) / Math.PI).toFixed(1)})`);
  const t = f ? `Вы здесь: ${f.room.name}, ${num(f.room.area)} м²` : ''; if ($('here').textContent !== t) $('here').textContent = t;
  document.querySelectorAll('.mr').forEach((g) => g.classList.toggle('on', g.dataset.go === f?.room.id));
}
function overview() {
  return `<h2>Планировка</h2><p class="big">${num(st.rooms.reduce((s, r) => s + r.area, 0))} <small>м² без балкона</small></p><p>Нажмите на комнату, чтобы задать её размеры и отделку. Стены, двери и мебель можно тянуть прямо на модели.</p>
  ${modeSeg()}
  <label class="chk"><input type="checkbox" id="lock" ${locked() ? 'checked' : ''}>Наружные стены закреплены</label>
  <h3>Шаг перемещения</h3>${seg('step', [[1, '1 см'], [5, '5 см'], [10, '10 см']], pref.step)}
  <h3>Проект</h3><button class="act" data-do="png">${icon('image')}Сохранить картинку</button><button class="act" data-do="json">${icon('save')}Сохранить в файл</button>
  <button class="act" data-do="open">${icon('open')}Открыть из файла</button><button class="act del" data-do="reset">${icon('reset')}Вернуть исходный план</button><input type="file" id="file" accept=".json,application/json" hidden>`;
}
function roomPanel() {
  const r = M.roomById(st, sel.id), [x0, y0, x1, y1] = r.box, w = x1 - x0, h = y1 - y0, rect = Math.abs(w * h - r.area) < 0.03;
  const off = (axis, s) => locked() && M.sideWalls(st, r.id, axis, s).some((id) => M.wallById(st, id).ext);
  const ox = { '-1': off('x', -1), 1: off('x', 1) }, oy = { '-1': off('y', -1), 1: off('y', 1) };
  if (ox[anchor.x] && !ox[-anchor.x]) anchor.x = -anchor.x; if (oy[anchor.y] && !oy[-anchor.y]) anchor.y = -anchor.y;
  const d = r.plan ? r.area - r.plan : 0;
  return `${back}<label class="f"><span>Название</span><input id="rname" value="${esc(r.name)}" maxlength="40"></label>
  <p class="big">${num(r.area)} <small>м²</small></p><p>${r.plan ? `На плане ${num(r.plan)} м²${Math.abs(d) >= 0.045 ? `, сейчас на ${num(Math.abs(d))} ${d > 0 ? 'больше' : 'меньше'}` : ''}` : 'Новая комната'}</p>
  <div class="grid">${field('rw', rect ? 'Ширина, м' : 'Ширина по краям, м', num(w))}${field('rh', rect ? 'Длина, м' : 'Длина по краям, м', num(h))}</div>
  ${field('ra', 'Площадь, м² (меняет длину)', num(r.area))}
  <h3>Ширину менять стеной</h3>${seg('ax', [[-1, 'Левой'], [1, 'Правой']], ox[anchor.x] ? 0 : anchor.x, ox)}
  <h3>Длину менять стеной</h3>${seg('ay', [[-1, 'Верхней'], [1, 'Нижней']], oy[anchor.y] ? 0 : anchor.y, oy)}
  ${modeSeg()}
  <h3>Пол</h3><div class="sw">${Object.entries(FLOORS).map(([k, f]) => `<button data-floor="${k}" title="${f.name}" aria-label="${f.name}" aria-pressed="${r.floor === k}" style="background:${f.css}"></button>`).join('')}</div>
  <h3>Отделка стен</h3><div class="pick wrap">${Object.entries(WALLTEX).map(([k, t]) => `<button data-tex="${k}" aria-pressed="${(r.tex || 'paint') === k}">${t.name}</button>`).join('')}</div><h3>Цвет стен</h3><div class="sw">${WALLS.map((c) => `<button data-paint="${c}" aria-label="Цвет стен ${c}" aria-pressed="${r.wall === c}" style="background:${c}"></button>`).join('')}</div>`;
}
function wallPanel() {
  const w = M.wallById(st, sel.id), g = M.wallGeo(st, w), lock = w.ext && locked(), free = M.freeEnd(st, w), vert = Math.abs(g.ux) < 0.01;
  return `${back}<h2>${w.ext ? 'Наружная стена' : 'Перегородка'}</h2><p>${lock ? LOCK : 'Тяните за круглую ручку или впишите расстояние в жёлтое поле на модели.'}</p>
  <div class="grid">${field('wl', 'Длина в чистоте, м', num(M.wallRange(st, w)[1] - M.wallRange(st, w)[0]), free && !lock ? '' : 'disabled title="Длину задают соседние стены"')}${field('wt', 'Толщина, см', num(w.t * 100, 0), lock ? 'disabled' : '')}</div>
  ${lock ? '' : `<h3>Сдвинуть</h3><div class="pick">${[[-0.1, vert ? '← 10 см' : '↑ 10 см'], [-0.01, vert ? '← 1 см' : '↑ 1 см'], [0.01, vert ? '1 см →' : '1 см ↓'], [0.1, vert ? '10 см →' : '10 см ↓']].map(([d, t]) => `<button data-nudge="${d}">${t}</button>`).join('')}</div>${modeSeg()}
  <h3>Добавить в эту стену</h3><div class="pick"><button data-put="door">Дверь</button><button data-put="arch">Проём</button><button data-put="window">Окно</button></div>
  <button class="act del" data-do="del">${icon('trash')}Удалить стену</button>`}`;
}
function opPanel() {
  const o = M.opById(st, sel.id), lock = opLocked(o), dis = lock ? 'disabled' : '', door = o.kind === 'door' || o.kind === 'glass';
  return `${back}<h2>${o.entry ? 'Входная дверь' : KIND[o.kind]}</h2><p>${lock ? LOCK : 'Тяните за ручку. Проём можно перенести и на соседнюю стену.'}</p>
  <label class="f"><span>Тип</span><select id="ok" ${dis}>${Object.entries(KIND).map(([k, t]) => `<option value="${k}" ${k === o.kind ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <div class="grid">${field('ow', 'Ширина, см', num(o.w * 100, 0), dis)}${field('oh', o.kind === 'window' ? 'Верх от пола, см' : 'Высота, см', num(o.h * 100, 0), dis)}</div>
  ${o.kind === 'window' ? field('os', 'Подоконник от пола, см', num(o.sill * 100, 0), dis) : ''}
  ${door && !lock ? `<h3>Открывание</h3><div class="pick"><button data-do="hinge">${icon('hinge')}Петли с другой стороны</button><button data-do="side">${icon('side')}В другую комнату</button></div>` : ''}
  ${o.kind === 'window' || o.kind === 'glass' ? `<h3>Шторы</h3>${seg('curtain', [['open', 'Открыты'], ['closed', 'Закрыты'], ['none', 'Без штор']], o.curtain || (M.wallById(st, o.wall).ext ? 'open' : 'none'))}<div class="sw">${CLOTH.map((c) => `<button data-cloth="${c}" aria-label="Цвет штор ${c}" aria-pressed="${(o.cloth || CLOTH[0]) === c}" style="background:${c}"></button>`).join('')}</div>` : ''}
  ${lock ? '' : `<button class="act del" data-do="del">${icon('trash')}Удалить</button>`}`;
}
function itemPanel() {
  const i = st.items.find((k) => k.id === sel.id), c = CATALOG[i.type];
  if (c.wall) return `${back}<h2>${c.name}</h2><p>${num(c.size[0] * i.s * 100, 0)} × ${num(c.high * i.s * 100, 0)} см. Перетащите картину на любую стену.</p>
  <h3>Размер</h3>${seg('psize', [[0.7, 'Меньше'], [1, 'Обычный'], [1.4, 'Больше']], i.s)}${field('pz', 'Центр от пола, см', num(i.z * 100, 0))}
  <button class="act" data-do="copy">${icon('copy')}Сделать копию</button><button class="act del" data-do="del">${icon('trash')}Снять картину</button>`;
  return `${back}<h2>${c.name}</h2><p>${num(c.size[0] * 100, 0)} × ${num(c.size[1] * 100, 0)} см. Перетащите предмет по полу, у стены он прижмётся сам.</p>
  <button class="act" data-do="rot">${icon('rotate')}Повернуть на 90°</button><button class="act" data-do="copy">${icon('copy')}Сделать копию</button><button class="act del" data-do="del">${icon('trash')}Удалить</button>`;
}
const catalog = () => `<h2>Мебель</h2><p>Нажмите на предмет, он появится ${sel?.type === 'room' ? 'в выбранной комнате' : 'в квартире'}. Потом перетащите его на место.</p><div class="cat">${cat(false)}</div><h3>Картины</h3><div class="cat">${cat(true)}</div>`;
const cat = (w) => Object.entries(CATALOG).filter(([, c]) => !!c.wall === w).map(([k, c]) => `<button data-add="${k}">${c.name}</button>`).join('');

$('panel').addEventListener('keydown', (e) => { const g = e.target.closest('[data-go]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); enter(g.dataset.go); } });
$('panel').addEventListener('click', async (e) => {
  const b = e.target.closest('button,[data-go]'); if (!b) return; const d = b.dataset;
  if (d.go) return enter(d.go);
  if (d.seg) {
    if (d.seg === 'mode') pref.mode = d.v; if (d.seg === 'step') pref.step = +d.v; if (d.seg === 'ax') anchor.x = +d.v; if (d.seg === 'ay') anchor.y = +d.v;
    if (d.seg === 'curtain') return edit((s) => { M.opById(s, sel.id).curtain = d.v; });
    if (d.seg === 'psize') return edit((s) => { s.items.find((i) => i.id === sel.id).s = +d.v; });
    savePref(); return panel();
  }
  if (d.floor || d.paint || d.tex) return edit((s) => { const r = M.roomById(s, sel.id); if (d.floor) r.floor = d.floor; else if (d.tex) r.tex = d.tex; else r.wall = d.paint; });
  if (d.cloth) return edit((s) => { M.opById(s, sel.id).cloth = d.cloth; });
  if (d.nudge) return pushWall(sel.id, +d.nudge);
  if (d.put) { const w = sel.id; let id; const ok = edit((s) => { const o = M.addOpening(s, w, M.wallGeo(s, M.wallById(s, w)).len / 2, d.put); if (!o) return false; id = o.id; }); return ok ? select({ type: 'op', id }) : tip('На этой стене нет места для проёма'); }
  if (d.add) return addItem(d.add);
  const act = { hide: closeToast, none: () => select(null), del: remove, rot: rotate, hinge: () => edit((s) => { const o = M.opById(s, sel.id); o.hinge = 1 - o.hinge; }), side: () => edit((s) => { const o = M.opById(s, sel.id); o.side = -o.side; }),
    copy: () => { const id = sel.id; let n; edit((s) => { const i = s.items.find((k) => k.id === id); n = M.uid(s, 'i'); s.items.push({ ...i, id: n, x: i.x + 0.3, y: i.y + 0.3 }); }); select({ type: 'item', id: n }); },
    reset: () => { select(null); commit(M.initialPlan()); tip('Планировка как в договоре. Прежний вариант вернёт кнопка «Отменить».', 5000); },
    open: () => $('file').click(), png: savePng, json: () => save('kvartira-190.json', new Blob([JSON.stringify(st)], { type: 'application/json' })) }[d.do];
  act?.();
});
$('panel').addEventListener('change', async (e) => {
  const t = e.target, v = parse(t.value), id = sel?.id;
  const cm = (lo, hi) => (v === null ? null : Math.max(lo, Math.min(hi, v)) / 100);
  const op = (fn) => { if (edit((s) => { const o = M.opById(s, id); if (fn(o, s) === false) return false; const p = M.freeSpot(s, M.wallById(s, o.wall), o.pos, o.w, o.id); if (p === null) return false; o.pos = p; }) === false) tip('Проём такой ширины здесь не помещается'); panel(); };
  if (t.id === 'lock') return edit((s) => { s.locked = t.checked; });
  if (t.id === 'rname') return edit((s) => { M.roomById(s, id).name = t.value.trim() || 'Комната'; });
  if (t.id === 'rw' || t.id === 'rh') { if (v !== null) size(t.id === 'rw' ? 'x' : 'y', v); return panel(); }
  if (t.id === 'ra') { if (v > 0.5 && v < 200) finish(M.resizeArea(st, id, 'y', v, anchor.y, opts())); return panel(); }
  if (t.id === 'wl') { if (v !== null) { const w = M.wallById(st, id), [lo, hi] = M.wallRange(st, w); commit(M.setLength(st, id, v + M.wallGeo(st, w).len - hi + lo)); }; return panel(); }
  if (t.id === 'wt') { const c = cm(5, 80); if (c) edit((s) => { M.wallById(s, id).t = c; }); return panel(); }
  if (t.id === 'ok') return op((o) => { const h = M.OP_DEFAULTS[t.value]; o.kind = t.value; o.h = h.h; o.sill = h.sill; delete o.entry; });
  if (t.id === 'ow') { const c = cm(40, 400); if (c) op((o) => { o.w = c; }); return; }
  if (t.id === 'oh') { const c = cm(100, 270); if (c) op((o) => { o.h = Math.max(c, o.sill + 0.3); }); return; }
  if (t.id === 'os') { const c = cm(10, 200); if (c) op((o) => { o.sill = Math.min(c, o.h - 0.3); }); return; }
  if (t.id === 'pz') { const c = cm(40, 240); if (c) edit((s) => { s.items.find((i) => i.id === id).z = c; }); return panel(); }
  if (t.id === 'file') {
    try { const s = JSON.parse(await t.files[0].text()); if (!valid(s)) throw 0; select(null); commit(s); tip('Проект открыт'); } catch { tip('Это не файл проекта из редактора'); }
    t.value = '';
  }
});
$('panel').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });

function remove() {
  if (!sel) return; const { type, id } = sel;
  if (type === 'room') return;
  const w = type === 'wall' ? M.wallById(st, id) : type === 'op' ? M.wallById(st, M.opById(st, id).wall) : null;
  if (w?.ext && locked()) return tip(LOCK);
  sel = null;
  edit((s) => { if (type === 'wall') M.removeWall(s, id); else if (type === 'op') s.ops = s.ops.filter((o) => o.id !== id); else s.items = s.items.filter((i) => i.id !== id); });
  tip('Удалено. Вернуть можно кнопкой «Отменить».');
}
function rotate() { if (sel?.type === 'item' && !CATALOG[st.items.find((k) => k.id === sel.id).type].wall) edit((s) => { const i = s.items.find((k) => k.id === sel.id); i.r = (i.r + 1) % 4; }); }
function addItem(type) {
  const r = (sel?.type === 'room' && M.roomById(st, sel.id)) || [...st.rooms].sort((a, b) => b.area - a.area)[0]; let id;
  if (!pref.furn) { pref.furn = $('furn').checked = true; scene.setItems(true); }
  edit((s) => { id = M.uid(s, 'i'); const i = { id, type, x: r.x, y: r.y, r: 0 }; if (CATALOG[type].wall) { i.z = 1.55; i.s = 1; M.snapPicture(s, M.faces(s), i, CATALOG[type].size[0] / 2, 9); } s.items.push(i); });
  setTool('select'); select({ type: 'item', id });
}

/* ---------- инструменты и вид ---------- */
const TOOLS = [
  ['select', 'Выбор', ''],
  ['wall', 'Стена', 'Проведите линию от стены до стены'],
  ['door', 'Дверь', 'Нажмите на стену, где нужна дверь'],
  ['arch', 'Проём', 'Нажмите на стену, где нужен проём'],
  ['window', 'Окно', 'Нажмите на стену, где нужно окно. Наружные стены сначала открепите'],
  ['item', 'Мебель', ''],
];
document.querySelectorAll('[data-icon]').forEach((e) => e.insertAdjacentHTML('afterbegin', icon(e.dataset.icon)));
$('tools').innerHTML = TOOLS.map(([k, t]) => `<button data-tool="${k}">${icon(k)}${t}</button>`).join('');
function setTool(t) {
  if (scene.view === 'walk') setView('3d');
  tool = t; ghost = draw = null; hover = null; scene.lock(false); cv.style.cursor = ['select', 'item'].includes(t) ? 'default' : 'crosshair';
  if (!['select', 'item'].includes(t)) sel = null;
  document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === t));
  const h = TOOLS.find((x) => x[0] === t)[2]; if (h) tip(h, 0); else $('tip').classList.remove('show');
  refresh(); panel();
}
$('tools').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTool(b.dataset.tool === tool ? 'select' : b.dataset.tool); });
/** Встать в свободном месте комнаты лицом туда, где видно больше всего. */
function enter(id) {
  const h = M.roomById(st, id) || st.rooms[0], f = F.rooms.find((q) => q.room.id === h.id), P = f.pts, xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
  const busy = (x, y, m) => st.items.some((i) => { if (CATALOG[i.type].wall) return false; const [w, d] = itemSize(i); return Math.abs(x - i.x) < w + m && Math.abs(y - i.y) < d + m; }) || (m > 0 && st.ops.some((o) => { const c = M.opCenter(st, o); return o.sill === 0 && Math.hypot(c[0] - x, c[1] - y) < 0.35 + m * 2; }));
  let best = null;
  for (const m of [0.3, 0.15, 0]) {
    for (let x = Math.min(...xs) + 0.2; x < Math.max(...xs); x += 0.3) for (let y = Math.min(...ys) + 0.2; y < Math.max(...ys); y += 0.3) {
      if (!M.inside(P, x, y) || busy(x, y, m)) continue;
      const ray = Array.from({ length: 24 }, (_, i) => rayRoom(f, x, y, -Math.sin((i * Math.PI) / 12), -Math.cos((i * Math.PI) / 12), 0.01) || 0);
      if (Math.min(...ray) < m + 0.1) continue;
      ray.forEach((d, i) => { const at = (k) => Math.min(ray[(i + k + 24) % 24], 5), v = at(0) + at(1) + at(-1) + 0.7 * (at(2) + at(-2)); if (!best || v > best.v) best = { v, x, y, yaw: (i * Math.PI) / 12 }; });
    }
    if (best) break;
  }
  Object.assign(scene.walk, { x: best?.x ?? h.x, y: best?.y ?? h.y, yaw: best?.yaw ?? 0, pitch: -0.08 }); goal = null;
  scene.invalidate(); cv.focus({ preventScroll: true });
}
function setView(v) {
  if (v === 'walk') {
    if (tool !== 'select') setTool('select');
    enter(sel?.type === 'room' ? sel.id : 'r-hall'); sel = null; hover = null;
  }
  scene.setView(v); $('cutbox').hidden = $('wallbox').hidden = v !== '3d'; pref.view = v; savePref(); $('cam').hidden = $('tools').hidden = $('namebox').hidden = v === 'walk'; keys.clear();
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === v));
  refresh(); panel();
  if (v === 'walk') tip(small.matches ? 'Проведите пальцем, чтобы осмотреться. Нажмите на пол, чтобы подойти.' : 'Смотрите по сторонам мышью. Ходите стрелками, WASD или нажатием на пол.', 7000); else $('tip').classList.remove('show');
}
$('views').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); });
$('undo').onclick = () => jump(undo, redo); $('redo').onclick = () => jump(redo, undo);
$('zin').onclick = () => { scene.zoom(1.25); scene.onCamera(); }; $('zout').onclick = () => { scene.zoom(0.8); scene.onCamera(); }; $('fit').onclick = () => { scene.home(); scene.onCamera(); };
$('walls').onchange = (e) => { pref.walls = e.target.checked; scene.setWalls(pref.walls); refresh(); savePref(); };
$('cut').oninput = (e) => { pref.cut = +e.target.value; scene.setCut(pref.cut); refresh(); savePref(); };
$('furn').onchange = (e) => { pref.furn = e.target.checked; scene.setItems(pref.furn); refresh(); savePref(); };
$('names').onchange = (e) => { pref.names = e.target.checked; scene.invalidate(); savePref(); };

addEventListener('keydown', (e) => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.code === 'KeyZ') { e.preventDefault(); return e.shiftKey ? jump(redo, undo) : jump(undo, redo); }
  if (mod && e.code === 'KeyY') { e.preventDefault(); return jump(redo, undo); }
  if (scene.view === 'walk' && mod) return;
  if (mod || e.altKey) return;
  if (scene.view === 'walk') { if (/^(Arrow|Key[WASD]$)/.test(e.code)) { keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); } if (e.code === 'Escape') setView('3d'); return; }
  if (e.code === 'Escape') { if (drag) { const b = drag.base; drag = null; scene.lock(false); show(b); panel(); } else if (tool !== 'select') setTool('select'); else select(null); }
  if (e.code === 'Delete' || e.code === 'Backspace') remove();
  if (e.code === 'KeyR') rotate();
  const A = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
  if (A && sel && sel.type !== 'room') {
    e.preventDefault(); const k = pref.step / 100;
    if (sel.type === 'wall') { const n = M.normalOf(st, M.wallById(st, sel.id)), d = A[0] * n[0] + A[1] * n[1]; if (d) pushWall(sel.id, d * k); }
    if (sel.type === 'op') { const o = M.opById(st, sel.id), g = M.wallGeo(st, M.wallById(st, o.wall)), d = A[0] * g.ux + A[1] * g.uy; if (Math.abs(d) > 0.1) slide(o.id, o.pos + d * k); }
    if (sel.type === 'item') edit((s) => { const i = s.items.find((q) => q.id === sel.id); i.x += A[0] * k; i.y += A[1] * k; });
  }
});
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());

/* ---------- сохранение ---------- */
let db = null, dbReady = false, touched = false, saveT, saving = false, again = false;
function store() {
  touched = true; const now = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify({ at: now, st })); } catch {}
  clearTimeout(saveT); saveT = setTimeout(push, 900);
}
async function push() {
  if (!db || !dbReady) return; if (saving) { again = true; return; }
  saving = true;
  try { await db.doc('plans/main').set({ json: JSON.stringify(st), at: Date.now() }); } catch (e) { console.warn('Не удалось сохранить', e); }
  saving = false; if (again) { again = false; push(); }
}
async function connect() {
  try {
    db = await window.claude?.use?.('db'); if (!db) return;
    const snap = await db.doc('plans/main').get(); if (snap.metadata?.fromCache) return;
    dbReady = true;
    if (touched) return push();
    const d = snap.exists ? snap.data() : null; let mine = 0;
    try { mine = JSON.parse(localStorage.getItem(KEY))?.at || 0; } catch {}
    if (d && d.at > mine) { const s = JSON.parse(d.json); if (valid(s)) { show(s); undo = []; redo = []; panel(); buttons(); } } else if (mine) push();
  } catch (e) { console.warn('Хранилище недоступно', e); }
}
let dl = null;
window.claude?.use?.('downloads').then((d) => { dl = d; });
async function save(filename, data) {
  if (dl) { try { await dl.save({ filename, data }); } catch { tip('Файл не сохранён'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function savePng() { const b = await scene.snapshot(getComputedStyle(stage).backgroundColor); save('kvartira-190.png', b); }

/* ---------- запуск ---------- */
function boot(data) {
  let s = data?.st;
  if (!valid(s)) { try { s = JSON.parse(localStorage.getItem(KEY))?.st; } catch {} }
  const fresh = !valid(s);
  $('cut').value = pref.cut; $('furn').checked = pref.furn; $('names').checked = pref.names;
  scene.setCut(pref.cut); scene.setItems(pref.furn); $('walls').checked = pref.walls; scene.setWalls(pref.walls);
  if (!fresh && !(s.v >= 2)) M.hangPictures(s);
  show(fresh ? M.initialPlan() : s); side(); scene.home(); scene.setCamera(pref.cam); setTool('select'); buttons();
  if (pref.view === 'plan' || pref.view === 'walk') setView(pref.view);
  if (fresh && M.opById(st, 'kitchenDoor')) select({ type: 'op', id: 'kitchenDoor' });
  if (small.matches && scene.view !== 'walk') toast(false);
  connect();
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ st }));
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
