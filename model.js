// Модель квартиры: узлы, стены, проёмы, комнаты. Без графики, все размеры в метрах.
// Ось x идёт вправо по плану, ось y вниз по плану.

export const HEIGHT = 2.7;
const MIN_CLEAR = 0.3;
const EPS = 1e-4;

export const clone = (s) => structuredClone(s);
export const uid = (st, p) => p + (st.next = (st.next || 1) + 1);
export const wallById = (st, id) => st.walls.find((w) => w.id === id);
export const opById = (st, id) => st.ops.find((o) => o.id === id);
export const roomById = (st, id) => st.rooms.find((r) => r.id === id);

export function wallGeo(st, w) {
  const a = st.nodes[w.a], b = st.nodes[w.b];
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1e-9;
  return { a, b, len, ux: dx / len, uy: dy / len };
}
const at = (st, n) => st.walls.filter((w) => w.a === n || w.b === n);
const other = (w, n) => (w.a === n ? w.b : w.a);
const parallel = (st, v, w) => {
  const p = wallGeo(st, v), q = wallGeo(st, w);
  return Math.abs(p.ux * q.uy - p.uy * q.ux) < 1e-3;
};

/** Сколько места у конца стены занято толщиной примыкающих стен. */
export function endMargin(st, w, n) {
  let m = 0;
  for (const v of at(st, n)) if (v !== w && !parallel(st, v, w)) m = Math.max(m, v.t / 2);
  return m;
}
export function wallRange(st, w) {
  return [endMargin(st, w, w.a), wallGeo(st, w).len - endMargin(st, w, w.b)];
}

/* ---------- Приведение графа стен к чистому виду ---------- */

function splitWall(st, w, n) {
  const g = wallGeo(st, w), p = st.nodes[n];
  const s = (p[0] - g.a[0]) * g.ux + (p[1] - g.a[1]) * g.uy;
  const v = { ...w, id: uid(st, 'w'), a: n, b: w.b };
  w.b = n;
  st.walls.push(v);
  for (const o of st.ops) if (o.wall === w.id && o.pos > s) { o.wall = v.id; o.pos -= s; }
  return v;
}

export function normalize(st) {
  // уступ меньше сантиметра убираем: сдвигаем всю линию за ним, стены остаются прямыми
  for (const w of [...st.walls]) {
    const g = wallGeo(st, w); if (g.len > 0.0105 || g.len < 0.002 || st.ops.some((o) => o.wall === w.id)) continue;
    const k = Math.abs(g.ux) > Math.abs(g.uy) ? 0 : 1, v = st.nodes[w.b][k], line = new Set([w.b]), todo = [w.b];
    while (todo.length) { const n = todo.pop(); for (const q of at(st, n)) { const m = other(q, n); if (q !== w && !line.has(m) && Math.abs(st.nodes[m][k] - v) < 0.002) { line.add(m); todo.push(m); } } }
    if (!line.has(w.a)) for (const n of line) st.nodes[n][k] = st.nodes[w.a][k];
  }
  // почти совпавшие координаты сводим в одну, чтобы стены оставались прямыми
  for (const k of [0, 1]) {
    const L = Object.values(st.nodes).sort((p, q) => p[k] - q[k]);
    for (let i = 1; i < L.length; i++) if (L[i][k] - L[i - 1][k] < 0.004) L[i][k] = L[i - 1][k];
  }
  // совпавшие узлы
  let ids = Object.keys(st.nodes);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const p = st.nodes[ids[i]], q = st.nodes[ids[j]];
    if (!p || !q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.004) continue;
    for (const w of st.walls) { if (w.a === ids[j]) w.a = ids[i]; if (w.b === ids[j]) w.b = ids[i]; }
    delete st.nodes[ids[j]];
  }
  const dropDegenerate = () => {
    const seen = new Map(), dead = new Map();
    st.walls = st.walls.filter((w) => {
      if (w.a === w.b) { dead.set(w.id, null); return false; }
      const k = [w.a, w.b].sort().join('|');
      if (seen.has(k)) { dead.set(w.id, null); return false; }
      seen.set(k, w); return true;
    });
    st.ops = st.ops.filter((o) => !dead.has(o.wall));
  };
  dropDegenerate();
  // узел лежит на чужой стене
  for (let again = true, guard = 0; again && guard < 200; guard++) {
    again = false;
    outer: for (const n of Object.keys(st.nodes)) for (const w of st.walls) {
      if (w.a === n || w.b === n) continue;
      const g = wallGeo(st, w), p = st.nodes[n];
      const s = (p[0] - g.a[0]) * g.ux + (p[1] - g.a[1]) * g.uy;
      const d = Math.abs((p[0] - g.a[0]) * g.uy - (p[1] - g.a[1]) * g.ux);
      if (d < 0.004 && s > 0.004 && s < g.len - 0.004) { splitWall(st, w, n); again = true; break outer; }
    }
  }
  // пересечения крест-накрест
  for (let again = true, guard = 0; again && guard < 100; guard++) {
    again = false;
    outer: for (let i = 0; i < st.walls.length; i++) for (let j = i + 1; j < st.walls.length; j++) {
      const p = crossing(st, st.walls[i], st.walls[j]);
      if (!p) continue;
      const n = uid(st, 'n'); st.nodes[n] = p;
      const v = st.walls[i], w = st.walls[j];
      splitWall(st, v, n); splitWall(st, w, n);
      again = true; break outer;
    }
  }
  dropDegenerate();
  // лишние узлы на прямой
  for (const n of Object.keys(st.nodes)) {
    const inc = at(st, n);
    if (!inc.length) { delete st.nodes[n]; continue; }
    if (inc.length !== 2) continue;
    const [v, w] = inc;
    if (!parallel(st, v, w) || Math.abs(v.t - w.t) > EPS || !!v.ext !== !!w.ext) continue;
    if (v.b !== n) reverse(st, v);
    if (w.a !== n) reverse(st, w);
    const L = wallGeo(st, v).len;
    for (const o of st.ops) if (o.wall === w.id) { o.wall = v.id; o.pos += L; }
    v.b = w.b;
    st.walls.splice(st.walls.indexOf(w), 1);
    delete st.nodes[n];
  }
  return st;
}
function reverse(st, w) {
  const L = wallGeo(st, w).len;
  for (const o of st.ops) if (o.wall === w.id) { o.pos = L - o.pos; o.hinge = 1 - (o.hinge || 0); o.side = -(o.side || 1); }
  [w.a, w.b] = [w.b, w.a];
}
function crossing(st, v, w) {
  if (v.a === w.a || v.a === w.b || v.b === w.a || v.b === w.b) return null;
  const p = wallGeo(st, v), q = wallGeo(st, w);
  const c = p.ux * q.uy - p.uy * q.ux;
  if (Math.abs(c) < 1e-3) return null;
  const rx = q.a[0] - p.a[0], ry = q.a[1] - p.a[1];
  const s = (rx * q.uy - ry * q.ux) / c, t = (rx * p.uy - ry * p.ux) / c;
  if (s < -0.004 || s > p.len + 0.004 || t < -0.004 || t > q.len + 0.004) return null;
  return [p.a[0] + p.ux * s, p.a[1] + p.uy * s];
}

/* ---------- Комнаты: грани плоского графа ---------- */

export const area = (P) => {
  let s = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
};
export function inside(P, x, y) {
  let r = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) r = !r;
  }
  return r;
}

/** Контур по осям стен превращает в чистовой: по внутренним поверхностям. */
function netContour(st, loop) {
  const pts = [], src = [];
  const info = loop.map(({ w, from }) => {
    const p = st.nodes[from], q = st.nodes[other(w, from)];
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
    return { w, ux, uy, nx: -uy, ny: ux, h: w.t / 2, end: q };
  });
  for (let i = 0; i < info.length; i++) {
    const e = info[i], f = info[(i + 1) % info.length], v = e.end;
    const c = e.ux * f.uy - e.uy * f.ux, dot = e.ux * f.ux + e.uy * f.uy;
    const pe = [v[0] + e.nx * e.h, v[1] + e.ny * e.h], pf = [v[0] + f.nx * f.h, v[1] + f.ny * f.h];
    if (Math.abs(c) < 1e-3) {
      if (dot > 0 && Math.abs(e.h - f.h) < EPS) { pts.push(pe); src.push(f.w); }
      else { pts.push(pe, pf); src.push(null, f.w); }
    } else {
      const k = ((pf[0] - pe[0]) * f.uy - (pf[1] - pe[1]) * f.ux) / c;
      pts.push([pe[0] + e.ux * k, pe[1] + e.uy * k]); src.push(f.w);
    }
  }
  return { pts, src }; // src[i] — стена, которой принадлежит ребро pts[i] → pts[i+1]
}

export function faces(st) {
  const out = {};
  for (const w of st.walls) for (const n of [w.a, w.b]) {
    const p = st.nodes[n], q = st.nodes[other(w, n)];
    (out[n] ||= []).push({ w, ang: Math.atan2(q[1] - p[1], q[0] - p[0]) });
  }
  for (const n in out) out[n].sort((a, b) => a.ang - b.ang);
  const used = new Set(), res = [];
  for (const w0 of st.walls) for (const n0 of [w0.a, w0.b]) {
    if (used.has(w0.id + n0)) continue;
    const loop = [];
    let w = w0, from = n0;
    for (let g = 0; g < 2000 && !used.has(w.id + from); g++) {
      used.add(w.id + from);
      loop.push({ w, from });
      const v = other(w, from), L = out[v], i = L.findIndex((e) => e.w === w);
      w = L[(i - 1 + L.length) % L.length].w;
      from = v;
    }
    const axis = loop.map((e) => st.nodes[e.from]);
    const net = netContour(st, loop);
    res.push({ axis, ...net, sig: loop.map((e) => e.w.id + (e.w.a === e.from ? '+' : '-')), a: area(axis) });
  }
  const rooms = res.filter((f) => f.a > 0.02), outer = [];
  for (const f of rooms) f.holes = [];
  for (const f of res) if (f.a <= 0.02) {
    const p = f.axis[0];
    const host = rooms.filter((r) => !r.sig.some((s) => f.sig.includes(s.slice(0, -1) + (s.endsWith('+') ? '-' : '+'))) && inside(r.axis, p[0], p[1]))
      .sort((x, y) => x.a - y.a)[0];
    if (host) host.holes.push(f); else outer.push(f);
  }
  for (const f of rooms) {
    f.area = Math.max(0, area(f.pts) + f.holes.reduce((s, h) => s + area(h.pts), 0));
    const xs = f.pts.map((p) => p[0]), ys = f.pts.map((p) => p[1]);
    f.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  return { rooms, outer };
}

function labelPoint(f) {
  const [x0, y0, x1, y1] = f.box;
  const loops = [f.pts, ...f.holes.map((h) => h.pts)];
  let best = null, bd = -1;
  const N = 14, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, D = Math.hypot(x1 - x0, y1 - y0) || 1;
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
    const x = x0 + ((x1 - x0) * i) / N, y = y0 + ((y1 - y0) * j) / N;
    if (!inside(f.pts, x, y)) continue;
    let d = 1e9;
    for (const P of loops) for (let k = 0; k < P.length; k++) d = Math.min(d, distSeg(x, y, P[k], P[(k + 1) % P.length]).d);
    d -= (Math.hypot(x - cx, y - cy) / D) * 0.25;
    if (d > bd) { bd = d; best = [x, y]; }
  }
  return best || [cx, cy];
}
export function distSeg(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2));
  return { d: Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t), s: t * Math.sqrt(L2) };
}

/** Сопоставляет найденные грани с сохранёнными комнатами, чтобы имена и отделка не терялись. */
export function syncRooms(st) {
  const F = faces(st), pairs = [];
  F.rooms.forEach((f, i) => st.rooms.forEach((r, j) => {
    const E = r.edges || [], hit = f.sig.filter((s) => E.includes(s)).length;
    let score = hit / (f.sig.length + E.length - hit || 1);
    if (inside(f.pts, r.x, r.y)) score += 0.3;
    if (score > 0.12 && r.area) score += 0.5 * Math.min(f.area, r.area) / Math.max(f.area, r.area);
    if (score > 0.12) pairs.push([score, i, j]);
  }));
  pairs.sort((a, b) => b[0] - a[0]);
  const fi = new Map(), rj = new Set();
  for (const [, i, j] of pairs) if (!fi.has(i) && !rj.has(j)) { fi.set(i, j); rj.add(j); }
  st.rooms = F.rooms.map((f, i) => {
    let r = fi.has(i) ? st.rooms[fi.get(i)] : null;
    if (!r) {
      let n = 1;
      while (st.rooms.some((q) => q.name === 'Комната ' + n)) n++;
      r = { id: uid(st, 'r'), name: 'Комната ' + n, floor: 'oak', wall: '#f4f2ec', tex: 'paint' };
      st.rooms.push(r);
    }
    const p = labelPoint(f);
    r.x = p[0]; r.y = p[1]; r.edges = f.sig; r.area = f.area; r.box = f.box;
    f.room = r;
    return r;
  });
  return F;
}

/* ---------- Проёмы ---------- */

const isFixed = (o) => o.kind === 'window' || o.kind === 'glass';

/** Раскладывает проёмы стены так, чтобы они помещались. Окна не двигает. false, если не влезает. */
function fitOps(st, w) {
  const L = st.ops.filter((o) => o.wall === w.id).sort((a, b) => a.pos - b.pos);
  if (!L.length) return true;
  const [lo, hi] = wallRange(st, w);
  let edge = lo;
  for (const o of L) {
    const need = edge + o.w / 2;
    if (o.pos < need - EPS) { if (isFixed(o)) return false; o.pos = need; }
    edge = o.pos + o.w / 2;
  }
  edge = hi;
  for (const o of L.reverse()) {
    const need = edge - o.w / 2;
    if (o.pos > need + EPS) { if (isFixed(o)) return false; o.pos = need; }
    edge = o.pos - o.w / 2;
  }
  return edge >= lo - EPS * 5;
}

/** Ближайшее свободное место шириной width на стене; null, если его нет. */
export function freeSpot(st, w, pos, width, skip) {
  const [lo, hi] = wallRange(st, w);
  const L = st.ops.filter((o) => o.wall === w.id && o.id !== skip).sort((a, b) => a.pos - b.pos);
  const gaps = [];
  let e = lo;
  for (const o of L) { gaps.push([e, o.pos - o.w / 2]); e = o.pos + o.w / 2; }
  gaps.push([e, hi]);
  let best = null;
  for (const [a, b] of gaps) {
    if (b - a < width - EPS) continue;
    const p = Math.max(a + width / 2, Math.min(b - width / 2, pos));
    if (best === null || Math.abs(p - pos) < Math.abs(best - pos)) best = p;
  }
  return best;
}

export const OP_DEFAULTS = {
  door: { w: 0.8, h: 2.1, sill: 0 },
  glass: { w: 0.8, h: 2.2, sill: 0 },
  window: { w: 1.4, h: 2.2, sill: 0.8 },
  arch: { w: 1.0, h: HEIGHT, sill: 0 },
};
export function addOpening(st, wallId, pos, kind) {
  const w = wallById(st, wallId), d = OP_DEFAULTS[kind];
  const [lo, hi] = wallRange(st, w);
  let width = d.w, p = freeSpot(st, w, pos, width);
  if (p === null) { width = Math.min(0.6, hi - lo); p = width >= 0.5 ? freeSpot(st, w, pos, width) : null; }
  if (p === null) return null;
  const o = { id: uid(st, 'o'), wall: wallId, kind, pos: p, ...d, w: width, hinge: 0, side: 1 };
  st.ops.push(o);
  return o;
}

/** Точка у проёма: hinge — петли у начала (0) или конца (1) стены, side — сторона открывания. */
export function opCenter(st, o) {
  const g = wallGeo(st, wallById(st, o.wall));
  return [g.a[0] + g.ux * o.pos, g.a[1] + g.uy * o.pos];
}

/* ---------- Движение стен ---------- */

export function normalOf(st, w) {
  const g = wallGeo(st, w);
  if (Math.abs(g.ux) < 1e-3) return [1, 0];
  if (Math.abs(g.uy) < 1e-3) return [0, 1];
  return [-g.uy, g.ux];
}
export function lineOf(st, id) {
  const set = new Set([id]), todo = [id];
  while (todo.length) {
    const w = wallById(st, todo.pop());
    for (const n of [w.a, w.b]) for (const v of at(st, n))
      if (!set.has(v.id) && parallel(st, v, w)) { set.add(v.id); todo.push(v.id); }
  }
  return set;
}

function shift(base, set, d, itemSize) {
  const st = clone(base), walls = st.walls.filter((w) => set.has(w.id));
  if (!walls.length || Math.abs(d) < 1e-6) return st;
  const n = normalOf(st, walls[0]), touched = new Set(), grown = [];
  // направление запоминаем до сдвига: по ходу дела концы стены двигаются по очереди
  const { ux: dirX, uy: dirY } = wallGeo(st, walls[0]);
  const along = (v) => { const g = wallGeo(st, v); return Math.abs(g.ux * dirY - g.uy * dirX) < 1e-3; };
  const old = walls.map((w) => ({ w, g: structuredClone(wallGeo(st, w)) }));
  for (const N of new Set(walls.flatMap((w) => [w.a, w.b]))) {
    const mine = at(st, N).filter((w) => set.has(w.id)), rest = at(st, N).filter((w) => !set.has(w.id));
    const cont = rest.filter((w) => along(w));
    const P = st.nodes[N], Q = [P[0] + n[0] * d, P[1] + n[1] * d];
    if (!cont.length) {
      const keep = rest.map((w) => {
        const g = wallGeo(st, w), [lo, hi] = wallRange(st, w), far = other(w, N), fp = st.nodes[far];
        const dir = [P[0] - fp[0], P[1] - fp[1]];
        // стена-уступ может схлопнуться в ноль: продолжения по разные стороны
        const jog = !st.ops.some((o) => o.wall === w.id) && at(st, far).some((v) => v !== w && along(v))
          && at(st, far).filter((v) => v !== w && along(v)).every((v) => {
            const e = st.nodes[other(v, far)];
            return mine.every((m) => {
              const f = st.nodes[other(m, N)];
              return (e[0] - fp[0]) * (f[0] - P[0]) + (e[1] - fp[1]) * (f[1] - P[1]) < 0;
            });
          });
        return { w, dir, len: g.len, jog, a0: [...g.a], ops: st.ops.filter((o) => o.wall === w.id).map((o) => ({
          o, x: g.a[0] + g.ux * o.pos, y: g.a[1] + g.uy * o.pos,
          glue: o.kind === 'arch' && (w.a === N ? o.pos - o.w / 2 - lo < 0.02 : hi - o.pos - o.w / 2 < 0.02) })) };
      });
      st.nodes[N] = Q;
      for (const k of keep) {
        const g = wallGeo(st, k.w), fp = st.nodes[other(k.w, N)];
        const dot = k.dir[0] * (Q[0] - fp[0]) + k.dir[1] * (Q[1] - fp[1]);
        const min = k.jog ? 0 : MIN_CLEAR + endMargin(st, k.w, k.w.a) + endMargin(st, k.w, k.w.b);
        if (dot < -1e-9 || (g.len < k.len - EPS && g.len < min - EPS)) return null;
        for (const { o, x, y, glue } of k.ops) {
          o.pos = (x - g.a[0]) * g.ux + (y - g.a[1]) * g.uy;
          if (glue) { const [lo, hi] = wallRange(st, k.w); o.pos = k.w.a === N ? lo + o.w / 2 : hi - o.w / 2; }
        }
        touched.add(k.w.id);
        if (g.len > k.len + EPS) grown.push([k.w, N]);
      }
    } else {
      const m = uid(st, 'n');
      const dirOf = (w) => { const q = st.nodes[other(w, N)]; return ((q[0] - P[0]) * n[0] + (q[1] - P[1]) * n[1]) * Math.sign(d); };
      const side = rest.find((w) => !cont.includes(w) && dirOf(w) > 0.01);
      st.nodes[m] = Q;
      if (side) {
        if (dirOf(side) < Math.abs(d) + MIN_CLEAR) return null;
        const v = splitWall(st, side, m);
        touched.add(side.id); touched.add(v.id);
      } else st.walls.push({ id: uid(st, 'w'), a: N, b: m, t: mine[0].t, ext: mine[0].ext });
      for (const w of mine) { if (w.a === N) w.a = m; if (w.b === N) w.b = m; }
      for (const w of cont) touched.add(w.id);
    }
  }
  for (const id of touched) if (!fitOps(st, wallById(st, id))) return null;
  // растущая стена не должна упереться в чужую стену или пройти сквозь неё
  for (const [w, N] of grown) {
    const g = wallGeo(st, w), s = w.b === N ? 1 : -1, P = st.nodes[N], L = MIN_CLEAR + w.t;
    const probe = { nodes: { ...st.nodes, probe: [P[0] + g.ux * s * L, P[1] + g.uy * s * L] }, walls: st.walls }, arm = { ...w, a: other(w, N), b: 'probe' };
    for (const v of st.walls) if (v !== w && !set.has(v.id) && v.a !== N && v.b !== N && crossing(probe, arm, v)) return null;
  }
  for (const w of walls) {
    for (const v of st.walls) if (!set.has(v.id) && crossing(st, v, w)) return null;
    if (!fitOps(st, w)) return null;
  }
  if (itemSize) for (const it of st.items) {
    const [hx, hy] = itemSize(it);
    for (const { w, g } of old) {
      const hn = Math.abs(n[0]) * hx + Math.abs(n[1]) * hy, ht = Math.abs(n[1]) * hx + Math.abs(n[0]) * hy;
      const mid = (it.x - g.a[0]) * g.ux + (it.y - g.a[1]) * g.uy;
      if (mid + ht < 0.02 || mid - ht > g.len - 0.02) continue;
      const off = (it.x - g.a[0]) * n[0] + (it.y - g.a[1]) * n[1], s = Math.sign(off) || 1;
      const gap = Math.abs(off) - hn - w.t / 2;
      if (gap < -0.1) continue;
      let k = 0;
      if (gap < 0.07) k = d;
      else if (d * s > 0 && Math.abs(d) > gap) k = s * (Math.abs(d) - gap);
      if (k) { it.x += n[0] * k; it.y += n[1] * k; break; }
    }
  }
  return st;
}

/** Двигает стену на d, насколько позволяют соседи. mode: 'line' — вся линия, 'part' — только участок. */
export function moveWalls(st, ids, d, { mode = 'line', locked = true, itemSize } = {}) {
  let set = new Set(ids);
  if (mode === 'line') for (const id of ids) for (const x of lineOf(st, id)) set.add(x);
  if (locked && st.walls.some((w) => set.has(w.id) && w.ext)) return { st: clone(st), d: 0, locked: true };
  let r = shift(st, set, d, itemSize);
  if (r) return { st: r, d };
  let lo = 0, hi = d;
  for (let i = 0; i < 13; i++) { const m = (lo + hi) / 2; if (shift(st, set, m, itemSize)) lo = m; else hi = m; }
  lo = Math.trunc(lo * 1000) / 1000;
  return { st: shift(st, set, lo, itemSize) || clone(st), d: lo, clamped: true };
}

/** Стены комнаты, образующие её крайнюю сторону по оси. */
export function sideWalls(st, roomId, axis, side) {
  const f = faces(st).rooms.find((q) => sameSig(q.sig, roomById(st, roomId).edges));
  if (!f) return [];
  const k = axis === 'x' ? 0 : 1, lim = side > 0 ? f.box[k + 2] : f.box[k], ids = new Set();
  f.pts.forEach((p, i) => {
    const q = f.pts[(i + 1) % f.pts.length];
    if (f.src[i] && Math.abs(p[k] - lim) < 0.005 && Math.abs(q[k] - lim) < 0.005) ids.add(f.src[i].id);
  });
  return [...ids];
}
const sameSig = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

export function resizeRoom(st, roomId, axis, target, side, opt) {
  const r = roomById(st, roomId), k = axis === 'x' ? 0 : 1;
  const cur = r.box[k + 2] - r.box[k], ids = sideWalls(st, roomId, axis, side);
  if (!ids.length) return { st: clone(st), d: 0 };
  return moveWalls(st, ids, side * (target - cur), opt);
}
export function resizeArea(st, roomId, axis, target, side, opt) {
  const id = roomId, k = axis === 'x' ? 0 : 1;
  let r = roomById(st, id), dim = r.box[k + 2] - r.box[k], best = { st: clone(st), d: 0 }, cur = r.area;
  let want = dim * (target / cur);
  let d0 = dim, a0 = cur;
  for (let i = 0; i < 6; i++) {
    best = resizeRoom(st, id, axis, want, side, opt);
    const probe = clone(best.st); syncRooms(probe);
    const q = roomById(probe, id);
    if (!q || best.clamped || best.locked || Math.abs(q.area - target) < 0.004) break;
    const d1 = q.box[k + 2] - q.box[k], slope = (q.area - a0) / (d1 - d0 || 1e-6);
    d0 = d1; a0 = q.area;
    want = d1 + (target - q.area) / (slope || 1);
  }
  return best;
}

export function addWall(st, p, q, t = 0.1) {
  const a = uid(st, 'n'), b = uid(st, 'n'), id = uid(st, 'w');
  st.nodes[a] = [...p]; st.nodes[b] = [...q];
  st.walls.push({ id, a, b, t });
  normalize(st);
  return id;
}
export function removeWall(st, id) {
  st.ops = st.ops.filter((o) => o.wall !== id);
  st.walls = st.walls.filter((w) => w.id !== id);
  normalize(st);
}
export const freeEnd = (st, w) => [w.a, w.b].find((n) => at(st, n).length === 1) || null;

/** Двигает свободный конец стены вдоль неё самой. */
export function setLength(base, id, len) {
  const st = clone(base), w = wallById(st, id), n = freeEnd(st, w);
  if (!n) return base;
  const f = st.nodes[other(w, n)], g = wallGeo(st, w), s = w.b === n ? 1 : -1;
  const wasA = w.a === n, old = g.len;
  len = Math.max(0.2, Math.min(15, len));
  st.nodes[n] = [f[0] + g.ux * s * len, f[1] + g.uy * s * len];
  if (wasA) for (const o of st.ops) if (o.wall === id) o.pos += len - old;
  return fitOps(st, w) ? st : base;
}

/** Ближайшая стена к точке плана. */
export function nearestWall(st, x, y, max, ok = () => true) {
  let best = null;
  for (const w of st.walls) {
    if (!ok(w)) continue;
    const g = wallGeo(st, w), r = distSeg(x, y, g.a, g.b), d = Math.max(0, r.d - w.t / 2);
    if (d <= max && (!best || d < best.d)) best = { w, d, s: r.s };
  }
  return best;
}

/* ---------- Исходная планировка с плана ---------- */

export function initialPlan() {
  const st = { v: 1, next: 1, nodes: {}, walls: [], ops: [], rooms: [], items: [] };
  // Чистовые размеры подобраны по площадям на плане: 15,20 / 11,49 / 16,81 / 10,14 / 3,20 / 1,56 / 2,56 / 9,34
  const XK = 1.785, XM = 3.068, XR = 6.953, Y1 = 1.526, Y2 = 3.02, Y3 = 4.196, Y4 = 5.195, Y5 = 6.116, Y6 = 7.139, YB = 10.549;
  const L = -0.2, T = -0.2, R = XR + 0.32, B = YB + 0.32;
  const wall = (x0, y0, x1, y1, t, ext) => {
    const a = uid(st, 'n'), b = uid(st, 'n');
    st.nodes[a] = [x0, y0]; st.nodes[b] = [x1, y1];
    const w = { id: uid(st, 'w'), a, b, t };
    if (ext) w.ext = true;
    st.walls.push(w);
    return (kind, c, w_, o = {}) => st.ops.push({ id: uid(st, 'o'), wall: w.id, kind, ...OP_DEFAULTS[kind], pos: c - (x0 === x1 ? y0 : x0), w: w_, hinge: 0, side: 1, ...o });
  };
  // У вертикальной стены (сверху вниз) side = 1 — влево, у горизонтальной (слева направо) side = 1 — вниз.
  wall(L, T, R, T, 0.4, true);
  const right = wall(R, T, R, B, 0.64, true);
  right('glass', 1.28, 0.8, { hinge: 0, side: 1 });
  right('window', 2.13, 0.9);
  right('window', 4.8, 1.44);
  right('window', 7.34, 1.22);
  const bottom = wall(L, B, R, B, 0.64, true);
  bottom('window', 1.6, 1.42);
  bottom('window', 4.93, 1.4);
  wall(L, T, L, B, 0.4, true)('door', 3.07, 0.9, { hinge: 1, side: 1, entry: true });
  wall(XK, T, XK, Y2, 0.1)('door', 2.27, 0.8, { hinge: 1, side: -1, id: 'kitchenDoor' });
  wall(L, Y1, XK, Y1, 0.1)('arch', 1.2725, 0.925);
  wall(XK, Y2, R, Y2, 0.1);
  const mid = wall(XM, Y2, XM, B, 0.1);
  mid('door', 5.32, 0.8, { hinge: 1, side: -1 });
  mid('door', 6.6, 0.8, { hinge: 0, side: -1 });
  wall(XM, Y5, R, Y5, 0.1);
  wall(L, Y3, XK, Y3, 0.1);
  wall(L, Y4, XK, Y4, 0.1);
  const wet = wall(XK, Y3, XK, Y6, 0.1);
  wet('door', 4.68, 0.7, { hinge: 1, side: 1 });
  wet('door', 5.88, 0.7, { hinge: 0, side: -1 });
  wall(L, Y6, XM, Y6, 0.1)('door', 2.42, 0.8, { hinge: 1, side: 1 });
  normalize(st);
  const room = (id, name, x, y, plan, floor, col, tex = 'paint') => st.rooms.push({ id, name, x, y, plan, floor, wall: col, tex });
  room('r-wardrobe', 'Гардеробная', 0.87, 0.75, 2.56, 'oak', '#f4f2ec');
  room('r-hall', 'Прихожая', 1.2, 3.3, 9.34, 'stone', '#f4f2ec', 'brick');
  room('r-kitchen', 'Кухня-столовая', 4.4, 1.5, 15.2, 'oak', '#dfe6da');
  room('r-bed1', 'Спальня', 5, 4.6, 11.49, 'oak', '#f3dcc6', 'paper');
  room('r-bed2', 'Спальня большая', 5, 8.3, 16.81, 'herring', '#d5e1ea', 'paper');
  room('r-bed3', 'Спальня малая', 1.5, 8.9, 10.14, 'oak', '#f4f2ec');
  room('r-wc', 'Санузел', 0.87, 4.7, 1.56, 'tile', '#bcd9dc', 'tile');
  room('r-bath', 'Ванная', 0.87, 6.1, 3.2, 'tile', '#bcd9dc', 'tile');
  const item = (type, x, y, r = 0) => st.items.push({ id: uid(st, 'i'), type, x, y, r });
  item('closet', 0.8675, 0.28); item('bench', 0.87, 3.96, 2);
  item('kitchen', 3.6, 0.31); item('fridge', 5.46, 0.34); item('dining', 4.55, 2.0);
  item('toilet', 0.35, 4.6, 3);
  item('bath', 0.8675, 6.71, 2); item('basin', 0.24, 5.72, 3);
  item('rug', 5.0, 4.75); item('bed1', 4.15, 3.55, 3); item('desk', 6.64, 4.8, 1); item('wardrobe', 5.6, 5.76, 2);
  item('rug', 5.1, 9.2, 1); item('bed2', 5.9, 9.2, 1); item('stand', 6.72, 8.1, 1); item('stand', 6.72, 10.28, 1);
  item('wardrobe', 3.43, 8.9, 3); item('plant', 6.6, 6.52);
  item('rug', 1.65, 8.9, 1); item('sofa', 0.47, 8.9, 3); item('tv', 2.8, 9.0, 1); item('plant', 2.7, 10.2);
  for (const o of st.ops) if (o.kind === 'window' || o.kind === 'glass') o.curtain = 'open';
  const tint = [[1.28, '#7fa3b3'], [2.13, '#7fa3b3'], [4.8, '#e3b22b'], [7.34, '#3f7f9c']];
  for (const o of st.ops) if (o.curtain) { const [x, y] = opCenter(st, o); o.cloth = x > XR ? tint.find((t) => Math.abs(t[0] - y) < 0.05)[1] : x > XM ? '#3f7f9c' : '#c9775a'; }
  hangPictures(st);
  syncRooms(st);
  return st;
}

/** Картины по умолчанию; x, y у стены, r задаёт, к какой стене прижата спинка. */
export function hangPictures(st) {
  for (const [type, x, y, r] of [['art-sea', 4.55, 2.95, 2], ['art-shapes', 3.0, 3.8, 1], ['art-leaves', 0.02, 2.05, 3], ['art-geo', 5.9, 3.09, 0], ['art-cat', 4.15, 3.09, 0],
    ['art-hills', 6.93, 9.2, 1], ['art-city', 5.2, 6.18, 0], ['art-shapes', 0.02, 8.5, 3], ['art-geo', 0.02, 9.4, 3], ['art-lemons', 0.87, 5.26, 0]]) {
    const n = nearestWall(st, x, y, 0.1);
    if (n && !st.ops.some((o) => o.wall === n.w.id && Math.abs(o.pos - n.s) < o.w / 2 + 0.3)) st.items.push({ id: uid(st, 'i'), type, x, y, r, z: 1.55, s: 1 });
  }
  st.v = 2;
}
/** Прижимает картину к ближайшей стене. false, если рядом стены нет. */
export function snapPicture(st, F, i, half, max) {
  const n = nearestWall(st, i.x, i.y, max); if (!n) return false;
  const g = wallGeo(st, n.w), [lo, hi] = wallRange(st, n.w), pos = hi - lo < half * 2 ? (lo + hi) / 2 : Math.max(lo + half, Math.min(hi - half, n.s));
  let k = Math.sign((i.y - g.a[1]) * g.ux - (i.x - g.a[0]) * g.uy) || 1;
  const spot = (q, d) => [g.a[0] + g.ux * pos - g.uy * q * d, g.a[1] + g.uy * pos + g.ux * q * d];
  const free = (q) => { const p = spot(q, n.w.t / 2 + 0.05); return F.rooms.some((f) => inside(f.pts, p[0], p[1])); };
  if (!free(k) && free(-k)) k = -k;
  [i.x, i.y] = spot(k, n.w.t / 2 + 0.02);
  const nx = -g.uy * k, ny = g.ux * k;
  i.r = Math.abs(nx) > Math.abs(ny) ? (nx < 0 ? 1 : 3) : ny > 0 ? 0 : 2;
  return true;
}
