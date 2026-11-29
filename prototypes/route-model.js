// Wirepath route view prototype: sample house, attic router, segments, conduit suggestion.
// Plan coordinates in metres: x to the east, y to the south, z up. Origin = top-left interior corner.

export const CEILING = 2.7;
export const ATTIC = 2.95;
export const BOX_Z = 2.4;
export const FOOT = { x0: 0, x1: 14.7, y0: 0, y1: 9.1 };
export const RIDGE_Y = 4.55;

export const ROOMS = [
  { id: 'kitchen', name: 'Kitchen and dining', x0: 0, x1: 3.2, y0: 0, y1: 5.6 },
  { id: 'living', name: 'Living', x0: 3.2, x1: 9.1, y0: 0, y1: 5.8 },
  { id: 'bed3', name: 'Bedroom 3', x0: 9.1, x1: 12.0, y0: 0, y1: 4.6 },
  { id: 'bed2', name: 'Bedroom 2', x0: 12.0, x1: 14.7, y0: 0, y1: 4.6 },
  { id: 'corridor', name: 'Corridor', x0: 9.1, x1: 14.7, y0: 4.6, y1: 5.8 },
  { id: 'laundry', name: 'Laundry', x0: 0, x1: 3.3, y0: 5.8, y1: 9.1 },
  { id: 'hall', name: 'Hallway', x0: 3.3, x1: 5.4, y0: 5.8, y1: 9.1 },
  { id: 'bath', name: 'Bathroom', x0: 5.4, x1: 9.1, y0: 5.8, y1: 9.1 },
  { id: 'bed1', name: 'Bedroom 1', x0: 9.1, x1: 14.7, y0: 5.8, y1: 9.1 },
];
export const OUTDOOR = [
  { id: 'terrace', name: 'Terrace', x0: 0.2, x1: 9.3, y0: -2.4, y1: 0 },
  { id: 'carport', name: 'Carport', x0: -3.4, x1: 0, y0: 3.2, y1: 9.1 },
];

export const AREAS = {
  trunk: [{ x0: 0, x1: 14.7, y0: 0, y1: 1.2 }, { x0: 0, x1: 14.7, y0: 7.9, y1: 9.1 }],
  avoid: [{ x0: 2.0, x1: 13.0, y0: 3.7, y1: 4.4 }],
  keepout: [{ x0: 6.2, x1: 6.8, y0: 1.2, y1: 1.8, name: 'Chimney' }, { x0: 4.0, x1: 4.6, y0: 6.5, y1: 7.1, name: 'Attic hatch' }],
};

export const CIRCUITS = [
  { id: 'L1', kind: 'Lighting', name: 'Kitchen, dining and laundry lights', breaker: 'B10' },
  { id: 'L2', kind: 'Lighting', name: 'Living, bathroom and hallway lights', breaker: 'B10' },
  { id: 'L3', kind: 'Lighting', name: 'Bedroom and corridor lights', breaker: 'B10' },
  { id: 'L4', kind: 'Lighting', name: 'Outdoor lights', breaker: 'B10' },
  { id: 'S1', kind: 'Sockets', name: 'Kitchen counter', breaker: 'B16' },
  { id: 'S2', kind: 'Sockets', name: 'Living and hallway', breaker: 'B16' },
  { id: 'S3', kind: 'Sockets', name: 'Bedrooms', breaker: 'B16' },
  { id: 'S4', kind: 'Sockets', name: 'Bathroom', breaker: 'B16' },
  { id: 'S5', kind: 'Sockets', name: 'Laundry', breaker: 'B16' },
  { id: 'D1', kind: 'Dedicated', name: 'Cooktop, 3-phase', breaker: 'B16 3P' },
  { id: 'D2', kind: 'Dedicated', name: 'Oven', breaker: 'B16' },
  { id: 'D3', kind: 'Dedicated', name: 'Washing machine', breaker: 'B16' },
  { id: 'D4', kind: 'Dedicated', name: 'Dishwasher', breaker: 'B16' },
];
export const CIRCUIT_INDEX = Object.fromEntries(CIRCUITS.map((c, i) => [c.id, i]));

// Outer diameters (mm) and corrugated conduit inner diameters (mm), from the prototype plan.
export const CABLE_OD = { '3×1.5': 9.0, '3×2.5': 10.0, '5×1.5': 10.5, '5×2.5': 11.5 };
export const CONDUITS = [['M16', 10.7], ['M20', 14.1], ['M25', 18.3], ['M32', 24.3], ['M40', 31.2], ['M50', 39.6]];

// ---------- terminals ----------
// axis: direction the wall runs in plan ('x' or 'y'); drops fan out along it.
const T = {};
function term(id, label, room, x, y, z, kind, axis, topZ) { T[id] = { id, label, room, x, y, z, kind, axis, topZ: topZ ?? z }; }

term('board', 'Board', 'hall', 3.35, 6.6, 1.5, 'board', 'y', 1.9);
const BOXES = {
  kitchen: [[3.12, 4.9], [3.12, 4.55], 'y'],
  living: [[4.6, 5.72], [4.95, 5.72], 'x'],
  hall: [[3.38, 7.4], [3.38, 7.75], 'y'],
  bath: [[5.48, 6.3], [5.48, 6.65], 'y'],
  laundry: [[3.22, 8.05], [3.22, 8.4], 'y'],
  bed3: [[10.3, 4.52], [10.65, 4.52], 'x'],
  bed2: [[13.0, 4.52], [13.35, 4.52], 'x'],
  bed1: [[11.0, 5.88], [11.35, 5.88], 'x'],
};
const roomName = id => (ROOMS.find(r => r.id === id) || OUTDOOR.find(r => r.id === id)).name;
for (const [room, [b15, b25, axis]] of Object.entries(BOXES)) {
  term(room + '.15', `${roomName(room)} box, 1.5 mm²`, room, b15[0], b15[1], BOX_Z, 'box', axis);
  term(room + '.25', `${roomName(room)} box, 2.5 mm²`, room, b25[0], b25[1], BOX_Z, 'box', axis);
}
const LIGHTS = [
  ['kitchen.La', 'kitchen', 1.6, 1.6], ['kitchen.Lb', 'kitchen', 1.6, 4.0],
  ['living.La', 'living', 5.0, 2.9], ['living.Lb', 'living', 7.6, 2.9],
  ['hall.L', 'hall', 4.35, 8.0], ['bath.L', 'bath', 7.2, 7.4], ['laundry.L', 'laundry', 1.6, 7.4],
  ['bed3.L', 'bed3', 10.55, 2.3], ['bed2.L', 'bed2', 13.35, 2.3], ['bed1.L', 'bed1', 11.9, 7.45], ['corridor.L', 'corridor', 11.9, 5.2],
];
for (const [id, room, x, y] of LIGHTS) term(id, `${roomName(room)} ceiling light`, room, x, y, CEILING, 'light', 'x');
term('terrace.L', 'Terrace wall light', 'terrace', 6.0, 0.08, 2.2, 'light-wall', 'x');
term('carport.L', 'Carport wall light', 'carport', 0.08, 6.0, 2.2, 'light-wall', 'y');
term('cooktop', 'Cooktop', 'kitchen', 0.08, 2.3, 0.8, 'device', 'y');
term('oven', 'Oven', 'kitchen', 0.08, 3.8, 0.6, 'device', 'y');
term('dishwasher', 'Dishwasher', 'kitchen', 0.08, 0.9, 0.3, 'device', 'y');
term('washer', 'Washing machine', 'laundry', 1.0, 9.02, 0.5, 'device', 'x');
export const TERMINALS = T;

// ---------- attic connections (trunk level, plus light hops via the attic) ----------
const C = [];
function conn(circuit, from, to, type, role) { C.push({ id: `${circuit}:${from}>${to}`, circuit, from, to, type, role }); }
conn('L1', 'board', 'kitchen.15', '3×1.5', 'Feeder'); conn('L1', 'kitchen.15', 'laundry.15', '3×1.5', 'Hub link');
conn('L1', 'kitchen.15', 'kitchen.La', '3×1.5', 'Light'); conn('L1', 'kitchen.La', 'kitchen.Lb', '3×1.5', 'Light');
conn('L1', 'laundry.15', 'laundry.L', '3×1.5', 'Light');
conn('L2', 'board', 'hall.15', '5×1.5', 'Feeder'); conn('L2', 'hall.15', 'living.15', '3×1.5', 'Hub link');
conn('L2', 'hall.15', 'bath.15', '3×1.5', 'Hub link'); conn('L2', 'hall.15', 'hall.L', '3×1.5', 'Light');
conn('L2', 'living.15', 'living.La', '3×1.5', 'Light'); conn('L2', 'living.La', 'living.Lb', '3×1.5', 'Light');
conn('L2', 'bath.15', 'bath.L', '3×1.5', 'Light');
conn('L3', 'board', 'bed3.15', '3×1.5', 'Feeder'); conn('L3', 'bed3.15', 'bed2.15', '3×1.5', 'Hub link');
conn('L3', 'bed3.15', 'bed1.15', '3×1.5', 'Hub link'); conn('L3', 'bed3.15', 'bed3.L', '3×1.5', 'Light');
conn('L3', 'bed2.15', 'bed2.L', '3×1.5', 'Light'); conn('L3', 'bed1.15', 'bed1.L', '3×1.5', 'Light');
conn('L3', 'bed3.15', 'corridor.L', '3×1.5', 'Light');
conn('L4', 'board', 'hall.15', '3×1.5', 'Feeder'); conn('L4', 'hall.15', 'terrace.L', '3×1.5', 'Light');
conn('L4', 'hall.15', 'carport.L', '3×1.5', 'Light');
conn('S1', 'board', 'kitchen.25', '3×2.5', 'Feeder');
conn('S2', 'board', 'hall.25', '3×2.5', 'Feeder'); conn('S2', 'hall.25', 'living.25', '3×2.5', 'Hub link');
conn('S3', 'board', 'bed3.25', '3×2.5', 'Feeder'); conn('S3', 'bed3.25', 'bed2.25', '3×2.5', 'Hub link');
conn('S3', 'bed3.25', 'bed1.25', '3×2.5', 'Hub link');
conn('S4', 'board', 'bath.25', '3×2.5', 'Feeder'); conn('S5', 'board', 'laundry.25', '3×2.5', 'Feeder');
conn('D1', 'board', 'cooktop', '5×2.5', 'Direct'); conn('D2', 'board', 'oven', '3×2.5', 'Direct');
conn('D3', 'board', 'washer', '3×2.5', 'Direct'); conn('D4', 'board', 'dishwasher', '3×2.5', 'Direct');
export const CONNECTIONS = C;

// ---------- room level: socket chains and switch stubs in the wall zones ----------
const SOCKETS = {
  'kitchen.25': ['S1', 1.1, [[0.06, 1.6], [0.06, 3.05], [0.06, 4.6]]],
  'living.25': ['S2', 0.3, [[3.26, 2.5], [5.6, 0.06], [8.0, 0.06], [9.04, 3.0]]],
  'hall.25': ['S2', 0.3, [[5.34, 8.4]]],
  'bed3.25': ['S3', 0.3, [[9.16, 2.0], [11.94, 1.2]]],
  'bed2.25': ['S3', 0.3, [[12.06, 2.0], [14.64, 1.2]]],
  'bed1.25': ['S3', 0.3, [[9.16, 7.0], [14.64, 7.0], [12.5, 9.04]]],
  'bath.25': ['S4', 0.3, [[8.0, 5.86], [9.04, 7.5]]],
  'laundry.25': ['S5', 0.3, [[0.06, 7.0], [2.0, 5.86]]],
};
const SWITCH_CIRCUIT = { kitchen: 'L1', laundry: 'L1', living: 'L2', hall: 'L2', bath: 'L2', bed3: 'L3', bed2: 'L3', bed1: 'L3' };
const SWITCH_Z = 1.05;

function perimeter(room, inset = 0.06) {
  const x0 = room.x0 + inset, x1 = room.x1 - inset, y0 = room.y0 + inset, y1 = room.y1 - inset;
  const W = x1 - x0, H = y1 - y0, P = 2 * (W + H);
  const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const cornerT = [0, W, W + H, 2 * W + H];
  const project = ([x, y]) => {
    const cx = Math.min(Math.max(x, x0), x1), cy = Math.min(Math.max(y, y0), y1);
    const d = [Math.abs(cy - y0), Math.abs(cx - x1), Math.abs(cy - y1), Math.abs(cx - x0)];
    const side = d.indexOf(Math.min(...d));
    if (side === 0) return cx - x0;
    if (side === 1) return W + (cy - y0);
    if (side === 2) return W + H + (x1 - cx);
    return 2 * W + H + (y1 - cy);
  };
  const at = t => {
    t = ((t % P) + P) % P;
    if (t <= W) return [x0 + t, y0];
    if (t <= W + H) return [x1, y0 + (t - W)];
    if (t <= 2 * W + H) return [x1 - (t - W - H), y1];
    return [x0, y1 - (t - 2 * W - H)];
  };
  // points walking from ta to tb in direction dir (+1 / -1)
  const walk = (ta, tb, dir) => {
    const pts = [at(ta)];
    let dist = dir > 0 ? ((tb - ta) % P + P) % P : ((ta - tb) % P + P) % P;
    const crossings = [];
    for (const ct of cornerT) {
      const off = dir > 0 ? ((ct - ta) % P + P) % P : ((ta - ct) % P + P) % P;
      if (off > 1e-6 && off < dist - 1e-6) crossings.push([off, ct]);
    }
    crossings.sort((a, b) => a[0] - b[0]);
    for (const [, ct] of crossings) pts.push(at(ct));
    pts.push(at(tb));
    return { pts, dist };
  };
  return { P, project, walk, corners };
}

export const WALL_RUNS = [];
for (const [boxId, [circuit, z, sockets]] of Object.entries(SOCKETS)) {
  const box = T[boxId]; const room = ROOMS.find(r => r.id === box.room);
  const per = perimeter(room);
  const tb = per.project([box.x, box.y]);
  const ts = sockets.map(s => ({ s, t: per.project(s) }));
  let best = null;
  for (const dir of [1, -1]) {
    const ordered = [...ts].sort((a, b) => dir > 0 ? (((a.t - tb) % per.P + per.P) % per.P) - (((b.t - tb) % per.P + per.P) % per.P) : (((tb - a.t) % per.P + per.P) % per.P) - (((tb - b.t) % per.P + per.P) % per.P));
    let t0 = tb, len = 0; const path = [];
    for (const o of ordered) { const w = per.walk(t0, o.t, dir); len += w.dist; path.push(...(path.length ? w.pts.slice(1) : w.pts)); t0 = o.t; }
    if (!best || len < best.len) best = { len, path, ordered };
  }
  const stubs = best.ordered.map(o => { const p = per.walk(o.t, o.t, 1).pts[0]; return [[p[0], p[1], BOX_Z], [p[0], p[1], z]]; });
  const stubLen = (BOX_Z - z);
  const length = best.len + stubLen * (2 * stubs.length - 1);
  WALL_RUNS.push({ id: `${circuit}:${boxId}:sockets`, circuit, type: '3×2.5', room: box.room, label: `Socket chain in ${roomName(box.room)}`,
    horizontal: best.path.map(([x, y]) => [x, y, BOX_Z]), stubs, length, sockets: sockets.map(([x, y]) => [x, y, z]) });
}
for (const [room, circuit] of Object.entries(SWITCH_CIRCUIT)) {
  const b = T[room + '.15'];
  WALL_RUNS.push({ id: `${circuit}:${room}:switch`, circuit, type: '3×1.5', room, label: `Switch cable in ${roomName(room)}`,
    horizontal: [], stubs: [[[b.x, b.y, BOX_Z], [b.x, b.y, SWITCH_Z]]], length: BOX_Z - SWITCH_Z, switchAt: [b.x, b.y, SWITCH_Z] });
}

// ---------- router ----------
const inRect = (x, y, r, strict = false) => strict ? (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) : (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
const uniq = arr => { const s = [...arr].map(v => Math.round(v * 100) / 100).sort((a, b) => a - b); return s.filter((v, i) => i === 0 || v - s[i - 1] > 0.005); };

function buildGrid(opts) {
  const used = new Set(); for (const c of C) { used.add(c.from); used.add(c.to); }
  const terms = [...used].map(id => T[id]);
  const xs = uniq([...Array.from({ length: 29 }, (_, i) => 0.35 + 0.5 * i), ...terms.map(t => t.x)]);
  const ys = uniq([...Array.from({ length: 18 }, (_, j) => 0.3 + 0.5 * j), ...terms.map(t => t.y)]);
  const nx = xs.length, ny = ys.length;
  const valid = new Uint8Array(nx * ny);
  const blocked = (x, y) => AREAS.keepout.some(r => inRect(x, y, r, true)) || (opts.dismissCrossings && AREAS.avoid.some(r => inRect(x, y, r, true)));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = xs[i], y = ys[j];
    valid[j * nx + i] = x > FOOT.x0 && x < FOOT.x1 && y > FOOT.y0 && y < FOOT.y1 && !blocked(x, y) ? 1 : 0;
  }
  const termNode = {};
  for (const t of terms) termNode[t.id] = ys.indexOf(Math.round(t.y * 100) / 100) * nx + xs.indexOf(Math.round(t.x * 100) / 100);
  // edges
  const adj = Array.from({ length: nx * ny }, () => []);
  const edges = new Map();
  const addEdge = (a, b, axis) => {
    const ax = xs[a % nx], ay = ys[(a / nx) | 0], bx = xs[b % nx], by = ys[(b / nx) | 0];
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    if (AREAS.keepout.some(r => inRect(mx, my, r, true))) return;
    const avoid = AREAS.avoid.some(r => inRect(mx, my, r, true));
    if (avoid && opts.dismissCrossings) return;
    const trunk = AREAS.trunk.some(r => inRect(mx, my, r));
    const len = Math.abs(bx - ax) + Math.abs(by - ay);
    const factor = avoid ? 8 : (trunk && opts.useTrunk ? 0.6 : 1);
    const key = a < b ? a + '-' + b : b + '-' + a;
    edges.set(key, { key, a: Math.min(a, b), b: Math.max(a, b), len, factor, axis, avoid });
    adj[a].push([b, key, axis]); adj[b].push([a, key, axis]);
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const n = j * nx + i; if (!valid[n]) continue;
    if (i + 1 < nx && valid[n + 1]) addEdge(n, n + 1, 0);
    if (j + 1 < ny && valid[n + nx]) addEdge(n, n + nx, 1);
  }
  const pos = n => [xs[n % nx], ys[(n / nx) | 0]];
  return { xs, ys, nx, ny, adj, edges, termNode, pos };
}

class Heap {
  constructor() { this.a = []; }
  push(v) { const a = this.a; a.push(v); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a; const top = a[0]; const last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

const BEND = 0.3, SHARED = 0.4;
function shortest(grid, usage, connId, s, t) {
  const N = grid.nx * grid.ny;
  const dist = new Float64Array(N * 3).fill(Infinity), prev = new Int32Array(N * 3).fill(-1);
  const heap = new Heap();
  dist[s * 3 + 2] = 0; heap.push([0, s * 3 + 2]);
  while (heap.size) {
    const [d, st] = heap.pop();
    if (d > dist[st]) continue;
    const n = (st / 3) | 0, dir = st % 3;
    if (n === t) {
      const path = []; let cur = st;
      while (cur !== -1) { path.push((cur / 3) | 0); cur = prev[cur]; }
      return path.reverse();
    }
    for (const [m, key, axis] of grid.adj[n]) {
      const e = grid.edges.get(key); const u = usage.get(key);
      const shared = u && (u.size > 1 || !u.has(connId));
      const cost = e.len * e.factor * (shared ? SHARED : 1) + (dir !== 2 && dir !== axis ? BEND : 0);
      const ns = m * 3 + axis, nd = d + cost;
      if (nd < dist[ns] - 1e-9) { dist[ns] = nd; prev[ns] = st; heap.push([nd, ns]); }
    }
  }
  return null;
}

const pathKeys = p => { const k = []; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i]; k.push(a < b ? a + '-' + b : b + '-' + a); } return k; };

export function route(opts) {
  const grid = buildGrid(opts);
  const board = T.board;
  const order = [...C].sort((a, b) => {
    const da = Math.abs(T[a.to].x - board.x) + Math.abs(T[a.to].y - board.y);
    const db = Math.abs(T[b.to].x - board.x) + Math.abs(T[b.to].y - board.y);
    return db - da || (a.id < b.id ? -1 : 1);
  });
  const usage = new Map(); const paths = {};
  const add = (id, p) => { for (const k of pathKeys(p)) { if (!usage.has(k)) usage.set(k, new Set()); usage.get(k).add(id); } };
  const remove = (id, p) => { for (const k of pathKeys(p)) { const u = usage.get(k); if (u) { u.delete(id); if (!u.size) usage.delete(k); } } };
  for (const c of order) {
    const p = shortest(grid, usage, c.id, grid.termNode[c.from], grid.termNode[c.to]);
    paths[c.id] = p; if (p) add(c.id, p);
  }
  let passesRun = 0;
  for (let pass = 0; pass < opts.passes; pass++) {
    let changed = false;
    for (const c of order) {
      const old = paths[c.id]; if (old) remove(c.id, old);
      const p = shortest(grid, usage, c.id, grid.termNode[c.from], grid.termNode[c.to]);
      if (p) add(c.id, p);
      if (!old || !p || old.join() !== p.join()) changed = true;
      paths[c.id] = p;
    }
    passesRun++;
    if (!changed) break;
  }
  return buildResult(grid, paths, usage, passesRun);
}

function buildResult(grid, paths, usage, passesRun) {
  const sortCables = ids => [...ids].sort((a, b) => {
    const ca = CIRCUIT_INDEX[a.split(':')[0]], cb = CIRCUIT_INDEX[b.split(':')[0]];
    return ca - cb || (a < b ? -1 : 1);
  });
  const edgeCables = new Map();
  for (const [k, set] of usage) edgeCables.set(k, sortCables(set));
  const sig = k => edgeCables.get(k).join('|');
  const termNodes = new Set(Object.values(grid.termNode));
  const nodeEdges = new Map();
  for (const k of edgeCables.keys()) { const e = grid.edges.get(k); for (const n of [e.a, e.b]) { if (!nodeEdges.has(n)) nodeEdges.set(n, []); nodeEdges.get(n).push(k); } }

  const segments = []; const edgeSeg = new Map();
  const through = (n, s) => !termNodes.has(n) && nodeEdges.get(n).length === 2 && nodeEdges.get(n).every(k => sig(k) === s);
  for (const k of [...edgeCables.keys()].sort()) {
    if (edgeSeg.has(k)) continue;
    const s = sig(k); const e = grid.edges.get(k);
    const id = segments.length;
    const keys = [k]; edgeSeg.set(k, id);
    const extend = (start, from) => {
      const nodes = [];
      let n = start, came = from;
      while (through(n, s)) {
        const next = nodeEdges.get(n).find(x => x !== came);
        if (edgeSeg.has(next)) break;
        edgeSeg.set(next, id); keys.push(next);
        const ne = grid.edges.get(next); n = ne.a === n ? ne.b : ne.a; came = next; nodes.push(n);
      }
      return nodes;
    };
    const fwd = extend(e.b, k), back = extend(e.a, k);
    const nodes = [...back.reverse(), e.a, e.b, ...fwd];
    let len = 0, avoid = false; for (const kk of keys) { const ee = grid.edges.get(kk); len += ee.len; if (ee.avoid) avoid = true; }
    const pts = nodes.map(n => grid.pos(n));
    const mid = pts[(pts.length / 2) | 0];
    const room = ROOMS.find(r => inRect(mid[0], mid[1], r));
    segments.push({ id, kind: 'attic', cables: edgeCables.get(k), length: len, nodes, pts, avoid,
      label: `Attic run above ${room ? room.name.toLowerCase() : 'the house'}` });
  }

  // drops at terminals
  const dropSeg = {};
  const termIds = Object.keys(grid.termNode).sort((a, b) => (a === 'board' ? -1 : b === 'board' ? 1 : a < b ? -1 : 1));
  for (const tid of termIds) {
    const t = T[tid];
    const cables = sortCables(C.filter(c => (c.from === tid || c.to === tid) && paths[c.id]).map(c => c.id));
    if (!cables.length) continue;
    const id = segments.length; dropSeg[tid] = id;
    segments.push({ id, kind: 'drop', cables, length: ATTIC - t.topZ, terminal: tid, label: `Drop to ${t.label.charAt(0).toLowerCase() + t.label.slice(1)}` });
  }
  // wall runs
  for (const w of WALL_RUNS) {
    const id = segments.length;
    segments.push({ id, kind: 'wall', cables: [w.id], length: w.length, wall: w, label: w.label });
  }

  // per-cable length and edge order
  const cableInfo = {};
  for (const c of C) {
    const p = paths[c.id];
    if (!p) { cableInfo[c.id] = { ...c, length: 0, routed: false }; continue; }
    const keys = pathKeys(p);
    let len = 0; for (const k of keys) len += grid.edges.get(k).len;
    len += (ATTIC - T[c.from].topZ) + (ATTIC - T[c.to].topZ);
    cableInfo[c.id] = { ...c, length: len, routed: true, path: p, keys };
  }
  for (const w of WALL_RUNS) cableInfo[w.id] = { id: w.id, circuit: w.circuit, type: w.type, role: w.stubs.length > 1 || w.horizontal.length ? 'Socket chain' : 'Switch cable', from: w.room, to: w.room, length: w.length, routed: true, wallRun: true };

  // summary
  let attic = 0, shared = 0;
  for (const [k, cs] of edgeCables) { const l = grid.edges.get(k).len * cs.length; attic += l; if (cs.length > 1) shared += l; }
  const total = Object.values(cableInfo).reduce((s, c) => s + c.length, 0);
  const crossings = segments.filter(s => s.kind === 'attic' && s.avoid).length;
  const unrouted = C.filter(c => !paths[c.id]).length;
  const perCircuit = {};
  for (const c of Object.values(cableInfo)) perCircuit[c.circuit] = (perCircuit[c.circuit] || 0) + c.length;

  return { grid, segments, edgeSeg, edgeCables, dropSeg, cableInfo, passesRun,
    summary: { total, drills: Object.keys(dropSeg).length, trunkShare: attic ? shared / attic : 0, crossings, unrouted, perCircuit } };
}

// ---------- conduit suggestion ----------
export function conduitFor(types) {
  const areaOf = t => Math.PI * (CABLE_OD[t] / 2) ** 2;
  const limit = n => (n === 1 ? 0.53 : n === 2 ? 0.31 : 0.40);
  const cables = [...types].sort((a, b) => areaOf(b) - areaOf(a));
  const total = cables.reduce((s, t) => s + areaOf(t), 0);
  const tryFit = (n, sizes) => {
    if (cables.length < n) return null;
    const groups = Array.from({ length: n }, () => ({ area: 0, count: 0 }));
    for (const t of cables) { const g = groups.reduce((m, x) => (x.area < m.area ? x : m)); g.area += areaOf(t); g.count++; }
    for (const [name, id] of sizes) {
      const A = Math.PI * (id / 2) ** 2;
      if (groups.every(g => g.area <= limit(g.count) * A)) {
        const worst = groups.reduce((m, g) => Math.max(m, g.area / A), 0);
        const lim = groups.reduce((m, g) => Math.min(m, limit(g.count)), 1);
        return { n, size: name, fill: worst, limit: lim, total };
      }
    }
    return null;
  };
  const small = CONDUITS.slice(0, 4), large = CONDUITS.slice(4);
  for (let n = 1; n <= 4; n++) { const r = tryFit(n, small); if (r) return r; }
  for (let n = 1; n <= 4; n++) { const r = tryFit(n, large); if (r) return r; }
  return { n: 0, size: null, total };
}
