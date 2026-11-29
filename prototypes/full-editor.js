/* PROTOTYPE, throw away. Wayfinder ticket #39: does the whole 2D editor hold together?
   One Workbench editor on the sample house with every Milestone 2 tool, the start screen, save and Snapshot
   states, warnings and the proposed keyboard shortcuts. Scenarios (start screen, zip mode, save failure, ...)
   switch with the bottom bar or Shift + left / right. Press ? for the shortcut sheet.
   Run from the repo root: python3 -m http.server 8765, open http://localhost:8765/prototypes/full-editor.html
   Shortcuts cuts: room loops for L-shaped rooms are hand-listed; dividers don't split rooms here;
   one Level only; the engine is faked in this file. */

// ---------- units ----------
const SCALE = 5.5 / 232;                  // metres per underlay px (Bedroom 1's 5.50 m wall)
const PXCM = 1 / (SCALE * 100);
const cm = (px) => px * SCALE * 100;
const mm2px = (mm) => mm / 1000 / SCALE;
const px2mm = (px) => px * SCALE * 1000;
const DMIN = 5 * PXCM, DMAX = 70 * PXCM, JUNCTION = 70 * PXCM;
const PRESETS = [10, 12, 20, 25, 30, 38, 50];
const IMG = "../docs/example-floorplan.png", IW = 800, IH = 595;
const CEILING = 2500, PLANE = 2750;
const GRID = 0.1 / SCALE;                 // 10 cm

// ---------- vectors ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1], cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const len = (a) => Math.hypot(a[0], a[1]), dist = (a, b) => len(sub(a, b));
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const near = (a, b, e = 0.5) => dist(a, b) < e;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function segDist(p, a, b) { const d = sub(b, a), L2 = dot(d, d) || 1; const t = clamp(dot(sub(p, a), d) / L2, 0, 1); const q = add(a, mul(d, t)); return [dist(p, q), q, t]; }
function lineX(a1, u1, a2, u2) { const c = cross(u1, u2); if (Math.abs(c) < 1e-6) return null; const t = cross(sub(a2, a1), u2) / c; return add(a1, mul(u1, t)); }
function pointInPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c; } return c; }
const polyArea = (poly) => Math.abs(poly.reduce((s, p, i) => s + cross(p, poly[(i + 1) % poly.length]), 0) / 2);
function centroid(poly) { let a = 0, x = 0, y = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], c = cross(p, q); a += c; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; }); return a ? [x / (3 * a), y / (3 * a)] : poly[0]; }
function segsCross(a, b, c, d) { const o = (p, q, r) => Math.sign(cross(sub(q, p), sub(r, p))); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; }
// lengths: stored in mm, shown and typed in the project unit; "600", "60cm", "0.6m" all mean 600 mm when the unit is mm
const UNITS = { mm: "mm", cm: "cm", m: "m" };
const UNIT_MM = { mm: 1, cm: 10, m: 1000 };
function fmtLen(mm) {
  const u = S.unit;
  if (u === "mm") return `${Math.round(mm)} mm`;
  if (u === "cm") return `${(Math.round(mm) / 10).toFixed(1).replace(/\.0$/, "")} cm`;
  return `${(mm / 1000).toFixed(2)} m`;
}
function parseLen(v) { // number with an optional unit; a bare number is in the project unit
  const m = String(v).trim().replace(",", ".").match(/^(-?\d*\.?\d+)\s*(mm|cm|m)?$/i);
  if (!m) return null;
  return parseFloat(m[1]) * UNIT_MM[(m[2] || S.unit).toLowerCase()];
}
const fmtM = (px) => fmtLen(px * SCALE * 1000);
const fmtMM = (mm) => fmtLen(mm);
const RECT = (x1, y1, x2, y2) => [[[x1, y1], [x2, y1]], [[x2, y1], [x2, y2]], [[x2, y2], [x1, y2]], [[x1, y2], [x1, y1]]];

// ---------- catalog ----------
const ROOM_TYPES = { living: "Living", kitchen: "Kitchen", bedroom: "Bedroom", bathroom: "Bathroom", laundry: "Laundry", hallway: "Hallway", office: "Office", storage: "Storage", other: "Room" };
const DEV = {
  light: { name: "Ceiling light", group: "Lights", mounts: ["ceiling"] },
  walllight: { name: "Wall light", group: "Lights", mounts: ["wall", "exterior"], h: 2000 },
  smoke: { name: "Smoke alarm", group: "Lights", mounts: ["ceiling"] },
  socket: { name: "Socket", group: "Sockets", mounts: ["wall", "exterior"], h: 300 },
  socket2: { name: "Double socket", group: "Sockets", mounts: ["wall"], h: 300, gang: 2 },
  data: { name: "Network outlet", group: "Sockets", mounts: ["wall"], h: 300 },
  switch: { name: "Switch", group: "Switches", mounts: ["wall"], h: 1050 },
  switch2: { name: "Two-way switch", group: "Switches", mounts: ["wall"], h: 1050 },
  board: { name: "Main board", group: "Board", mounts: ["wall"], h: 1400 },
};
const OPS = {
  door90: { name: "Door 90", kind: "door", w: 900, h: 2100, sill: 0, hinge: "left" },
  door80: { name: "Door 80", kind: "door", w: 800, h: 2100, sill: 0, hinge: "left" },
  passage: { name: "Passage", kind: "door", w: 900, h: 2100, sill: 0, hinge: "none" },
  win120: { name: "Window 120", kind: "window", w: 1200, h: 1200, sill: 900, hinge: "left" },
  win60: { name: "Window 60", kind: "window", w: 600, h: 1200, sill: 900, hinge: "left" },
  patio: { name: "Patio door", kind: "window", w: 900, h: 2100, sill: 0, hinge: "left" },
  fixed: { name: "Fixed glazing", kind: "window", w: 1200, h: 1200, sill: 900, hinge: "none" },
};
const AREA = { trunk: "Trunk area", avoid: "Avoid area", keepout: "Keep-out area" };

// ---------- plans ----------
const SAMPLE_SEGS = [...RECT(133, 153, 788, 557), ...RECT(145, 165, 778, 545),
  [[533, 165], [533, 360]], [[533, 360], [778, 360]], [[543, 165], [543, 352]], [[543, 352], [660, 352]], [[660, 165], [660, 352]], [[668, 165], [668, 352]], [[668, 352], [778, 352]],
  [[378, 405], [778, 405]], [[386, 413], [778, 413]], [[378, 405], [378, 545]], [[386, 413], [386, 545]], [[546, 413], [546, 545]],
  [[145, 400], [285, 400]], [[145, 408], [285, 408]], [[293, 310], [293, 545]], [[285, 310], [285, 545]]];
const LIVING = [[285, 165], [533, 165], [533, 360], [778, 360], [778, 405], [378, 405], [378, 545], [293, 545], [293, 310], [285, 310]];
const LOOPS = [LIVING]; // hand-listed non-rectangular loops the Room tool can find
function samplePlan(withFurnish = true) {
  const faces = SAMPLE_SEGS.map((s, i) => ({ id: "wf-" + (i + 1), a: [...s[0]], b: [...s[1]] }));
  const room = (id, type, num, poly, lp) => ({ id, type, num, name: null, named: false, poly, lp });
  const p = {
    faces, dividers: [{ id: "dv-1", pts: [[285, 165], [285, 310]] }],
    rooms: [
      room("rm-1", "living", null, LIVING, [410, 300]),
      room("rm-2", "kitchen", null, [[145, 165], [285, 165], [285, 400], [145, 400]]),
      room("rm-3", "bedroom", 3, [[543, 165], [660, 165], [660, 352], [543, 352]]),
      room("rm-4", "bedroom", 2, [[668, 165], [778, 165], [778, 352], [668, 352]]),
      room("rm-5", "bathroom", null, [[386, 413], [546, 413], [546, 545], [386, 545]]),
      room("rm-6", "bedroom", 1, [[546, 413], [778, 413], [778, 545], [546, 545]]),
    ],
    openings: [], devices: [], eaves: ["wf-1", "wf-3"], areas: [],
    roof: { kind: "gable", pitch: 35, knee: 300 }, outdoorName: "Outdoor",
    seq: { wf: 24, dv: 1, rm: 6, op: 0, de: 0, ar: 0 }, counters: { living: 1, kitchen: 1, bedroom: 3, bathroom: 1 },
  };
  if (!withFurnish) return p;
  const op = (face, type, t0, swing = "clicked", hinge) => p.openings.push({ id: "op-" + ++p.seq.op, face, type, t0, w: mm2px(OPS[type].w), swing, ov: hinge ? { hinge } : {} });
  op("wf-1", "win120", 42, "partner"); op("wf-1", "win120", 257, "partner"); op("wf-1", "win120", 440, "partner"); op("wf-1", "win120", 560, "partner");
  op("wf-3", "door90", 443, "partner"); op("wf-12", "door80", 38, "partner", "right"); op("wf-15", "door80", 48, "partner");
  op("wf-17", "door80", 55); op("wf-17", "door80", 195, "clicked", "right"); op("wf-3", "win60", 70, "partner"); op("wf-3", "win120", 160, "partner");
  const de = (type, at, extra = {}) => p.devices.push({ id: "de-" + ++p.seq.de, type, ...(Array.isArray(at) ? { pos: at } : at), ov: {}, ...extra });
  de("light", [410, 260]); de("light", [650, 382]); de("light", [215, 320]); de("light", [600, 300]); de("light", [723, 300]); de("light", [466, 505]); de("light", [662, 505]);
  de("smoke", [470, 382]);
  de("socket2", { face: "wf-5", off: 185 }); de("switch", { face: "wf-9", off: 170 }); de("socket2", { face: "wf-8", off: 315 });
  de("socket", { face: "wf-11", off: 135 }); de("switch", { face: "wf-12", off: 82 }); de("socket", { face: "wf-7", off: 78 });
  de("socket", { face: "wf-22", off: 60 }); de("walllight", { face: "wf-3", off: 400 }, { ov: { h: 2200 } });
  p.areas.push({ id: "ar-1", kind: "trunk", poly: [[160, 340], [770, 340], [770, 372], [160, 372]] });
  p.areas.push({ id: "ar-2", kind: "keepout", poly: [[600, 365], [625, 365], [625, 390], [600, 390]] });
  p.seq.ar = 2;
  return p;
}
function emptyPlan() { return { faces: [], dividers: [], rooms: [], openings: [], devices: [], eaves: [], areas: [], roof: { kind: "gable", pitch: 35, knee: 300 }, outdoorName: "Outdoor", seq: { wf: 0, dv: 0, rm: 0, op: 0, de: 0, ar: 0 }, counters: {} }; }
function shellPlan() { const p = emptyPlan(); p.faces = SAMPLE_SEGS.slice(0, 8).map((s, i) => ({ id: "wf-" + (i + 1), a: [...s[0]], b: [...s[1]] })); p.seq.wf = 8; p.eaves = ["wf-1", "wf-3"]; return p; }

// ---------- state ----------
const SCENES = [
  { id: "start", name: "Start screen, Chromium" },
  { id: "start-zip", name: "Start screen, Firefox and Safari" },
  { id: "folder", name: "Editor, folder autosave" },
  { id: "zip", name: "Editor, zip in memory" },
  { id: "failed", name: "Editor, autosave failed" },
  { id: "conflict", name: "Editor, plan.json changed on disk" },
  { id: "upgraded", name: "Editor, opened an older file" },
  { id: "error", name: "Project won't open" },
];
const S = {
  scene: "folder", mode: "folder", save: "saved", dirty: false, conflictPending: false,
  view: "floor", tool: "select", wallMode: "pair",
  plan: samplePlan(), history: [], future: [],
  sel: null, hover: null, cursor: null, snap: null, draft: null, drag: null, typed: "",
  armOp: "door90", armDev: null, opHinge: null, opFlip: false, preset: 20,
  pop: null, dialog: null, sheet: false, flash: null, alt: false, shift: false, space: false,
  vb: { x: 40, y: 40, w: 760, h: 560 }, unit: "mm", headroom: true, moveImage: false,
  cal: { len: 5.5, measured: 3.13, typed: 3.1 },
  snaps: [], from: "v3", changedSince: false, focusType: false,
};
const plan = () => S.plan;
const newId = (k, pre) => pre + "-" + ++plan().seq[k];
const faceById = (id) => plan().faces.find((f) => f.id === id);
const roomById = (id) => plan().rooms.find((r) => r.id === id);
function freshSnaps() {
  const at = (d) => d;
  S.snaps = [
    { name: "v3", parent: "v2", date: "28 Nov, 21:40", plan: JSON.stringify(samplePlan()) },
    { name: "v2", parent: "v1", date: "27 Nov, 18:05", plan: JSON.stringify(samplePlan(false)) },
    { name: "v1", parent: null, date: "26 Nov, 20:12", plan: JSON.stringify(shellPlan()) },
  ].map(at);
  S.from = "v3"; S.changedSince = false;
}
function commit(mut) {
  S.history.push(JSON.stringify(S.plan)); if (S.history.length > 200) S.history.shift(); S.future = [];
  mut(); S.changedSince = true; afterChange();
}
function afterChange() {
  if (S.mode === "zip") { S.dirty = true; return; }
  if (S.save === "failed") return;
  if (S.conflictPending) { S.conflictPending = false; S.dialog = { kind: "conflict" }; return; }
  S.save = "saving"; clearTimeout(afterChange.t); afterChange.t = setTimeout(() => { S.save = "saved"; renderStatus(); }, 1000);
}
function undo() { if (!S.history.length) return; S.future.push(JSON.stringify(S.plan)); S.plan = JSON.parse(S.history.pop()); fixSel(); afterChange(); }
function redo() { if (!S.future.length) return; S.history.push(JSON.stringify(S.plan)); S.plan = JSON.parse(S.future.pop()); fixSel(); afterChange(); }
function fixSel() { if (S.sel && !selObj()) S.sel = null; }
function flash(text, kind = "refused") { S.flash = { text, kind }; clearTimeout(flash.t); flash.t = setTimeout(() => { S.flash = null; renderStatus(); }, 3500); renderStatus(); }

// ---------- pairing: parallel faces 5 to 70 cm apart, nearest wins along each stretch ----------
function pairing(faces) {
  const info = faces.filter((f) => dist(f.a, f.b) > 0.5).map((f) => { const u = unit(sub(f.b, f.a)); return { f, L: dist(f.a, f.b), u, n: [-u[1], u[0]] }; });
  const persp = new Map(), stretches = [];
  for (const F of info) {
    const cands = [];
    for (const G of info) {
      if (G === F || Math.abs(cross(F.u, G.u)) > 0.035) continue;
      const s = dot(sub(mul(add(G.f.a, G.f.b), 0.5), F.f.a), F.n), d = Math.abs(s);
      if (d < DMIN || d > DMAX) continue;
      const t1 = dot(sub(G.f.a, F.f.a), F.u), t2 = dot(sub(G.f.b, F.f.a), F.u);
      const lo = Math.max(0, Math.min(t1, t2)), hi = Math.min(F.L, Math.max(t1, t2));
      if (hi - lo > 1) cands.push({ G, s, d, lo, hi });
    }
    const cuts = [...new Set([0, F.L, ...cands.flatMap((c) => [c.lo, c.hi])])].sort((x, y) => x - y);
    const runs = [];
    for (let k = 0; k < cuts.length - 1; k++) {
      const a = cuts[k], b = cuts[k + 1]; if (b - a < 0.01) continue;
      const m = (a + b) / 2; let best = null;
      for (const c of cands) if (c.lo <= m && m <= c.hi && (!best || c.d < best.d)) best = c;
      const last = runs[runs.length - 1];
      if (last && last.c === best) last.b = b; else runs.push({ a, b, c: best });
    }
    for (const r of runs) {
      if (r.c) {
        const key = [F.f.id, r.c.G.f.id].sort().join("|");
        const p1 = add(F.f.a, mul(F.u, r.a)), p2 = add(F.f.a, mul(F.u, r.b));
        const wall = { key, from: F.f.id, faces: [F.f.id, r.c.G.f.id], poly: [p1, p2, add(p2, mul(F.n, r.c.s)), add(p1, mul(F.n, r.c.s))], t: Math.round(cm(r.c.d)), len: r.b - r.a, mid: add(mul(add(p1, p2), 0.5), mul(F.n, r.c.s / 2)) };
        if (!persp.has(key)) persp.set(key, []);
        persp.get(key).push(wall);
      } else if (r.b - r.a > JUNCTION) stretches.push({ id: F.f.id, a: add(F.f.a, mul(F.u, r.a)), b: add(F.f.a, mul(F.u, r.b)), len: r.b - r.a });
    }
  }
  const walls = [];
  for (const [key, list] of persp) { const low = key.split("|")[0]; const mine = list.filter((w) => w.from === low); (mine.length ? mine : list).forEach((w, i) => walls.push({ ...w, id: "wall:" + key + (i ? "#" + i : "") })); }
  return { walls, stretches };
}
let P = { walls: [], stretches: [] };

// ---------- derived geometry ----------
const faceGeo = (f) => { const u = unit(sub(f.b, f.a)); return { u, n: [-u[1], u[0]], L: dist(f.a, f.b) }; };
// every stored point a geometry edit must carry along: face ends, divider corners, room corners
function refsWhere(pred) {
  const out = [], pl = plan();
  for (const f of pl.faces) for (const k of ["a", "b"]) if (pred(f[k])) out.push([f, k]);
  for (const d of pl.dividers) d.pts.forEach((q, i) => { if (pred(q)) out.push([d.pts, i]); });
  for (const r of pl.rooms) r.poly.forEach((q, i) => { if (pred(q)) out.push([r.poly, i]); });
  return out.map(([o, k]) => ({ o, k, orig: [...o[k]] }));
}
const shiftRefs = (refs, d) => refs.forEach((r) => { r.o[r.k] = add(r.orig, d); });
const onFaceRefs = (f) => refsWhere((q) => segDist(q, f.a, f.b)[0] < 0.6); // its ends plus T-junctions sitting on it
const moveFaceParallel = (f, d) => shiftRefs(onFaceRefs(f), d);
const movePointTo = (p, q) => shiftRefs(refsWhere((x) => near(x, p, 0.6)), sub(q, p));
const faceAngle = (f) => { const a = (Math.atan2(-(f.b[1] - f.a[1]), f.b[0] - f.a[0]) * 180) / Math.PI; return (a + 360) % 360; };
function keepFaceOf(w) { const ids = w.faces; if (ids.includes(S.wallKeep)) return S.wallKeep; return ids.find((id) => !roomSide(faceById(id)).outer) || ids[0]; }
// a point moving along one direction snaps where it meets another face's line (or its extension),
// or where it lines up with a corner that isn't moving
function snapAlong(origin, u, t, movingPts, skipIds) {
  if (S.alt) return { t, kind: null };
  const r = R(); let best = null;
  const consider = (tt, rank, kind, guide) => { const d = Math.abs(tt - t); if (d < r && (!best || d + rank < best.d + best.rank)) best = { d, rank, t: tt, kind, guide }; };
  const moving = (q) => movingPts.some((m) => near(m, q, 0.6));
  for (const f of plan().faces) {
    if (skipIds.has(f.id)) continue; const fu = unit(sub(f.b, f.a));
    if (Math.abs(cross(u, fu)) < 0.05) continue;
    const x = lineX(origin, u, f.a, fu); if (!x) continue;
    const on = segDist(x, f.a, f.b)[0] < 0.5;
    consider(dot(sub(x, origin), u), on ? 0 : 0.5, (on ? "On " : "In line with ") + f.id, on ? null : { from: dist(x, f.a) < dist(x, f.b) ? f.a : f.b });
  }
  for (const q of plan().faces.flatMap((f) => [f.a, f.b]).concat(plan().dividers.flatMap((d) => d.pts))) {
    if (moving(q)) continue;
    consider(dot(sub(q, origin), u), 1, "aligned with a corner", { from: q });
  }
  return best || { t, kind: null };
}
// corner drag: near the line of an attached face the corner slides along it and the room's own stretch of each
// other attached face shifts parallel (split at the nearest junction, with a step face), so the room stays square
// and the rest of the house stays put; past the tolerance the corner moves alone
function localSeg(f, hold) {
  const pl = plan(), g = faceGeo(f), atA = near(f.a, hold, 0.6), tHold = atA ? 0 : g.L;
  const pts = pl.faces.filter((o) => o !== f).flatMap((o) => [o.a, o.b]).concat(pl.dividers.flatMap((d) => d.pts));
  let tJ = null;
  for (const q of pts) { const [d, , t] = segDist(q, f.a, f.b); const tt = t * g.L; if (d > 0.6 || tt < 0.6 || tt > g.L - 0.6) continue; if (tJ == null || Math.abs(tt - tHold) < Math.abs(tJ - tHold)) tJ = tt; }
  return { atA, tJ, J: tJ == null ? null : add(f.a, mul(g.u, tJ)) };
}
function applyLocalCorner(hold, delta, others, locals) {
  const pl = plan(), moves = []; // [refs, vector]
  others.forEach((b, i) => {
    const f = b.f, L = locals[i], g = faceGeo(f), d = mul(g.n, dot(delta, g.n)); // each face only shifts across itself, so it stays parallel
    if (len(d) < 0.01) return;
    if (!L.J) { moves.push([onFaceRefs(f).filter((r) => !near(r.orig, hold, 0.6)), d]); return; }
    const mid = mul(add(hold, L.J), 0.5);
    const rooms = pl.rooms.filter((r) => [1, -1].some((k) => pointInPoly(add(mid, mul(g.n, 3 * k)), r.poly)));
    const nf = { id: newId("wf", "wf"), a: [...L.J], b: [...f.b] }; f.b = [...L.J]; pl.faces.push(nf);
    for (const o of pl.openings) if (o.face === f.id && o.t0 + o.w / 2 > L.tJ) { o.face = nf.id; o.t0 -= L.tJ; }
    for (const dv of pl.devices) if (dv.face === f.id && dv.off > L.tJ) { dv.face = nf.id; dv.off -= L.tJ; }
    if (pl.eaves.includes(f.id)) pl.eaves.push(nf.id);
    const moving = L.atA ? f : nf, jKey = L.atA ? "b" : "a", refs = [{ o: moving, k: jKey, orig: [...moving[jKey]] }];
    for (const r of rooms) r.poly.forEach((q, k) => { if (!near(q, hold, 0.6) && (near(q, L.J, 0.6) || segDist(q, hold, L.J)[0] < 0.6)) refs.push({ o: r.poly, k, orig: [...q] }); });
    moves.push([refs, d]);
    pl.faces.push({ id: newId("wf", "wf"), a: [...L.J], b: add(L.J, d) }); // the step back to the rest of the face
  });
  moves.push([refsWhere((q) => near(q, hold, 0.6)), delta]);
  for (const [refs, d] of moves) shiftRefs(refs, d);
}
// corner drag: the corner follows the cursor and every attached face stays parallel to where it was
// (only the local room's stretch moves); Shift frees the corner so the faces rotate
function cornerMove(p, D) {
  S.plan = JSON.parse(D.base);
  const pl = plan(), hold = D.hold, T = 12 / K;
  const att = pl.faces.filter((f) => dist(f.a, f.b) > 1 && (near(f.a, hold, 0.6) || near(f.b, hold, 0.6))).map((f) => ({ f, u: unit(sub(hold, near(f.a, hold, 0.6) ? f.b : f.a)) }));
  const skip = att.map((a) => a.f.id);
  let sn = S.alt ? { p, kind: "Snap off (Alt)", guides: [] } : snap(p, null, { skip });
  if (!S.alt && sn.kind === "Free") { // hold one direction exactly when the drag runs along a wall
    let best = null; for (const a of att) { const q = add(hold, mul(a.u, dot(sub(p, hold), a.u))), d = dist(q, p); if (d < T && (!best || d < best.d)) best = { d, q, a }; }
    if (best) sn = { p: best.q, kind: "along " + best.a.f.id, guides: [[hold, add(best.q, mul(best.a.u, 40 / K))]] };
  }
  const delta = sub(sn.p, hold);
  if (S.shift) { shiftRefs(refsWhere((q) => near(q, hold, 0.6)), delta); return { ...sn, kind: "Free corner (Shift), " + sn.kind.toLowerCase() }; }
  const others = att, locals = others.map((b) => localSeg(b.f, hold));
  if (len(delta) > 0.01) applyLocalCorner(hold, delta, others, locals);
  return { ...sn, kind: "Walls kept parallel" + (locals.some((l) => l.J) ? ", this room only" : "") + (sn.kind && sn.kind !== "Free" ? ", " + sn.kind.toLowerCase() : "") };
}

const inBand = (q) => P.walls.some((w) => pointInPoly(q, w.poly));
function rayHits(q, dir) {
  for (const f of plan().faces) {
    const d = sub(f.b, f.a), c = cross(dir, d); if (Math.abs(c) < 1e-9) continue;
    const t = cross(sub(f.a, q), d) / c, s = cross(sub(f.a, q), dir) / c;
    if (t > 0.01 && s >= 0 && s <= 1) return true;
  }
  return false;
}
const insideBuilding = (q) => plan().faces.length > 3 && [[1, 0], [-1, 0], [0, 1], [0, -1]].every((d) => rayHits(q, d));
function roomSide(f) {
  const g = faceGeo(f), m = mul(add(f.a, f.b), 0.5);
  const s = [1, -1].map((k) => { const q = add(m, mul(g.n, k * 3)); return { k, band: inBand(q), inside: insideBuilding(q) }; });
  const pick = s.find((x) => !x.band && x.inside) || s.find((x) => !x.band) || s[0];
  return { k: pick.k, n: mul(g.n, pick.k), outer: !pick.inside };
}
const roomAt = (q) => plan().rooms.find((r) => pointInPoly(q, r.poly) && !(r.holes || []).some((h) => pointInPoly(q, h)));
function outline() { // the building outline closes when the outer faces chain into one loop
  const outer = plan().faces.filter((f) => roomSide(f).outer);
  if (outer.length < 3) return null;
  const key = (p) => p.map((v) => Math.round(v)).join(",");
  const deg = new Map(); outer.forEach((f) => [f.a, f.b].forEach((p) => deg.set(key(p), (deg.get(key(p)) || 0) + 1)));
  if ([...deg.values()].some((d) => d !== 2)) return null;
  const poly = [outer[0].a], left = outer.slice(1); let cur = outer[0].b;
  while (left.length) { const i = left.findIndex((f) => key(f.a) === key(cur) || key(f.b) === key(cur)); if (i < 0) return null; const f = left.splice(i, 1)[0]; poly.push(cur); cur = key(f.a) === key(cur) ? f.b : f.a; }
  return poly;
}
function covered(p) { if (plan().faces.some((f) => segDist(p, f.a, f.b)[0] < 1.5)) return true; return plan().dividers.some((d) => d.pts.some((q, i) => i && segDist(p, d.pts[i - 1], q)[0] < 1.5)); }
function enclosed(poly) { return poly.every((p, i) => { const q = poly[(i + 1) % poly.length]; if (dist(p, q) < 12) return true; return [0.25, 0.5, 0.75].every((t) => covered(add(p, mul(sub(q, p), t)))); }); }
function rectLoopAt(p) { // nearest face in each direction, if that box is enclosed
  const hit = (dir) => { let best = Infinity; for (const f of plan().faces) { const d = sub(f.b, f.a), c = cross(dir, d); if (Math.abs(c) < 1e-9) continue; const t = cross(sub(f.a, p), d) / c, s = cross(sub(f.a, p), dir) / c; if (t > 0.5 && s >= 0 && s <= 1 && t < best) best = t; } return best; };
  const r = hit([1, 0]), l = hit([-1, 0]), d = hit([0, 1]), u = hit([0, -1]);
  if (![r, l, d, u].every(isFinite)) return null;
  const poly = [[p[0] - l, p[1] - u], [p[0] + r, p[1] - u], [p[0] + r, p[1] + d], [p[0] - l, p[1] + d]];
  if (r + l < DMAX * 1.2 || u + d < DMAX * 1.2) return null; // that's a Wall band, not a room
  return enclosed(poly) ? poly : null;
}
const roomName = (r) => (r.named ? r.name : ROOM_TYPES[r.type] + (r.num ? " " + r.num : ""));
function setRoomType(r, type) {
  if (r.type === type) return;
  const c = plan().counters; const n = (c[type] || 0) + 1; c[type] = n;
  if (n === 2) { const first = plan().rooms.find((x) => x !== r && x.type === type && !x.named && !x.num); if (first) first.num = 1; }
  r.type = type; r.num = n > 1 ? n : null;
}

// openings
const opType = (o) => OPS[o.type];
const opVal = (o, k) => (o.ov[k] ?? (k === "hinge" ? opType(o).hinge : opType(o)[k]));
function partnerParts(fid, t0, t1) {
  const f = faceById(fid), g = faceGeo(f), out = [];
  for (const w of P.walls) if (w.faces.includes(fid)) {
    const o = faceById(w.faces.find((x) => x !== fid)); const sd = dot(sub(mul(add(o.a, o.b), 0.5), f.a), g.n);
    const s1 = dot(sub(o.a, f.a), g.u), s2 = dot(sub(o.b, f.a), g.u); const lo = Math.max(t0, Math.min(s1, s2)), hi = Math.min(t1, Math.max(s1, s2));
    if (hi - lo > 0.5) out.push({ sd, oid: o.id, lo, hi, wall: w.id });
  }
  return out;
}
function opGeo(o) {
  const f = faceById(o.face); if (!f) return null; const g = faceGeo(f);
  const t0 = clamp(o.t0, 0, Math.max(0, g.L - o.w)), t1 = t0 + o.w;
  const parts = partnerParts(o.face, t0, t1); const sd = parts.length ? parts[0].sd : 0;
  const p0 = add(f.a, mul(g.u, t0)), p1 = add(f.a, mul(g.u, t1));
  return { f, g, t0, t1, sd, parts, p0, p1, q0: add(p0, mul(g.n, sd)), q1: add(p1, mul(g.n, sd)) };
}
// spans of openings that cut a face, in that face's own parameter (own openings and the partner's)
function cutsOnFace(fid) {
  const f = faceById(fid), g = faceGeo(f), out = [];
  for (const o of plan().openings) {
    const G = opGeo(o); if (!G) continue;
    if (o.face === fid) out.push({ o, lo: G.t0, hi: G.t1 });
    else if (G.parts.some((p) => p.oid === fid)) { const a = dot(sub(G.p0, f.a), g.u), b = dot(sub(G.p1, f.a), g.u); out.push({ o, lo: Math.min(a, b), hi: Math.max(a, b) }); }
  }
  return out;
}
// devices
const devVal = (d, k) => d.ov[k] ?? DEV[d.type][k];
function devGeo(d) {
  if (d.pos) return { p: d.pos, wall: false };
  const f = faceById(d.face); if (!f) return null; const g = faceGeo(f);
  const off = clamp(d.off, 0, g.L); const n = mul(g.n, d.side ?? roomSide(f).k);
  return { p: add(f.a, mul(g.u, off)), wall: true, n, ang: (Math.atan2(n[0], -n[1]) * 180) / Math.PI, f, off };
}
function devSpace(d) {
  const G = devGeo(d); if (!G) return null;
  const q = G.wall ? add(G.p, mul(G.n, 4)) : G.p;
  const r = roomAt(q); if (r) return r.id;
  return insideBuilding(q) ? null : "outdoor";
}
// headroom from the cable plane: knee + tan(pitch) x distance to the nearest eave face
function headroomAt(q) {
  const roof = plan().roof; if (roof.kind === "flat") return roof.knee;
  const eaves = plan().eaves.map(faceById).filter(Boolean); if (!eaves.length) return null;
  const d = Math.min(...eaves.map((f) => segDist(q, f.a, f.b)[0])) * SCALE * 1000;
  return roof.knee + Math.tan((roof.pitch * Math.PI) / 180) * d;
}

// ---------- warnings: derived from the plan, never stored ----------
function warnings() {
  const out = [], pl = plan();
  for (const s of P.stretches) out.push({ rule: "unpaired", sev: "warning", view: "floor", msg: `Wall face has no partner for ${fmtM(s.len)}`, ids: [s.id], at: mul(add(s.a, s.b), 0.5) });
  for (const r of pl.rooms) if (!enclosed(r.poly)) out.push({ rule: "notEnclosed", sev: "warning", view: "floor", msg: `${roomName(r)} is not enclosed`, ids: [r.id], at: r.lp || centroid(r.poly) });
  for (const d of pl.devices) {
    const G = devGeo(d); if (!G) continue;
    if (devSpace(d) === null) out.push({ rule: "deviceOutside", sev: "warning", view: "floor", msg: `${DEV[d.type].name} is outside any room`, ids: [d.id], at: G.p });
    if (G.wall) for (const c of cutsOnFace(d.face)) if (G.off > c.lo && G.off < c.hi && devVal(d, "h") >= opVal(c.o, "sill")) out.push({ rule: "deviceInOpening", sev: "warning", view: "floor", msg: `${DEV[d.type].name} sits inside ${opType(c.o).name}`, ids: [d.id, c.o.id], at: G.p });
  }
  if (!pl.devices.some((d) => d.type === "board")) out.push({ rule: "noMainBoard", sev: "info", view: "floor", msg: "No main board placed yet", ids: [], at: null });
  const pct = Math.abs(S.cal.measured - S.cal.typed) / S.cal.typed * 100;
  if (pct > 2) out.push({ rule: "checkOff", sev: "warning", view: "floor", msg: `Check measurement is ${pct.toFixed(1)} % off`, ids: ["underlay"], at: [778, 480] });
  for (const o of pl.openings) {
    const G = opGeo(o); if (!G) continue; const at = mul(add(G.p0, G.p1), 0.5);
    if (new Set(G.parts.map((p) => p.oid)).size > 1) out.push({ rule: "straddles", sev: "warning", view: "floor", msg: `${opType(o).name} straddles two Walls`, ids: [o.id, ...G.parts.map((p) => p.wall)], at });
    if (opVal(o, "sill") + opVal(o, "h") > CEILING) out.push({ rule: "tooTall", sev: "warning", view: "floor", msg: `${opType(o).name} is taller than the room`, ids: [o.id], at });
  }
  for (let i = 0; i < pl.openings.length; i++) for (let j = i + 1; j < pl.openings.length; j++) {
    const a = pl.openings[i], b = pl.openings[j]; if (a.face !== b.face) continue; const A = opGeo(a), B = opGeo(b);
    if (A && B && A.t0 < B.t1 - 0.5 && B.t0 < A.t1 - 0.5) out.push({ rule: "overlap", sev: "warning", view: "floor", msg: `${opType(a).name} and ${opType(b).name} overlap`, ids: [a.id, b.id], at: mul(add(A.p1, B.p0), 0.5) });
  }
  if (pl.roof.kind === "gable" && !pl.eaves.length && pl.faces.length) out.push({ rule: "noEaves", sev: "warning", view: "attic", msg: "Roof has no eaves", ids: [], at: null });
  for (const a of pl.areas) if (a.poly.some((q) => !insideBuilding(q))) out.push({ rule: "areaOutside", sev: "warning", view: "attic", msg: `${AREA[a.kind]} reaches outside the building`, ids: [a.id], at: centroid(a.poly) });
  return out;
}
let W = [];

// ---------- the underlay as data (wall-pair partner snap, opening jambs) ----------
let MASK = null;
function buildMask(img) {
  try {
    const c = document.createElement("canvas"); c.width = IW; c.height = IH;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0, IW, IH);
    const d = g.getImageData(0, 0, IW, IH).data, raw = new Uint8Array(IW * IH);
    for (let i = 0; i < IW * IH; i++) { const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2]; raw[i] = (r + gg + b) / 3 < 150 && Math.max(r, gg, b) - Math.min(r, gg, b) < 28 ? 1 : 0; }
    const morph = (src, er) => { const out = new Uint8Array(IW * IH); for (let y = 0; y < IH; y++) for (let x = 0; x < IW; x++) { let all = 1, any = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; const v = xx < 0 || yy < 0 || xx >= IW || yy >= IH ? 0 : src[yy * IW + xx]; all &= v; any |= v; } out[y * IW + x] = er ? all : any; } return out; };
    MASK = morph(morph(raw, true), false);
  } catch (e) { MASK = null; }
}
const M = (x, y) => (x < 0 || y < 0 || x >= IW || y >= IH ? 0 : MASK[y * IW + x]);
function partnerEdge(a, b, n, side) {
  if (!MASK) return null; const ds = [];
  for (let i = 1; i <= 5; i++) { const p = add(a, mul(sub(b, a), i / 6)); let inW = null; for (let s = 1; s <= DMAX + 2; s++) { const q = add(p, mul(n, side * s)); const v = M(Math.floor(q[0]), Math.floor(q[1])); if (inW === null) inW = v; else if (v !== inW) { ds.push(s); break; } } }
  if (ds.length < 3) return null; ds.sort((x, y) => x - y); const d = ds[Math.floor(ds.length / 2)];
  return d >= DMIN && d <= DMAX ? d : null;
}

// ---------- snapping ----------
let K = 1;
const R = () => 9 / K;
function angleSnap(p, from, base = 0) {
  const v = sub(p, from); if (len(v) < 1) return null;
  const a = Math.atan2(v[1], v[0]) - base, step = Math.PI / 4, k = Math.round(a / step), sa = k * step + base;
  if (Math.abs(a - k * step) > (5 * Math.PI) / 180) return null;
  const u = [Math.cos(sa), Math.sin(sa)], deg = (((k % 4) + 4) % 4) * 45;
  return { p: add(from, mul(u, dot(v, u))), u, label: base ? "45° steps from the wall" : deg === 0 ? "horizontal" : deg === 90 ? "vertical" : "45°" };
}
function snap(p, from, opts = {}) {
  if (S.alt) return { p, kind: "Snap off (Alt)" };
  const r = R(), guides = [];
  const others = plan().faces.filter((f) => !opts.skip?.includes(f.id));
  const pts = others.flatMap((f) => [f.a, f.b]).concat(plan().dividers.flatMap((d) => d.pts), opts.extraPts || []);
  let best = null;
  for (const q of pts) { const d = dist(p, q); if (d < r && (!best || d < best.d)) best = { d, q }; }
  if (best) return { p: best.q, kind: "Endpoint" };
  let cand = p, kind = null;
  const ang = from ? angleSnap(p, from) : null;
  if (ang && dist(ang.p, p) < r * 1.6) { cand = ang.p; kind = ang.label; guides.push([from, add(from, mul(ang.u, Math.max(dist(from, p), 1) * 3))]); }
  for (const f of others) {
    const u = unit(sub(f.b, f.a)), off = cross(u, sub(cand, f.a));
    if (Math.abs(off) < r) {
      const q = add(f.a, mul(u, dot(sub(cand, f.a), u))), [onD] = segDist(q, f.a, f.b);
      if (ang && from) { const x = lineX(from, ang.u, f.a, u); if (x && dist(x, p) < r * 2) { cand = x; kind = (onD < 0.5 ? "On face, " : "In line with face, ") + ang.label; guides.push([f.a, x]); break; } }
      else { cand = q; kind = onD < 0.5 ? "On face" : "In line with face"; if (onD >= 0.5) guides.push([f.a, q]); break; }
    }
  }
  if (!kind || ang) for (const q of pts) {
    if (Math.abs(q[0] - cand[0]) < r && (!ang || Math.abs(ang.u[0]) > 0.01)) { const c2 = ang && from ? lineX(from, ang.u, q, [0, 1]) : [q[0], cand[1]]; if (c2 && dist(c2, cand) < r) { cand = c2; kind = (kind ? kind + ", " : "") + "aligned"; guides.push([q, cand]); break; } }
    if (Math.abs(q[1] - cand[1]) < r && (!ang || Math.abs(ang.u[1]) > 0.01)) { const c2 = ang && from ? lineX(from, ang.u, q, [1, 0]) : [cand[0], q[1]]; if (c2 && dist(c2, cand) < r) { cand = c2; kind = (kind ? kind + ", " : "") + "aligned"; guides.push([q, cand]); break; } }
  }
  const onAny = others.some((f) => segDist(cand, f.a, f.b)[0] < 0.5) || plan().dividers.some((d) => d.pts.some((q, i) => i && segDist(cand, d.pts[i - 1], q)[0] < 0.5));
  if (onAny && !(kind || "").startsWith("On face")) kind = "On face" + (kind ? ", " + kind : "");
  return { p: cand, kind: kind || "Free", guides };
}
const onFaceKind = (s) => s && (s.kind.startsWith("Endpoint") || s.kind.startsWith("On face"));
function nearestFace(p, maxPx = 30 * PXCM, filter = () => true) { let best = null; for (const f of plan().faces) { if (!filter(f)) continue; const [d, q, t] = segDist(p, f.a, f.b); if (d < maxPx && (!best || d < best.d)) best = { d, q, t, f }; } return best; }
// attic snaps: area corners and edges, wall faces, headroom band lines are approximated by faces + grid, then 10 cm grid
function areaSnap(p, from) {
  if (S.alt) return { p, kind: "Snap off (Alt)" };
  const r = R();
  const corners = plan().areas.flatMap((a) => a.poly).concat(plan().faces.flatMap((f) => [f.a, f.b]), S.draft?.pts || []);
  let best = null; for (const q of corners) { const d = dist(p, q); if (d < r && (!best || d < best.d)) best = { d, q }; }
  if (best) return { p: best.q, kind: "Corner" };
  let q = p, kind = "Grid 10 cm";
  if (from && !S.shift) { const nf = nearestFace(from, 400); const base = nf ? Math.atan2(nf.f.b[1] - nf.f.a[1], nf.f.b[0] - nf.f.a[0]) % (Math.PI / 2) : 0; const a = angleSnap(p, from, base); if (a && dist(a.p, p) < r * 2) { q = a.p; kind = "Angle to wall"; } }
  for (const f of plan().faces) { const [d, qq] = segDist(q, f.a, f.b); if (d < r) return { p: qq, kind: "On face" }; }
  if (kind.startsWith("Grid")) q = [Math.round(q[0] / GRID) * GRID, Math.round(q[1] / GRID) * GRID];
  return { p: q, kind };
}

// ---------- tools ----------
const ICON = {
  select: '<path d="M5 3l10 7-5 1-2 5z"/>', pan: '<path d="M10 3v14M3 10h14M8 5l2-2 2 2M8 15l2 2 2-2M5 8l-2 2 2 2M15 8l2 2-2 2"/>',
  calibrate: '<path d="M3 13l10-10 4 4-10 10zM6 10l1.5 1.5M8.5 7.5l2 2M11 5l1.5 1.5"/>', face: '<path d="M5 15L15 5"/><circle cx="5" cy="15" r="1.6"/><circle cx="15" cy="5" r="1.6"/>',
  rect: '<rect x="4" y="5" width="12" height="10"/>', divider: '<path d="M3 10h2.5M8.5 10h3M14.5 10H17"/>', room: '<path d="M4 5l11-1 1 11-10 1z"/><path d="M8 9h4M8 12h3"/>',
  opening: '<path d="M4 16h12M5 16V5a11 11 0 0 1 11 11"/>', device: '<circle cx="10" cy="10" r="6"/><path d="M5.8 5.8l8.4 8.4M14.2 5.8l-8.4 8.4"/>',
  eave: '<path d="M2 13L10 5l8 8"/><path d="M2 16h16" stroke-width="2.4"/>', trunk: '<rect x="3" y="7" width="14" height="6"/><path d="M6 13l4-6M10 13l4-6"/>',
  avoid: '<rect x="4" y="4" width="12" height="12" stroke-dasharray="3 2"/>', keepout: '<rect x="4" y="4" width="12" height="12"/><path d="M4 4l12 12M16 4L4 16"/>',
};
const FLOOR_TOOLS = [
  [{ id: "select", key: "V", name: "Select" }, { id: "pan", key: "H", name: "Pan" }],
  [{ id: "calibrate", key: "C", name: "Calibrate" }],
  [{ id: "face", key: "W", name: "Wall face" }, { id: "rect", key: "R", name: "Rectangle room" }, { id: "divider", key: "D", name: "Room divider" }, { id: "room", key: "M", name: "Room" }],
  [{ id: "opening", key: "O", name: "Opening" }, { id: "device", key: "E", name: "Device" }],
];
const ATTIC_TOOLS = [
  [{ id: "select", key: "V", name: "Select" }, { id: "pan", key: "H", name: "Pan" }],
  [{ id: "eave", key: "E", name: "Eave face" }],
  [{ id: "trunk", key: "T", name: "Trunk area" }, { id: "avoid", key: "A", name: "Avoid area" }, { id: "keepout", key: "K", name: "Keep-out area" }],
];
const tools = () => (S.view === "attic" ? ATTIC_TOOLS : FLOOR_TOOLS).flat();
const toolName = () => tools().find((t) => t.id === S.tool)?.name || "";
const isArea = () => ["trunk", "avoid", "keepout"].includes(S.tool);

// ---------- draft geometry ----------
function draftFaces() {
  const out = [], d = S.draft, c = S.snap?.p;
  if (S.tool === "face" && S.wallMode === "single" && d) { const pts = c ? [...d.pts, c] : d.pts; for (let i = 0; i < pts.length - 1; i++) out.push({ id: "draft-" + i, a: pts[i], b: pts[i + 1] }); }
  if (S.tool === "face" && S.wallMode === "pair" && d) {
    if (d.phase === "face" && c) out.push({ id: "draft-0", a: d.a, b: c });
    if (d.phase === "partner") { out.push({ id: "draft-0", a: d.a, b: d.b }); if (d.partner) out.push({ id: "draft-1", a: d.partner.a, b: d.partner.b }); }
  }
  if (S.tool === "rect" && S.drag?.kind === "rect" && c) { const [x1, y1] = S.drag.a, [x2, y2] = c; RECT(x1, y1, x2, y2).forEach(([a, b], i) => out.push({ id: "draft-" + i, a, b })); }
  return out;
}

// ---------- render: plan ----------
const $ = (s, r = document) => r.querySelector(s);
const pts = (poly) => poly.map((q) => q.join(",")).join(" ");
const L = (cls, a, b) => `<line class="${cls}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`;
function label(p, text, cls = "") { const fs = 11 / K, w = (text.length * 6.2 + 8) / K, h = 16 / K; return `<rect class="lbl-bg" x="${p[0] - w / 2}" y="${p[1] - h / 2}" width="${w}" height="${h}" rx="${3 / K}"/><text class="lbl ${cls}" x="${p[0]}" y="${p[1]}" style="font-size:${fs}px">${text}</text>`; }
const isSel = (t, id) => S.sel?.t === t && S.sel.id === id;
const warnIds = () => new Set(W.filter((w) => w.view === S.view).flatMap((w) => w.ids));

function symbol(type) {
  switch (type) {
    case "light": return '<circle class="sym" r="7"/><path class="sym" d="M-5,-5L5,5M5,-5L-5,5"/>';
    case "smoke": return '<circle class="sym" r="7"/><circle class="sym" r="2.6"/>';
    case "walllight": return '<path class="sym" d="M0,0V-3"/><circle class="sym" cx="0" cy="-9" r="6"/><path class="sym" d="M-4.2,-13.2L4.2,-4.8M4.2,-13.2L-4.2,-4.8"/>';
    case "socket": return '<path class="sym" d="M0,0V-4M-7,-4H7M-7,-4A7,7 0 0 1 7,-4"/>';
    case "socket2": return '<path class="sym" d="M0,0V-4M-7,-4H7M-7,-4A7,7 0 0 1 7,-4M-3,-11.5V-14M3,-11.5V-14"/>';
    case "data": return '<path class="sym" d="M0,0V-3M-6,-3H6L0,-12Z"/>';
    case "switch": return '<circle class="solid" cx="0" cy="-6" r="2.6"/><path class="sym" d="M0,-6L6,-14L9,-12"/>';
    case "switch2": return '<circle class="solid" cx="0" cy="-6" r="2.6"/><path class="sym" d="M0,-6L6,-14L9,-12M0,-6L-6,-14L-9,-12"/>';
    case "board": return '<rect class="sym" x="-10" y="-8" width="20" height="8"/><path class="solid" d="M-10,0L10,-8L10,0Z"/>';
  }
  return "";
}
function devSvg(d, cls = "", wset) {
  const G = devGeo(d); if (!G) return "";
  const warn = wset?.has(d.id), sel = isSel("device", d.id), ovr = Object.keys(d.ov).length;
  const c = G.wall ? [0, -7] : [0, 0];
  let s = `<g class="dev${sel ? " is-sel" : ""} ${cls}" transform="translate(${G.p[0]} ${G.p[1]}) rotate(${G.wall ? G.ang : 0}) scale(${1 / K})">${symbol(d.type)}`;
  if (warn) s += `<circle class="ring" cx="${c[0]}" cy="${c[1]}" r="13"/>`;
  if (ovr) s += `<circle class="odot" cx="${c[0] + 9}" cy="${c[1] - 8}" r="2.6"/>`;
  s += "</g>";
  if (sel && G.wall) s += label(add(G.p, mul(G.n, 30 / K)), fmtMM(devVal(d, "h")));
  return s;
}
function opSvg(o, cls = "", wset) {
  const G = opGeo(o); if (!G) return "";
  const { g, sd, p0, p1, q0, q1 } = G, T = opType(o), hinge = opVal(o, "hinge"), w = o.w;
  const rk = roomSide(G.f).k, sk = o.swing === "clicked" ? rk : -rk, sideN = mul(g.n, sk);
  const onPartner = sd !== 0 && Math.sign(sd) === sk, b0 = onPartner ? q0 : p0, b1 = onPartner ? q1 : p1;
  let s = `<g class="op${isSel("opening", o.id) ? " is-sel" : ""}${wset?.has(o.id) ? " has-warn" : ""} ${cls}">`;
  s += sd ? `<polygon class="cut" points="${pts([p0, p1, q1, q0])}"/>` : "";
  s += L("op-line", p0, q0) + L("op-line", p1, q1);
  if (T.kind === "window") s += L("op-line", mul(add(p0, q0), 0.5), mul(add(p1, q1), 0.5));
  if (hinge !== "none") {
    const h = hinge === "left" ? b0 : b1, e = hinge === "left" ? b1 : b0, tip = add(h, mul(sideN, w));
    const sweep = cross(sub(e, h), sub(tip, h)) > 0 ? 1 : 0;
    if (T.kind === "door") s += L("op-line", h, tip);
    s += `<path class="op-arc${T.kind === "window" ? " win" : ""}" d="M${e[0]},${e[1]} A${w},${w} 0 0 ${sweep} ${tip[0]},${tip[1]}"/>`;
  }
  return s + "</g>";
}
let HD = { key: "", svg: "" };
function headroomSvg() {
  const pl = plan(), key = JSON.stringify([pl.eaves, pl.roof, pl.faces.length, pl.faces[0]?.a]);
  if (HD.key === key) return HD.svg;
  let s = ""; const step = 6;
  for (let y = 120; y < 590; y += step) for (let x = 100; x < 800; x += step) {
    const q = [x + step / 2, y + step / 2]; if (!insideBuilding(q)) continue;
    const h = headroomAt(q); if (h == null) continue;
    s += `<rect class="hd" x="${x}" y="${y}" width="${step}" height="${step}" style="fill:var(${h < 500 ? "--hd-lo" : h < 1200 ? "--hd-mid" : "--hd-hi"})"/>`;
  }
  HD = { key, svg: s }; return s;
}
const DEFS = `<defs>
  <pattern id="hatch-out" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="12" style="stroke:var(--color-accent);stroke-width:0.6;opacity:0.16"/></pattern>
  <pattern id="hatch-out-sel" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="12" style="stroke:var(--color-accent);stroke-width:0.9;opacity:0.45"/></pattern>
  <pattern id="hatch-trunk" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" style="stroke:var(--color-accent);stroke-width:0.8;opacity:0.5"/></pattern>
  <pattern id="hatch-avoid" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="14" style="stroke:var(--warn);stroke-width:0.8;opacity:0.6"/></pattern>
  <pattern id="hatch-keepout" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0,0L6,6M6,0L0,6" style="stroke:var(--keepout);stroke-width:0.7;opacity:0.7"/></pattern>
</defs>`;

function planInner() {
  const pl = plan(), attic = S.view === "attic", wset = warnIds();
  const drafts = draftFaces(), PP = drafts.length ? pairing(pl.faces.concat(drafts)) : P;
  let g = "";
  if (!attic) { const ol = outline(); if (ol) g += `<path class="outdoor${isSel("outdoor", "outdoor") ? " is-sel" : ""}" fill-rule="evenodd" d="M-400,-400H1200V1000H-400Z M${ol.map((q) => q.join(",")).join(" L")}Z"/>`; }
  if (!attic) for (const r of pl.rooms) g += `<polygon class="room${isSel("room", r.id) ? " is-sel" : ""}${S.hover === r.id ? " is-hover" : ""}" points="${pts(r.poly)}"/>`;
  if (attic && S.headroom) g += `<g shape-rendering="crispEdges">${headroomSvg()}</g>`;
  g += `<g class="${attic ? "dim" : ""}">`;
  for (const w of PP.walls) g += `<polygon class="band${w.faces.some((id) => id.startsWith("draft")) ? " band--draft" : ""}${isSel("wall", w.id) ? " is-sel" : ""}" points="${pts(w.poly)}"/>`;
  for (const f of pl.faces) { const sel = isSel("face", f.id) || (S.sel?.t === "wall" && S.sel.id.split(/[:|#]/).includes(f.id)); g += L(`face${sel ? " is-sel" : ""}${S.hover === f.id ? " is-hover" : ""}`, f.a, f.b); }
  g += "</g>";
  if (attic) for (const id of pl.eaves) { const f = faceById(id); if (f) g += L("face eave", f.a, f.b); }
  for (const f of drafts) g += L(f.id === "draft-1" && S.wallMode === "pair" ? "face--ghost" : "face--draft", f.a, f.b);
  if (!attic) {
    for (const d of pl.dividers) g += `<polyline class="divider${isSel("divider", d.id) ? " is-sel" : ""}" points="${pts(d.pts)}"/>`;
    if (S.tool === "divider" && S.draft) g += `<polyline class="divider is-sel" points="${pts([...S.draft.pts, ...(S.snap ? [S.snap.p] : [])])}"/>`;
    for (const o of pl.openings) g += opSvg(o, "", wset);
    if (S.tool === "opening" && S.prev?.ok) g += opSvg(S.prev.o, "op--draft");
    for (const s of PP.stretches) {
      g += L("stretch", s.a, s.b); const m = mul(add(s.a, s.b), 0.5);
      if (!s.id.startsWith("draft")) g += `<circle class="badge" cx="${m[0]}" cy="${m[1]}" r="${7 / K}"/><text class="badge-t" x="${m[0]}" y="${m[1] + 3.4 / K}" style="font-size:${10 / K}px">!</text>`;
      else { const n = unit([-(s.b[1] - s.a[1]), s.b[0] - s.a[0]]); g += label(add(m, mul(n, 16 / K)), "unpaired", "lbl--warn"); }
    }
    for (const r of pl.rooms) { if (!enclosed(r.poly)) g += `<polygon class="notenc" points="${pts(r.poly)}"/>`; }
    for (const r of pl.rooms) { const c = r.lp || centroid(r.poly), a = polyArea(r.poly) * SCALE * SCALE; g += `<text class="room-name" x="${c[0]}" y="${c[1] - 4 / K}" style="font-size:${12 / K}px">${roomName(r)}</text><text class="room-sub" x="${c[0]}" y="${c[1] + 11 / K}" style="font-size:${10 / K}px">${a.toFixed(1)} m²</text>`; }
    const ol = outline(); if (ol && pl.faces.length) g += `<text class="room-sub" x="${Math.min(...ol.map((q) => q[0])) + 8}" y="${Math.max(...ol.map((q) => q[1])) + 18 / K}" style="font-size:${11 / K}px;text-anchor:start">${pl.outdoorName}</text>`;
    for (const d of pl.devices) g += devSvg(d, "", wset);
    if (S.tool === "device" && S.prev?.ok) g += devSvg(S.prev.d, "dev--draft");
    for (const w of PP.walls) { const isD = w.faces.some((id) => id.startsWith("draft")); if (isD || isSel("wall", w.id) || (S.sel?.t === "face" && w.faces.includes(S.sel.id)) || (S.drag?.kind === "mid" && w.faces.includes(S.drag.id))) g += label(w.mid, fmtLen(w.t * 10), isD ? "lbl--draft" : ""); }
  }
  if (attic) {
    for (const a of pl.areas) { const sel = isSel("area", a.id); g += `<polygon class="area-fill ${a.kind}" points="${pts(a.poly)}"/><polygon class="area ${a.kind}${sel ? " is-sel" : ""}" points="${pts(a.poly)}"/>`; const c = centroid(a.poly); g += label(c, AREA[a.kind].replace(" area", ""), a.kind === "avoid" ? "lbl--warn" : ""); if (sel) a.poly.forEach((q) => { const s = 6 / K; g += `<rect class="vtx" x="${q[0] - s / 2}" y="${q[1] - s / 2}" width="${s}" height="${s}"/>`; }); }
    if (isArea() && S.draft) { const pp = [...S.draft.pts, ...(S.snap ? [S.snap.p] : [])]; g += `<polyline class="area ${S.tool}" points="${pts(pp)}"/>`; }
    if (isArea() && S.drag?.kind === "arect" && S.snap) { const [x1, y1] = S.drag.a, [x2, y2] = S.snap.p; g += `<polygon class="area ${S.tool}" points="${pts([[x1, y1], [x2, y1], [x2, y2], [x1, y2]])}"/>`; g += label([(x1 + x2) / 2, Math.min(y1, y2) - 12 / K], `${fmtM(Math.abs(x2 - x1))} × ${fmtM(Math.abs(y2 - y1))}`, "lbl--draft"); }
    if (S.tool === "eave" && S.hover) { const f = faceById(S.hover); if (f) g += L("face is-hover", f.a, f.b); }
  }
  if (S.tool === "select" && !attic) { const seen = new Set(); for (const f of pl.faces) for (const q of [f.a, f.b]) { const k = q.join(","); if (seen.has(k)) continue; seen.add(k); const s = 5 / K; g += `<rect class="vtx" x="${q[0] - s / 2}" y="${q[1] - s / 2}" width="${s}" height="${s}"/>`; }
    for (const id of new Set([S.sel?.t === "face" && S.sel.id, S.hover, S.drag?.kind === "mid" && S.drag.id].filter(Boolean))) { const f = faceById(id); if (!f) continue; const m = mul(add(f.a, f.b), 0.5), r = 5 / K; g += `<path class="mid" d="M${m[0]},${m[1] - r}L${m[0] + r},${m[1]}L${m[0]},${m[1] + r}L${m[0] - r},${m[1]}Z"/>`; }
    if (S.drag?.kind === "mid" && S.drag.moved) { const f = faceById(S.drag.id); g += label(add(mul(add(f.a, f.b), 0.5), mul(S.drag.n, 18 / K)), `${S.drag.s > 0 ? "+" : ""}${fmtLen(Math.round(cm(S.drag.s)) * 10)}`, "lbl--draft"); } }
  // live labels
  if (S.tool === "rect" && drafts.length) { g += label(add(mul(add(drafts[0].a, drafts[0].b), 0.5), [0, -14 / K]), fmtM(dist(drafts[0].a, drafts[0].b)), "lbl--draft"); g += label(add(mul(add(drafts[1].a, drafts[1].b), 0.5), [34 / K, 0]), fmtM(dist(drafts[1].a, drafts[1].b)), "lbl--draft"); }
  else if (S.tool === "face" && drafts.length && !(S.wallMode === "pair" && S.draft?.phase === "partner")) { const f = drafts[S.wallMode === "single" ? drafts.length - 1 : 0]; const n = unit([-(f.b[1] - f.a[1]), f.b[0] - f.a[0]]); g += label(add(mul(add(f.a, f.b), 0.5), mul(n, -16 / K)), S.typed && parseLen(S.typed) != null ? fmtLen(parseLen(S.typed)) : fmtM(dist(f.a, f.b)), "lbl--draft"); }
  if (S.tool === "face" && S.wallMode === "pair" && S.draft?.phase === "partner") { const d = S.draft, m = add(mul(add(d.a, d.b), 0.5), mul(d.n, d.side * (d.partner ? d.off / 2 : 0))); g += label(add(m, mul(d.n, d.side * -18 / K)), d.partner ? `${fmtLen(Math.round(cm(d.off)) * 10)}, ${d.snapKind}` : "no partner, Enter keeps a single face", d.partner ? "lbl--draft" : "lbl--warn"); }
  if (S.tool === "opening" && S.prev?.ok) { const G = opGeo(S.prev.o); if (G) { const n = mul(G.g.n, -roomSide(G.f).k * 22 / K); g += label(add(mul(add(G.f.a, G.p0), 0.5), n), fmtM(G.t0), "lbl--draft") + label(add(mul(add(G.f.b, G.p1), 0.5), n), fmtM(G.g.L - G.t1), "lbl--draft") + label(add(mul(add(G.p0, G.p1), 0.5), mul(n, -1)), fmtLen(px2mm(G.t1 - G.t0)), "lbl--draft"); } }
  if (S.tool === "device" && S.prev?.ok && S.prev.d.face) { const G = devGeo(S.prev.d), n = mul(G.n, -20 / K); g += label(add(mul(add(G.f.a, G.p), 0.5), n), fmtM(G.off), "lbl--draft") + label(add(mul(add(G.f.b, G.p), 0.5), n), fmtM(faceGeo(G.f).L - G.off), "lbl--draft"); }
  if (S.tool === "calibrate") { const A = [546, 551], B = [778, 551], C = [784, 413], D = [784, 545]; g += L("guide", A, B) + L("guide", C, D); for (const q of [A, B, C, D]) g += `<circle class="calpt" cx="${q[0]}" cy="${q[1]}" r="${6 / K}"/>`; g += label([662, 566], `A to B: ${fmtLen(S.cal.len * 1000)}`, "lbl--draft") + label([760, 479], `check ${fmtLen(S.cal.measured * 1000)}`, "lbl--draft"); }
  if (S.snap && (["face", "rect", "divider"].includes(S.tool) || isArea() || S.drag?.kind === "vertex" || S.drag?.kind === "mid")) {
    for (const [a, b] of S.snap.guides || []) g += L("guide", a, b);
    if (S.snap.kind && S.snap.kind !== "Free") { const p = S.snap.p, s = 10 / K; g += S.snap.kind === "Endpoint" || S.snap.kind === "Corner" ? `<rect class="snapmark" x="${p[0] - s / 2}" y="${p[1] - s / 2}" width="${s}" height="${s}"/>` : `<circle class="snapmark" cx="${p[0]}" cy="${p[1]}" r="${s / 2}"/>`; }
  }
  return g;
}

// ---------- render: chrome ----------
function hint() {
  if (S.space || S.tool === "pan") return "Drag to pan. Scroll to zoom. 0 fits the plan.";
  const d = S.draft;
  switch (S.tool) {
    case "select": return S.view === "attic" ? "Click an attic area. Drag it, a corner, or an edge. Double-click an edge to add a corner." : S.sel ? "Drag to move. Del removes. Esc clears the selection." : "Click anything on the plan. Drag a corner square to move it, joined faces follow.";
    case "calibrate": return "Drag A and B onto a known edge and type its length. Then check a second edge.";
    case "face": if (S.wallMode === "single") return !d ? "Single face: click corners along one side of a wall. W switches to wall pairs." : "Click the next corner. Type a length in metres. Enter or ending on a face finishes. Backspace removes a corner.";
      if (!d) return "Wall pair: click twice for one face, then set its partner. W switches to single faces.";
      return d.phase === "face" ? "Click to end this face." : "Move to the wall's other side and click. Snaps to the image edge or a preset. Type cm. Enter keeps a single face. Esc stops.";
    case "rect": return "Drag from one inner corner of a room to the opposite one. Adds four faces and the room.";
    case "divider": return !d ? "Click on a Wall face or a divider to start an open-plan split." : "Click corners. Clicking on a face or divider finishes. Backspace removes a corner.";
    case "room": return "Click inside a closed loop of inner faces to make a room. Click a room to select it.";
    case "opening": return `${OPS[S.armOp].name}: click a face to place, drag along it to set the width. F flips the swing, G cycles the hinge. Esc disarms.`;
    case "device": return S.armDev ? `${DEV[S.armDev].name}: click in a room for the ceiling, on a face for the wall. Esc disarms.` : "Pick a device type in the inspector.";
    case "eave": return "Click outer Wall faces where the roof comes down. Click again to remove.";
    default: return isArea() ? (d ? "Click corners. Click the first corner or press Enter to close. Shift frees the angle." : "Click corners for a polygon, or press and drag for a rectangle.") : "";
  }
}
function saveStatus() {
  if (S.mode === "zip") return S.dirty ? `<span class="save-ok">Unsaved changes, <button type="button" data-act="download" style="color:inherit">Download .zip</button></span>` : `<span class="save-ok">No unsaved changes</span>`;
  if (S.save === "failed") return `<span class="save-bad">Not saved: permission to the folder was revoked <button type="button" data-act="retry">Retry</button> <button type="button" data-act="download">Download .zip</button></span>`;
  if (S.save === "paused") return `<span class="save-bad">Autosave paused: plan.json changed on disk <button type="button" data-act="conflict">Decide</button></span>`;
  return `<span class="save-ok">${S.save === "saving" ? "Saving…" : "Saved"}</span>`;
}
function statusInner() {
  const n = W.filter((w) => w.sev === "warning").length, i = W.length - n;
  const label = W.length ? [n && `${n} warning${n > 1 ? "s" : ""}`, i && `${i} note`].filter(Boolean).join(", ") : "No warnings";
  const h = S.flash ? `<span class="hint ${S.flash.kind}">${S.flash.text}</span>` : `<span class="hint">${hint()}</span>`;
  return `${h}${S.typed ? `<span class="num" style="color:var(--color-ink)">Typed ${S.typed}${parseLen(S.typed) != null ? ` = ${fmtLen(parseLen(S.typed))}` : ""}</span>` : ""}
    <span class="snap">${S.snap && (["face", "rect", "divider"].includes(S.tool) || isArea() || S.drag?.kind === "vertex" || S.drag?.kind === "mid") ? S.snap.kind : ""}</span>
    <span class="num">1 m = ${(1 / SCALE).toFixed(1)} px</span>${saveStatus()}
    <button type="button" data-pop="warn" class="${W.length ? "" : "none"}" aria-expanded="${S.pop === "warn"}">${label}</button>`;
}
function renderStatus() { const s = $(".status"); if (s) s.innerHTML = statusInner(); }
function renderPlan() { const svg = $(".plan"); if (!svg) return; K = svg.getScreenCTM()?.a || 1; $("#live").innerHTML = planInner(); renderStatus(); }

const keysFor = {
  select: [["Click", "select"], ["Drag corner", "resize, walls stay parallel"], ["Shift drag corner", "free corner"], ["Drag middle", "move a face sideways"], ["Alt", "snapping off"], ["Del", "remove"], ["Esc", "clear"]],
  calibrate: [["Drag", "move point A or B"], ["Enter", "confirm the length"]],
  face: [["W", "wall pair / single face"], ["Click", "corner"], ["2 . 4 Enter", "typed length (m)"], ["2 5 Enter", "typed thickness (cm)"], ["Enter", "finish, or keep single"], ["Backspace", "remove a corner"], ["Alt", "snapping off"], ["Esc", "stop"]],
  rect: [["Drag", "corner to corner"], ["Alt", "snapping off"], ["Esc", "cancel"]],
  divider: [["Click", "corner"], ["Enter", "finish on a face"], ["Backspace", "remove a corner"], ["Esc", "cancel"]],
  room: [["Click", "make or select a room"]],
  opening: [["Click", "place catalog width"], ["Drag", "set the width"], ["F", "flip the swing"], ["G", "hinge left, right, none"], ["Alt", "snapping off"], ["Esc", "disarm"]],
  device: [["Click", "place"], ["Esc", "disarm"]],
  eave: [["Click", "toggle an eave face"]],
  area: [["Click", "corner"], ["Drag", "rectangle"], ["Enter", "close the polygon"], ["Shift", "free angle"], ["Esc", "cancel"]],
  pan: [["Drag", "pan"], ["Wheel", "zoom"], ["0", "fit"]],
};
function catalogPanel() {
  if (S.tool === "device") {
    const groups = {}; for (const [k, v] of Object.entries(DEV)) (groups[v.group] ||= []).push([k, v]);
    const hasBoard = plan().devices.some((d) => d.type === "board");
    return `<div class="catalog">${Object.entries(groups).map(([gname, list]) => `<div class="stack"><h3>${gname}</h3><ul>${list.map(([k, v]) => `<li><button class="chip" type="button" data-arm-dev="${k}" aria-pressed="${S.armDev === k}"${k === "board" && hasBoard ? " disabled title=\"One main board per project\"" : ""}><svg viewBox="-12 -16 24 24" aria-hidden="true"><g>${symbol(k)}</g></svg><span>${v.name}${v.h ? ` <span class="u">${fmtMM(v.h)}</span>` : ""}</span></button></li>`).join("")}</ul></div>`).join("")}</div>`;
  }
  if (S.tool === "opening") return `<div class="catalog"><ul>${Object.entries(OPS).map(([k, v]) => `<li><button class="chip" type="button" data-arm-op="${k}" aria-pressed="${S.armOp === k}"><span>${v.name} <span class="u">${fmtLen(v.w)} × ${fmtLen(v.h)}</span></span></button></li>`).join("")}</ul></div>`;
  return "";
}
function toolPanel() {
  const k = isArea() ? "area" : S.tool;
  return `<div class="panel-head"><h2>${toolName()}</h2><span class="u">${S.tool === "face" ? (S.wallMode === "pair" ? "wall pair" : "single face") : "tool"}</span></div>
    ${S.tool === "face" ? `<div class="seg" role="group" aria-label="Wall face mode"><button type="button" data-wallmode="pair" aria-pressed="${S.wallMode === "pair"}">Wall pair</button><button type="button" data-wallmode="single" aria-pressed="${S.wallMode === "single"}">Single face</button></div>` : ""}
    ${catalogPanel()}
    <ul class="keys">${(keysFor[k] || []).map(([a, b]) => `<li><span><kbd>${a}</kbd></span><span>${b}</span></li>`).join("")}</ul>`;
}
function levelPanel() {
  const r = plan().roof, attic = S.view === "attic";
  return `<div class="panel-head"><h2>Ground floor</h2><span class="u">Level</span></div>
    <div class="stack">
      <div class="field"><label for="lv-n">Name</label><input id="lv-n" value="Ground floor"></div>
      <div class="field"><label for="lv-e">Elevation</label><input id="lv-e" class="num" value="${fmtLen(0)}"></div>
      <div class="field"><label for="lv-c">Ceiling height</label><input id="lv-c" class="num" value="${fmtMM(CEILING)}"></div>
    </div>
    <details${attic ? " open" : ""}><summary><h3>Roof and attic</h3></summary><div class="stack">
      <div class="field"><label for="rf-k">Roof</label><select id="rf-k" data-roof="kind"><option value="gable"${r.kind === "gable" ? " selected" : ""}>Gable</option><option value="flat"${r.kind === "flat" ? " selected" : ""}>Flat</option></select></div>
      ${r.kind === "gable" ? `<div class="field"><label for="rf-p">Pitch</label><input id="rf-p" class="num" data-roof="pitch" value="${r.pitch}°"></div>` : ""}
      <div class="field"><label for="rf-w">Knee wall height</label><input id="rf-w" class="num" data-roof="knee" value="${fmtMM(r.knee)}"></div>
      <div class="field"><span class="k">Attic cable plane</span><span class="v num">${fmtMM(PLANE)} <span class="u">ceiling + 0.25</span></span></div>
      ${r.kind === "gable" ? `<div class="field"><span class="k">Eave faces</span><span class="v">${plan().eaves.length} <button class="link-btn" type="button" data-act="eavetool">Pick</button></span></div>` : ""}
      <div class="field"><label for="hd">Headroom shading</label><input id="hd" type="checkbox" data-act="headroom"${S.headroom ? " checked" : ""}></div>
      <div class="legend"><span><i style="background:var(--hd-lo)"></i>below 0.5 m, no access</span><span><i style="background:var(--hd-mid)"></i>0.5 to 1.2 m, crawl</span><span><i style="background:var(--hd-hi)"></i>above 1.2 m, walk</span></div>
    </div></details>`;
}
function underlayPanel() {
  const pct = Math.abs(S.cal.measured - S.cal.typed) / S.cal.typed * 100;
  return `<div class="panel-head"><h2>Underlay</h2><span class="u">example-floorplan.png</span></div>
    <div class="stack">
      <div class="field"><span class="k">Scale</span><span class="v num">1 m = ${(1 / SCALE).toFixed(1)} px</span></div>
      <div class="field"><span class="k">Check measurement</span><span class="v num${pct > 2 ? "" : " ok"}" style="${pct > 2 ? "color:var(--warn)" : ""}">${pct.toFixed(1)} % off</span></div>
      <div class="field"><label for="op">Opacity</label><input id="op" type="range" min="0" max="100" value="${Math.round(parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--underlay")) * 100)}" data-underlay></div>
      <div class="field"><label for="mv">Move image</label><input id="mv" type="checkbox" data-act="moveimg"${S.moveImage ? " checked" : ""}></div>
    </div>
    <div class="row-actions"><button class="btn btn--line" type="button" data-act="recal">Recalibrate</button><button class="link-btn" type="button" data-act="replace">Replace image</button><button class="link-btn" type="button" data-act="removeimg">Remove</button></div>`;
}
function warnBlock(id) {
  return W.filter((w) => w.ids.includes(id)).map((w) => `<div class="warn-box${w.sev === "info" ? " info" : ""}"><strong>${w.msg}</strong></div>`).join("");
}
const fld = (label, val, inherited, key) => `<div class="field"><span class="k">${label}</span><span class="v">${inherited ? `<span class="inh num">${val}</span>` : `<span class="ovr num">${val}</span> <button class="link-btn" type="button" data-reset="${key}">Reset</button>`}</span></div>`;
function selPanel() {
  const s = S.sel, o = selObj(); if (!o) return "";
  if (s.t === "room") {
    const area = polyArea(o.poly) * SCALE * SCALE, devs = plan().devices.filter((d) => devSpace(d) === o.id).length;
    return `<div class="panel-head"><h2>${roomName(o)}</h2><span class="u">Room</span></div>${warnBlock(o.id)}
      <div class="stack"><div class="field"><label for="rt">Room type</label><select id="rt" data-roomtype>${Object.entries(ROOM_TYPES).map(([k, v]) => `<option value="${k}"${o.type === k ? " selected" : ""}>${v}</option>`).join("")}</select></div>
      <div class="field"><label for="rn">Name</label><input id="rn" data-roomname value="${roomName(o)}"></div>
      <div class="field"><span class="k">Area</span><span class="v num">${area.toFixed(1)} m²</span></div>
      <div class="field"><span class="k">Devices</span><span class="v num">${devs}</span></div></div>`;
  }
  if (s.t === "outdoor") {
    const devs = plan().devices.filter((d) => devSpace(d) === "outdoor");
    return `<div class="panel-head"><h2>${plan().outdoorName}</h2><span class="u">Outdoor area</span></div>
      <div class="stack"><div class="field"><label for="on">Name</label><input id="on" data-outname value="${plan().outdoorName}"></div>
      <div class="field"><span class="k">Room type</span><span class="v">Outdoor <span class="u">fixed</span></span></div></div>
      <ul class="list">${devs.map((d) => `<li><button class="row" type="button" data-sel="device:${d.id}"><span>${DEV[d.type].name}</span><span class="u">${d.id}</span></button></li>`).join("") || `<li class="muted">No devices outside yet. Place them on an outer face.</li>`}</ul>`;
  }
  if (s.t === "device") {
    const T = DEV[o.type], sp = devSpace(o), G = devGeo(o);
    return `<div class="panel-head"><h2>${T.name}</h2><span class="u">${o.id}</span></div>${warnBlock(o.id)}
      <div class="stack">
        <div class="field"><label for="dt">Type</label><select id="dt" data-devtype>${Object.entries(DEV).filter(([, v]) => v.mounts.some((m) => (G.wall ? m !== "ceiling" : m === "ceiling"))).map(([k, v]) => `<option value="${k}"${o.type === k ? " selected" : ""}>${v.name}</option>`).join("")}</select></div>
        <div class="field"><span class="k">Mount</span><span class="v">${G.wall ? (sp === "outdoor" ? "Exterior wall" : "Wall") : "Ceiling"}</span></div>
        <div class="field"><span class="k">Room</span><span class="v">${sp === "outdoor" ? plan().outdoorName : sp ? roomName(roomById(sp)) : `<span style="color:var(--warn)">none</span>`} <span class="u">derived</span></span></div>
        ${G.wall ? `<div class="field"><label for="dh">Height</label><input id="dh" class="num" data-devh value="${fmtMM(devVal(o, "h"))}"></div>${o.ov.h != null ? `<div class="field"><span class="k"></span><span class="v"><span class="ovr u">overridden, catalog ${fmtMM(T.h)}</span> <button class="link-btn" type="button" data-reset="h">Reset</button></span></div>` : `<div class="field"><span class="k"></span><span class="u">from catalog</span></div>`}<div class="field"><span class="k">Offset on face</span><span class="v num">${fmtM(G.off)}</span></div>` : `<div class="field"><span class="k">Height</span><span class="v inh num">${fmtMM(CEILING)} <span class="u">ceiling</span></span></div>`}
      </div>`;
  }
  if (s.t === "opening") {
    const T = opType(o), G = opGeo(o), ov = (k) => o.ov[k] == null;
    return `<div class="panel-head"><h2>${T.name}</h2><span class="u">${T.kind}</span></div>${warnBlock(o.id)}
      <div class="stack">
        ${fld("Width", fmtLen(px2mm(o.w)), Math.abs(px2mm(o.w) - T.w) < 5, "w")}
        <div class="field"><label for="oh">Height</label><input id="oh" class="num" data-oph="h" value="${fmtMM(opVal(o, "h"))}"></div>
        <div class="field"><label for="os">Sill</label><input id="os" class="num" data-oph="sill" value="${fmtMM(opVal(o, "sill"))}"></div>
        ${["h", "sill", "hinge"].some((k) => !ov(k)) ? `<div class="field"><span class="k"></span><span class="v"><span class="ovr u">overrides set</span> <button class="link-btn" type="button" data-reset="all">Reset all</button></span></div>` : ""}
        <div class="field"><span class="k">Hinge</span><span class="seg">${["left", "right", "none"].map((h) => `<button type="button" data-hinge="${h}" aria-pressed="${opVal(o, "hinge") === h}">${h}</button>`).join("")}</span></div>
        <div class="field"><span class="k">Swing</span><span class="seg">${[["clicked", "this face"], ["partner", "far face"]].map(([k, v]) => `<button type="button" data-swing="${k}" aria-pressed="${o.swing === k}">${v}</button>`).join("")}</span></div>
        <div class="field"><span class="k">On face</span><span class="v">${o.face} <span class="u">${G.parts.length ? "cut on " + G.parts.map((p) => p.oid).join(", ") : "unpaired"}</span></span></div>
      </div>`;
  }
  if (s.t === "face") {
    const walls = P.walls.filter((w) => w.faces.includes(o.id));
    return `<div class="panel-head"><h2>Wall face</h2><span class="u">${o.id}</span></div>${warnBlock(o.id)}
      <div class="stack"><div class="field"><label for="fl">Length</label><input id="fl" class="num" data-face="len" value="${fmtM(dist(o.a, o.b))}"></div>
      <div class="field"><label for="fa">Direction</label><input id="fa" class="num" data-face="ang" value="${faceAngle(o).toFixed(1)}°"></div>
      ${walls.map((w, i) => `<div class="field"><label for="ft${i}">Wall with ${w.faces.find((x) => x !== o.id)}</label><input id="ft${i}" class="num" data-thick="${w.id}" data-keep="${o.id}" value="${fmtLen(w.t * 10)}" title="600, 60cm or 0.6m"></div>`).join("") || `<div class="field"><span class="k">Walls</span><span class="v">none</span></div>`}
      <p class="u">Type 600, 60cm or 0.6m; a number without a unit is in ${S.unit}. Length and direction move the face's end b, and joined faces follow. A thickness sets the partner face parallel to this one at that distance.</p>
      <div class="field"><span class="k">Openings, devices</span><span class="v num">${plan().openings.filter((x) => x.face === o.id).length}, ${plan().devices.filter((x) => x.face === o.id).length}</span></div></div>
      ${P.stretches.some((x) => x.id === o.id) ? `<div class="row-actions"><button class="btn btn--line" type="button" data-act="traceother">Trace the other face</button><button class="link-btn" type="button">Type a thickness</button></div>` : ""}`;
  }
  if (s.t === "wall") { const keep = keepFaceOf(o); return `<div class="panel-head"><h2>Wall</h2><span class="u">${o.faces.join(" and ")}</span></div>
      <div class="stack"><div class="field"><label for="wt">Thickness</label><input id="wt" class="num" data-thick="${o.id}" data-keep="${keep}" value="${fmtLen(o.t * 10)}" title="600, 60cm or 0.6m"></div>
      <div class="field"><span class="k">Stays in place</span><span class="seg">${o.faces.map((id) => `<button type="button" data-wkeep="${id}" aria-pressed="${keep === id}">${id}${roomSide(faceById(id)).outer ? " outer" : ""}</button>`).join("")}</span></div><div class="field"><span class="k">Length</span><span class="v num">${fmtM(o.len)}</span></div><div class="field"><span class="k">Height</span><span class="v num">${fmtMM(CEILING)} <span class="u">from Level</span></span></div></div>`; }
  if (s.t === "divider") return `<div class="panel-head"><h2>Room divider</h2><span class="u">${o.id}</span></div><p class="muted">Splits an open-plan room. Deleting it asks to merge the two rooms.</p>`;
  if (s.t === "area") return `<div class="panel-head"><h2>${AREA[o.kind]}</h2><span class="u">${o.id}</span></div>${warnBlock(o.id)}
      <div class="stack"><div class="field"><label for="ak">Kind</label><select id="ak" data-areakind>${Object.entries(AREA).map(([k, v]) => `<option value="${k}"${o.kind === k ? " selected" : ""}>${v}</option>`).join("")}</select></div>
      <div class="field"><span class="k">Area</span><span class="v num">${(polyArea(o.poly) * SCALE * SCALE).toFixed(2)} m²</span></div><div class="field"><span class="k">Corners</span><span class="v num">${o.poly.length}</span></div></div>`;
  return "";
}
function selObj() {
  const s = S.sel; if (!s) return null;
  if (s.t === "room") return roomById(s.id); if (s.t === "outdoor") return { id: "outdoor" };
  if (s.t === "device") return plan().devices.find((d) => d.id === s.id); if (s.t === "opening") return plan().openings.find((d) => d.id === s.id);
  if (s.t === "face") return faceById(s.id); if (s.t === "wall") return P.walls.find((w) => w.id === s.id);
  if (s.t === "divider") return plan().dividers.find((d) => d.id === s.id); if (s.t === "area") return plan().areas.find((d) => d.id === s.id);
  return null;
}
function popovers() {
  if (S.pop === "snap") {
    const next = "v" + (S.snaps.filter((x) => /^v\d+$/.test(x.name)).length + 1);
    return `<div class="pop pop--snap" role="dialog" aria-label="Snapshots"><div class="inline"><label class="visually-hidden" for="sn">Snapshot name</label><input id="sn" value="${next}"><button class="btn" type="button" data-act="snapsave">Save Snapshot</button></div>
      <div>${S.snaps.map((x) => `<div class="snap-row"><span><span class="num">${x.name}</span>${x.parent ? ` <span class="u">← ${x.parent}</span>` : ""}<span class="meta">${x.date}${x.name === S.from ? ` <span class="here">, working state from here${S.changedSince ? ", changed since" : ""}</span>` : ""}</span></span><button class="link-btn" type="button" data-restore="${x.name}">Restore</button></div>`).join("")}</div></div>`;
  }
  if (S.pop === "proj") return `<div class="pop pop--proj" role="menu"><ul class="list"><li><button class="row" type="button" data-act="download"><span>Download .zip</span><kbd>${S.mode === "zip" ? "⌘S" : ""}</kbd></button></li><li><button class="row" type="button" data-act="close"><span>Close project</span><span></span></button></li></ul><div class="stack" style="padding:var(--space-xs)"><h3>Units</h3><span class="seg">${Object.keys(UNITS).map((u) => `<button type="button" data-unit="${u}" aria-pressed="${S.unit === u}">${u}</button>`).join("")}</span><p class="u">Metric. Typed values without a unit use this; 600, 60cm and 0.6m all work.</p></div></div>`;
  if (S.pop === "level") return `<div class="pop pop--level" role="menu"><ul class="list"><li><button class="row" type="button" data-view="floor"><span>Ground floor</span><span class="u num">0.00 m</span></button></li><li><button class="row" type="button" data-view="attic"><span>Ground floor, attic</span><span class="u">PageUp</span></button></li><li><button class="row" type="button" data-act="addlevel"><span>Add Level above</span><span class="u">moves the attic up</span></button></li></ul></div>`;
  if (S.pop === "warn") {
    const groups = [["floor", "Ground floor"], ["attic", "Ground floor, attic"]];
    return `<div class="pop pop--warn" role="dialog" aria-label="Warnings">${W.length ? groups.map(([v, name]) => { const list = W.filter((w) => w.view === v); return list.length ? `<div class="stack"><h3>${name}</h3><ul class="list">${list.map((w) => `<li><button class="row" type="button" data-warn="${W.indexOf(w)}"><span>${w.msg}</span><span class="${w.sev === "info" ? "i" : "w"}">${w.sev === "info" ? "note" : "warning"}</span></button></li>`).join("")}</ul></div>` : ""; }).join("") : `<p class="muted">No warnings. The plan breaks no rule.</p>`}</div>`;
  }
  return "";
}
function dialog() {
  const d = S.dialog; if (!d) return "";
  const box = (inner) => `<div class="scrim"><div class="dialog" role="dialog" aria-modal="true">${inner}</div></div>`;
  if (d.kind === "restore") return box(`<h1>Restore ${d.name}?</h1><p>Your current work is kept as the Snapshot “Before restoring ${d.name}”. Undo history is cleared.</p><div class="row-actions"><button class="btn btn--line" type="button" data-act="cancel">Cancel</button><button class="btn" type="button" data-act="dorestore">Restore ${d.name}</button></div>`);
  if (d.kind === "conflict") return box(`<h1>plan.json changed on disk</h1><p>Another program changed the project file since Wirepath last saved it. Autosave is paused until you choose.</p><div class="row-actions"><button class="btn btn--line" type="button" data-act="reload">Reload from disk</button><button class="btn btn--danger" type="button" data-act="keepmine">Keep mine (overwrite)</button></div>`);
  if (d.kind === "recal") return box(`<h1>Recalibrate the underlay</h1><p>The plan is already traced on this image.</p><div class="choice"><label><input type="radio" name="rc" checked> Scale plan with image</label><label><input type="radio" name="rc"> Keep plan, move image</label></div><p class="muted">Scaling changes positions only, never heights. One undo step.</p><div class="row-actions"><button class="btn btn--line" type="button" data-act="cancel">Cancel</button><button class="btn" type="button" data-act="dorecal">Recalibrate</button></div>`);
  if (d.kind === "delface") return box(`<h1>Delete this Wall face?</h1><p>${d.ops} opening${d.ops === 1 ? "" : "s"} and ${d.devs} device${d.devs === 1 ? "" : "s"} on it are deleted too.</p><div class="row-actions"><button class="btn btn--line" type="button" data-act="cancel">Cancel</button><button class="btn btn--danger" type="button" data-act="dodelface">Delete</button></div>`);
  if (d.kind === "close") return box(`<h1>Close without downloading?</h1><p>This project lives in the browser tab. Changes since the last download are lost.</p><div class="row-actions"><button class="btn btn--line" type="button" data-act="download">Download .zip</button><button class="btn btn--danger" type="button" data-act="doclose">Close anyway</button></div>`);
  return "";
}
function sheet() {
  if (!S.sheet) return "";
  const sec = (h, rows) => `<section><h3>${h}</h3><ul class="keys">${rows.map(([k, v]) => `<li><span><kbd>${k}</kbd></span><span>${v}</span></li>`).join("")}</ul></section>`;
  return `<div class="scrim" data-act="sheet"><div class="dialog sheet" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts"><div class="panel-head"><h1>Keyboard shortcuts</h1><button class="link-btn" type="button" data-act="sheet">Close</button></div><div class="sheet-grid">
    ${sec("Floor tools", [["V", "Select"], ["H", "Pan, or hold Space"], ["C", "Calibrate"], ["W", "Wall face, again to switch pair / single"], ["R", "Rectangle room"], ["D", "Room divider"], ["M", "Room"], ["O", "Opening"], ["E", "Device"]])}
    ${sec("Attic tools", [["V", "Select"], ["H", "Pan"], ["E", "Eave face"], ["T", "Trunk area"], ["A", "Avoid area"], ["K", "Keep-out area"]])}
    ${sec("While drawing", [["Enter", "finish or close"], ["Backspace", "remove the last corner"], ["0–9 .", "type a length or thickness"], ["Alt", "snapping off"], ["Shift", "free angle (attic areas)"], ["F", "flip swing (Opening)"], ["G", "cycle hinge (Opening)"], ["Esc", "cancel, then disarm, then clear"]])}
    ${sec("Everywhere", [["⌘Z / ⌘⇧Z", "undo / redo"], ["Del", "delete the selection"], ["PageUp / PageDown", "Level up / down, the attic is above the top Level"], ["0", "fit the plan"], ["+ / −", "zoom"], ["⌘S", "download .zip (zip mode)"], ["?", "this sheet"]])}
  </div></div></div>`;
}
function startScreen(zip) {
  return `<main class="start"><div class="start-inner">
    <div class="start-head"><span class="wordmark">Wirepath</span><p class="muted">Plan the cables of a house, on your own machine.</p></div>
    ${zip ? `<p class="warn-box info"><strong>This browser can't write to folders.</strong> Projects open from a .zip and download as one.</p>` : `<div class="recent"><div><h2>Sample house</h2><p class="muted">Folder sample-house, opened yesterday</p></div><button class="btn" type="button" data-open="folder">Open again</button></div>`}
    <div class="start-grid">
      <div class="start-card"><h2>Open</h2><div class="row-actions">${zip ? "" : `<button class="btn" type="button" data-open="folder">Open folder</button>`}<button class="btn ${zip ? "" : "btn--line"}" type="button" data-open="${zip ? "zip" : "zipc"}">Open .zip</button></div><p class="muted">${zip ? "Pick a project .zip you downloaded before." : "A folder keeps saving as you work."}</p></div>
      <div class="start-card"><h2>New project</h2><div class="row-actions"><button class="btn btn--line" type="button" data-new="empty">Empty</button><button class="btn btn--line" type="button" data-new="sample">From the sample house</button></div><p class="muted">${zip ? "Starts in this tab; download to keep it." : "You pick an empty folder for it."}</p></div>
    </div></div></main>`;
}
function errorScreen() {
  return `<main class="start"><div class="start-inner"><div class="start-head"><span class="wordmark">Wirepath</span><h1>This project won't open</h1><p class="muted">plan.json in folder old-house has 3 errors. Nothing was changed or repaired.</p></div>
    <ul class="errlist"><li><code>levels[0].wallFaces[12].b</code><span>Expected a point [x, y], got null.</span></li><li><code>spaces[3].levelId</code><span>Unknown Level "lvl-9".</span></li><li><code>devices[7].typeId</code><span>Unknown device type "socket-uk".</span></li></ul>
    <div class="row-actions"><button class="btn" type="button" data-scene="start">Back to start</button></div></div></main>`;
}
function render() {
  if (S.scene.startsWith("start") || S.scene === "error") {
    $("#app").innerHTML = (S.scene === "error" ? errorScreen() : startScreen(S.scene === "start-zip")) + switcher();
    return;
  }
  P = pairing(plan().faces); W = warnings();
  const other = W.filter((w) => w.view !== S.view && w.sev === "warning").length;
  const rail = (S.view === "attic" ? ATTIC_TOOLS : FLOOR_TOOLS).map((gr) => gr.map((t) => `<button class="tool" type="button" data-tool="${t.id}" aria-pressed="${S.tool === t.id}" title="${t.name} (${t.key})"><span class="key">${t.key}</span><svg viewBox="0 0 20 20" aria-hidden="true">${ICON[t.id === "eave" ? "eave" : t.id]}</svg><span>${t.name}</span></button>`).join("")).join("<hr>");
  const vb = S.vb;
  const toolbar = S.tool === "face" && S.wallMode === "pair" ? `<div class="float toolbar" role="group" aria-label="Partner presets"><span>Partner at</span>${PRESETS.map((p) => `<button type="button" data-preset="${p}" aria-pressed="${S.preset === p}">${p}</button>`).join("")}<span>cm</span></div>`
    : S.tool === "opening" ? `<div class="float toolbar" role="group" aria-label="Opening"><span>${OPS[S.armOp].name}</span><span class="sep"></span><span>Hinge</span>${["left", "right", "none"].map((h) => `<button type="button" data-ophinge="${h}" aria-pressed="${(S.opHinge || OPS[S.armOp].hinge) === h}">${h}</button>`).join("")}<span class="sep"></span><button type="button" data-act="flipswing" aria-pressed="${S.opFlip}">${S.opFlip ? "Swing flipped" : "Swing: default"} <kbd>F</kbd></button></div>` : "";
  const calcard = S.tool === "calibrate" ? (() => { const pct = Math.abs(S.cal.measured - S.cal.typed) / S.cal.typed * 100; return `<div class="float calcard"><h2>Calibrate</h2><div class="field"><label for="cl">A to B is</label><input id="cl" class="num" data-callen value="${fmtLen(S.cal.len * 1000)}"></div><h3>Check measurement</h3><div class="field"><span class="k">Measured</span><span class="v num">${fmtLen(S.cal.measured * 1000)}</span></div><div class="field"><label for="ct">Real length</label><input id="ct" class="num" data-check value="${fmtLen(S.cal.typed * 1000)}"></div><p class="${pct > 2 ? "" : "ok"}" style="${pct > 2 ? "color:var(--warn)" : ""}">${pct.toFixed(1)} % off${pct > 2 ? ", over 2 %: recalibrate or re-measure" : ", fine"}</p><div class="row-actions"><button class="btn btn--line" type="button" data-act="recal">Recalibrate</button><button class="link-btn" type="button" data-tool="select">Done</button></div></div>`; })() : "";
  const dirty = S.mode === "zip" && S.dirty;
  $("#app").innerHTML = `<div class="app">
    <header class="bar"><span class="wordmark">Wirepath</span>
      <button class="menu-btn" type="button" data-pop="proj" aria-expanded="${S.pop === "proj"}">Sample house <span class="u">${S.mode === "zip" ? "sample-house.zip" : "folder sample-house"}</span>${dirty ? '<span class="dirty" aria-label="Unsaved changes"></span>' : ""}</button>
      <button class="menu-btn" type="button" data-pop="level" aria-expanded="${S.pop === "level"}">Ground floor${S.view === "attic" ? ", attic" : ""} <span class="u">Level</span></button>
      <div class="bar-end"><button class="link-btn" type="button" data-act="undo"${S.history.length ? "" : " disabled"}>Undo</button><button class="link-btn" type="button" data-act="redo"${S.future.length ? "" : " disabled"}>Redo</button><button class="link-btn" type="button" data-act="sheet">Shortcuts <kbd>?</kbd></button><button class="btn btn--line" type="button" data-pop="snap" aria-expanded="${S.pop === "snap"}">Snapshots</button></div>
      ${popovers().startsWith('<div class="pop pop--warn"') ? "" : popovers()}
    </header>
    <nav class="rail" aria-label="Tools">${rail}</nav>
    <main class="stage">
      <svg class="plan${S.tool === "pan" ? " panning" : S.tool !== "select" ? " crosshair" : ""}" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Ground floor plan">${DEFS}<image class="underlay" href="${IMG}" x="0" y="0" width="${IW}" height="${IH}"/><g id="live"></g></svg>
      <div class="float levels" role="group" aria-label="Floor or attic"><button type="button" data-view="floor" aria-pressed="${S.view === "floor"}">Floor${S.view === "attic" && other ? `<span class="count">${other}</span>` : ""}</button><button type="button" data-view="attic" aria-pressed="${S.view === "attic"}">Attic${S.view === "floor" && other ? `<span class="count">${other}</span>` : ""}</button></div>
      ${toolbar}${calcard}
      <div class="float zoombox"><button type="button" data-zoom="0.8" aria-label="Zoom out">−</button><span class="num">${Math.round((IW / vb.w) * 100)}%</span><button type="button" data-zoom="1.25" aria-label="Zoom in">+</button></div>
      ${S.pop === "warn" ? popovers() : ""}
    </main>
    <aside class="insp" aria-label="Inspector">${S.sel ? `<section class="panel">${selPanel()}</section>` : `<section class="panel">${toolPanel()}</section><section class="panel">${levelPanel()}</section>${S.view === "floor" ? `<section class="panel">${underlayPanel()}</section>` : ""}`}</aside>
    <footer class="status"></footer>
  </div>${dialog()}${sheet()}${switcher()}`;
  renderPlan();
  if (S.focusType) { S.focusType = false; $("#rt")?.focus(); }
}
function switcher() { const i = SCENES.findIndex((x) => x.id === S.scene); return `<div class="switcher" role="group" aria-label="Prototype scenario"><button type="button" data-cycle="-1" aria-label="Previous scenario">‹</button><span>${i + 1}/${SCENES.length} ${SCENES[i].name}</span><button type="button" data-cycle="1" aria-label="Next scenario">›</button></div>`; }

// ---------- scenes ----------
function setScene(id) {
  S.scene = id; S.pop = null; S.dialog = null; S.flash = null; S.conflictPending = false;
  if (!id.startsWith("start") && id !== "error") {
    S.mode = id === "zip" ? "zip" : "folder"; S.save = id === "failed" ? "failed" : "saved"; S.dirty = false;
    if (id === "conflict") S.conflictPending = true;
    S.plan = samplePlan(); S.history = []; S.future = []; S.sel = null; S.view = "floor"; setToolQuiet("select"); freshSnaps();
    if (id === "upgraded") { S.snaps.unshift({ name: "Before upgrade", parent: "v3", date: "today, 09:12", plan: JSON.stringify(samplePlan()) }); setTimeout(() => flash("Upgraded to the current format. The original is kept as the Snapshot “Before upgrade”.", "notice"), 50); }
  }
  history.replaceState(null, "", "#" + id); render();
}
function cycle(d) { const i = SCENES.findIndex((x) => x.id === S.scene); setScene(SCENES[(i + d + SCENES.length) % SCENES.length].id); }
function setToolQuiet(id) { S.tool = id; S.draft = null; S.drag = null; S.typed = ""; S.snap = null; S.prev = null; S.hover = null; }
function setTool(id) {
  if (id === "face" && S.tool === "face") { S.wallMode = S.wallMode === "pair" ? "single" : "pair"; S.draft = null; S.typed = ""; return render(); }
  setToolQuiet(id); if (id !== "select") S.sel = null; S.pop = null; render();
}
function setView(v) { if (S.view === v) return; S.view = v; setToolQuiet("select"); S.sel = null; S.pop = null; render(); }
function fit() { S.vb = { x: 40, y: 40, w: 760, h: 560 }; render(); }

// ---------- gestures ----------
function toPlan(e) { const svg = $(".plan"); const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(svg.getScreenCTM().inverse()); return [q.x, q.y]; }
function hitWall(p) { return P.walls.find((w) => pointInPoly(p, w.poly)); }
function hitOpening(p) { return plan().openings.find((o) => { const G = opGeo(o); if (!G) return false; const t = dot(sub(p, G.f.a), G.g.u), off = dot(sub(p, G.f.a), G.g.n); const lo = Math.min(0, G.sd) - 3 / K, hi = Math.max(0, G.sd) + 3 / K; return t > G.t0 && t < G.t1 && off > lo && off < hi; }); }
function hitDevice(p) { return plan().devices.find((d) => { const G = devGeo(d); if (!G) return false; const c = G.wall ? add(G.p, mul(G.n, 7 / K)) : G.p; return dist(c, p) < 11 / K; }); }
function hitAny(p) {
  if (S.view === "attic") { const a = [...plan().areas].reverse().find((x) => pointInPoly(p, x.poly)); return a ? { t: "area", id: a.id } : null; }
  const d = hitDevice(p); if (d) return { t: "device", id: d.id };
  const o = hitOpening(p); if (o) return { t: "opening", id: o.id };
  const dv = plan().dividers.find((x) => x.pts.some((q, i) => i && segDist(p, x.pts[i - 1], q)[0] < R())); if (dv) return { t: "divider", id: dv.id };
  let best = null; for (const f of plan().faces) { const [dd] = segDist(p, f.a, f.b); if (dd < R() && (!best || dd < best.d)) best = { d: dd, f }; } if (best) return { t: "face", id: best.f.id };
  const w = hitWall(p); if (w) return { t: "wall", id: w.id };
  const r = roomAt(p); if (r) return { t: "room", id: r.id };
  if (outline() && !insideBuilding(p)) return { t: "outdoor", id: "outdoor" };
  return null;
}
function addFaces(segs, extra) { const ok = segs.filter(([a, b]) => dist(a, b) > 2); if (!ok.length) return; commit(() => { for (const [a, b] of ok) plan().faces.push({ id: newId("wf", "wf"), a: [...a], b: [...b] }); extra?.(); }); }
function finishSingle() { const d = S.draft; if (d && d.pts.length > 1) { const segs = []; for (let i = 0; i < d.pts.length - 1; i++) segs.push([d.pts[i], d.pts[i + 1]]); addFaces(segs); } S.draft = null; S.typed = ""; render(); }
function typedPoint() { const d = S.draft, last = d.pts[d.pts.length - 1], m = (parseLen(S.typed) ?? NaN) / 1000; if (!(m > 0) || !S.snap) return null; return add(last, mul(unit(sub(S.snap.p, last)), m / SCALE)); }
function updatePartner() {
  const d = S.draft, c = S.cursor; if (!c) return;
  const s = dot(sub(c, d.a), d.n); d.side = Math.sign(s) || d.side || 1;
  let off = Math.abs(s), kind = "free";
  if (S.typed) { off = mm2px(parseLen(S.typed) ?? NaN); kind = "typed"; }
  else if (!S.alt) { const img = partnerEdge(d.a, d.b, d.n, d.side), pre = PRESETS.map((p) => p * PXCM).reduce((x, y) => (Math.abs(y - off) < Math.abs(x - off) ? y : x)); if (img && Math.abs(img - off) < 10 / K) { off = img; kind = "image edge"; } else if (Math.abs(pre - off) < 6 / K) { off = pre; kind = "preset"; } }
  if (!(off >= DMIN && off <= DMAX)) { d.partner = null; return; }
  d.off = off; d.snapKind = kind; d.partner = { a: add(d.a, mul(d.n, d.side * off)), b: add(d.b, mul(d.n, d.side * off)) };
}
function commitPair(withPartner) {
  const d = S.draft; let pa = withPartner && d.partner ? { ...d.partner } : null;
  const prev = d.chain && faceById(d.chain.partnerId);
  if (pa && prev) { const x = lineX(prev.a, unit(sub(prev.b, prev.a)), pa.a, unit(sub(pa.b, pa.a))); if (x) pa.a = x; }
  let pid = null;
  commit(() => { plan().faces.push({ id: newId("wf", "wf"), a: [...d.a], b: [...d.b] }); if (pa) { if (prev) prev.b = [...pa.a]; pid = newId("wf", "wf"); plan().faces.push({ id: pid, a: [...pa.a], b: [...pa.b] }); } });
  S.draft = { phase: "face", a: [...d.b], chain: pid ? { partnerId: pid } : null, side: d.side }; S.typed = ""; render();
}
function finishDivider() { const d = S.draft; if (d.pts.length < 2) return; if (!onFaceKind(d.lastSnap)) return flash("A Room divider ends on a Wall face or another divider."); commit(() => plan().dividers.push({ id: newId("dv", "dv"), pts: d.pts.map((q) => [...q]) })); S.draft = null; flash("Divider added. It would split the room here; this prototype doesn't split.", "notice"); render(); }
function makeRoom(poly) {
  let id; commit(() => { id = newId("rm", "rm"); plan().rooms.push({ id, type: "other", num: null, name: null, named: false, poly }); });
  S.tool = S.tool === "rect" ? "rect" : "room"; S.sel = { t: "room", id }; S.focusType = true; render();
}
function closeArea() { const d = S.draft; if (d.pts.length < 3) return; tryArea(d.pts); S.draft = null; render(); }
function tryArea(poly) {
  if (polyArea(poly) * SCALE * SCALE < 0.05) return flash("Too small: an attic area needs at least 0.05 m².");
  for (let i = 0; i < poly.length; i++) for (let j = i + 2; j < poly.length; j++) { if (i === 0 && j === poly.length - 1) continue; if (segsCross(poly[i], poly[(i + 1) % poly.length], poly[j], poly[(j + 1) % poly.length])) return flash("Refused: the outline crosses itself."); }
  let id; commit(() => { id = newId("ar", "ar"); plan().areas.push({ id, kind: S.tool, poly: poly.map((q) => [...q]) }); });
}
// placement previews
function openingPreview(p) {
  const nf = nearestFace(p, S.alt ? 30 * PXCM : 30 * PXCM); if (!nf) return { ok: false, why: "Move onto a Wall face." };
  const f = nf.f, g = faceGeo(f), w = Math.min(mm2px(OPS[S.armOp].w), g.L);
  let t0 = clamp(nf.t * g.L - w / 2, 0, g.L - w);
  if (!S.alt) { const st = 5 * PXCM; t0 = Math.round(t0 / st) * st; for (const c of cutsOnFace(f.id)) { if (Math.abs(t0 - c.hi) < R()) t0 = c.hi; if (Math.abs(t0 + w - c.lo) < R()) t0 = c.lo - w; } if (t0 < R()) t0 = 0; if (g.L - t0 - w < R()) t0 = g.L - w; }
  if (S.drag?.kind === "opdrag" && S.drag.f === f.id) { const ta = S.drag.t, tb = clamp(nf.t * g.L, 0, g.L); t0 = Math.min(ta, tb); const ww = Math.max(Math.abs(tb - ta), 10 * PXCM); return mkOp(f, t0, ww); }
  return mkOp(f, t0, w);
}
function mkOp(f, t0, w) {
  const inward = roomSide(f).outer ? "partner" : "clicked", swing = S.opFlip ? (inward === "clicked" ? "partner" : "clicked") : inward;
  const o = { id: "op-draft", face: f.id, type: S.armOp, t0, w, swing, ov: S.opHinge ? { hinge: S.opHinge } : {} };
  const clash = cutsOnFace(f.id).find((c) => t0 < c.hi - 0.5 && c.lo < t0 + w - 0.5);
  return clash ? { ok: false, why: `Refused: overlaps ${opType(clash.o).name}.`, o } : { ok: true, o };
}
function devicePreview(p) {
  const T = DEV[S.armDev]; if (!T) return { ok: false, why: "Pick a device type in the inspector." };
  const nf = nearestFace(p, 30 * PXCM);
  if (nf) {
    const rs = roomSide(nf.f), mount = rs.outer ? "exterior" : "wall";
    if (!T.mounts.includes(mount)) { if (!T.mounts.includes("ceiling") || !roomAt(p)) return { ok: false, why: `${T.name} can't go on ${mount === "exterior" ? "an outer" : "a"} wall.` }; }
    else {
      const g = faceGeo(nf.f), off = clamp(nf.t * g.L, 0, g.L), d = { id: "de-draft", type: S.armDev, face: nf.f.id, off: Math.round(off / (5 * PXCM)) * 5 * PXCM, side: rs.k, ov: {} };
      const inside = cutsOnFace(nf.f.id).find((c) => d.off > c.lo && d.off < c.hi && T.h >= opVal(c.o, "sill"));
      return inside ? { ok: false, why: `Refused: inside ${opType(inside.o).name}.`, d } : { ok: true, d };
    }
  }
  if (!insideBuilding(p)) return { ok: false, why: "Outside: place on an outer wall face." };
  if (!T.mounts.includes("ceiling")) return { ok: false, why: `${T.name} goes on a wall. Move onto a face.` };
  let q = p; const r = roomAt(p);
  if (r) { const c = r.lp || centroid(r.poly); if (dist(c, p) < R() * 1.5) q = c; }
  return { ok: true, d: { id: "de-draft", type: S.armDev, pos: [...q], ov: {} } };
}

document.addEventListener("pointerdown", (e) => {
  const svg = e.target.closest(".plan"); if (!svg || e.button > 1) return;
  if (S.pop) { S.pop = null; render(); return; }
  const p = toPlan(e);
  if (S.space || S.tool === "pan" || e.button === 1) { S.drag = { kind: "pan", sx: e.clientX, sy: e.clientY, vb: { ...S.vb } }; svg.setPointerCapture(e.pointerId); return; }
  if (S.tool === "select") {
    if (S.view === "floor") {
      const r = R(); let corner = null; for (const f of plan().faces) for (const q of [f.a, f.b]) if (dist(p, q) < r * 0.8) corner = q;
      const dev = hitDevice(p), op = hitOpening(p);
      const mf = [S.sel?.t === "face" && faceById(S.sel.id), S.hover && faceById(S.hover)].filter(Boolean).find((f) => dist(mul(add(f.a, f.b), 0.5), p) < 8 / K);
      if (mf) { S.history.push(JSON.stringify(S.plan)); S.future = []; S.drag = { kind: "mid", id: mf.id, grab: p, n: faceGeo(mf).n, a0: [...mf.a], refs: onFaceRefs(mf), s: 0, moved: false }; S.sel = { t: "face", id: mf.id }; svg.setPointerCapture(e.pointerId); render(); return; }
      if (dev) { S.history.push(JSON.stringify(S.plan)); S.future = []; S.drag = { kind: "dev", id: dev.id, moved: false }; S.sel = { t: "device", id: dev.id }; svg.setPointerCapture(e.pointerId); render(); return; }
      if (op) { const G = opGeo(op); S.history.push(JSON.stringify(S.plan)); S.future = []; S.drag = { kind: "op", id: op.id, grab: dot(sub(p, G.f.a), G.g.u) - G.t0, moved: false }; S.sel = { t: "opening", id: op.id }; svg.setPointerCapture(e.pointerId); render(); return; }
      if (corner) {
        const hold = corner.slice(), att = plan().faces.filter((f) => near(f.a, hold, 0.6) || near(f.b, hold, 0.6));
        S.history.push(JSON.stringify(S.plan)); S.future = [];
        S.drag = { kind: "vertex", hold, base: JSON.stringify(S.plan), skip: att.map((f) => f.id), moved: false };
        svg.setPointerCapture(e.pointerId); return;
      }
    } else {
      const a = S.sel?.t === "area" && plan().areas.find((x) => x.id === S.sel.id);
      const ci = a ? a.poly.findIndex((q) => dist(q, p) < R()) : -1;
      if (a && ci >= 0) { S.history.push(JSON.stringify(S.plan)); S.future = []; S.drag = { kind: "acorner", id: a.id, i: ci, moved: false }; svg.setPointerCapture(e.pointerId); return; }
    }
    const h = hitAny(p); S.sel = h;
    if (h?.t === "area") { S.history.push(JSON.stringify(S.plan)); S.future = []; S.drag = { kind: "area", id: h.id, last: p, moved: false }; svg.setPointerCapture(e.pointerId); }
    render(); return;
  }
  if (S.tool === "rect") { const s = snap(p, null); S.drag = { kind: "rect", a: s.p }; S.snap = s; svg.setPointerCapture(e.pointerId); renderPlan(); return; }
  if (S.tool === "room") {
    const r = roomAt(p); if (r) { S.sel = { t: "room", id: r.id }; S.tool = "room"; return render(); }
    const w = hitWall(p); if (w) { S.sel = { t: "wall", id: w.id }; return render(); }
    const loop = LOOPS.find((l) => pointInPoly(p, l) && enclosed(l)) || rectLoopAt(p);
    if (loop && !plan().rooms.some((x) => pointInPoly(centroid(loop), x.poly))) return makeRoom(loop.map((q) => [...q]));
    return flash("Not enclosed: close the gap or draw a Room divider.");
  }
  if (S.tool === "divider") {
    const d = S.draft, s = snap(p, d?.pts[d.pts.length - 1]);
    if (!d) { if (!onFaceKind(s)) return flash("Start a Room divider on a Wall face or another divider."); S.draft = { pts: [s.p], lastSnap: s }; return renderPlan(); }
    if (near(s.p, d.pts[d.pts.length - 1], 1)) return;
    d.pts.push(s.p); d.lastSnap = s; if (onFaceKind(s)) return finishDivider(); return renderPlan();
  }
  if (S.tool === "opening") { const nf = nearestFace(p); if (!nf) return flash("Move onto a Wall face."); S.drag = { kind: "opdrag", f: nf.f.id, t: nf.t * faceGeo(nf.f).L, sx: e.clientX, sy: e.clientY }; svg.setPointerCapture(e.pointerId); return; }
  if (S.tool === "device") {
    const pv = devicePreview(p); if (!pv.ok) return flash(pv.why);
    let id; commit(() => { id = newId("de", "de"); plan().devices.push({ ...pv.d, id }); }); S.prev = null; render(); return;
  }
  if (S.tool === "eave") {
    const nf = nearestFace(p, R()); if (!nf) return; if (!roomSide(nf.f).outer) return flash("Eaves sit on outer Wall faces.");
    commit(() => { const e2 = plan().eaves; const i = e2.indexOf(nf.f.id); i >= 0 ? e2.splice(i, 1) : e2.push(nf.f.id); }); render(); return;
  }
  if (isArea()) {
    const d = S.draft, s = areaSnap(p, d?.pts[d.pts.length - 1]);
    if (!d) { S.drag = { kind: "apending", a: s.p, sx: e.clientX, sy: e.clientY }; svg.setPointerCapture(e.pointerId); return; }
    if (d.pts.length >= 3 && dist(s.p, d.pts[0]) < R()) return closeArea();
    d.pts.push(s.p); return renderPlan();
  }
  if (S.tool !== "face") return;
  if (S.wallMode === "single") {
    const d = S.draft; let q = S.typed && d ? typedPoint() : null;
    const s = q ? { p: q, kind: "Typed" } : snap(p, d?.pts[d.pts.length - 1]); q = s.p; S.typed = "";
    if (!d) { S.draft = { pts: [q] }; S.snap = s; return renderPlan(); }
    if (near(q, d.pts[d.pts.length - 1], 1)) return;
    d.pts.push(q);
    if (onFaceKind(s) || (d.pts.length > 2 && near(q, d.pts[0], 1))) return finishSingle();
    return renderPlan();
  }
  const d = S.draft;
  if (!d) { S.draft = { phase: "face", a: snap(p, null).p, side: 1 }; return renderPlan(); }
  if (d.phase === "face") { const s = snap(p, d.a); if (dist(s.p, d.a) < 3) return; const u = unit(sub(s.p, d.a)); S.draft = { ...d, phase: "partner", b: s.p, n: [-u[1], u[0]] }; S.snap = null; updatePartner(); return render(); }
  if (d.partner) commitPair(true);
});
document.addEventListener("pointermove", (e) => {
  const svg = $(".plan"); if (!svg) return;
  if (!e.target.closest?.(".plan") && !S.drag) return;
  const p = toPlan(e); S.cursor = p; const D = S.drag;
  if (D?.kind === "pan") { const k = svg.getScreenCTM().a; S.vb.x = D.vb.x - (e.clientX - D.sx) / k; S.vb.y = D.vb.y - (e.clientY - D.sy) / k; svg.setAttribute("viewBox", `${S.vb.x} ${S.vb.y} ${S.vb.w} ${S.vb.h}`); return; }
  if (D?.kind === "vertex") { const s = cornerMove(p, D); S.snap = s; D.moved = true; P = pairing(plan().faces); renderPlan(); return; }
  if (D?.kind === "mid") { // only along the face's normal
    const f = faceById(D.id), u = unit(sub(f.b, f.a)); let s = dot(sub(p, D.grab), D.n), kind = "1 cm steps", sa = { kind: null };
    if (S.alt) kind = "Snap off (Alt)";
    else { sa = snapAlong(D.a0, D.n, s, D.refs.map((x) => x.orig), new Set([f.id])); if (sa.kind) { s = sa.t; kind = sa.kind; } else s = Math.round(cm(s)) * PXCM; }
    shiftRefs(D.refs, mul(D.n, s)); D.s = s; D.moved = true; P = pairing(plan().faces);
    const guides = sa.guide ? [[sa.guide.from, segDist(sa.guide.from, f.a, f.b)[1]]] : [];
    if (sa.guide && Math.abs(cross(u, sub(sa.guide.from, f.a))) > 0.5) guides[0][1] = add(f.a, mul(u, dot(sub(sa.guide.from, f.a), u)));
    S.snap = { p: mul(add(f.a, f.b), 0.5), kind: `Moved ${fmtLen(Math.round(cm(s)) * 10)}, ${kind}`, guides }; renderPlan(); return;
  }
  if (D?.kind === "dev") { const d = plan().devices.find((x) => x.id === D.id); D.moved = true; if (d.face) { const nf = nearestFace(p, 30 * PXCM); if (nf && !roomSide(nf.f).outer === !roomSide(faceById(d.face)).outer) { d.face = nf.f.id; d.side = roomSide(nf.f).k; d.off = Math.round((nf.t * faceGeo(nf.f).L) / (5 * PXCM)) * 5 * PXCM; } } else d.pos = [...p]; renderPlan(); return; }
  if (D?.kind === "op") { const o = plan().openings.find((x) => x.id === D.id), G = opGeo(o); o.t0 = clamp(dot(sub(p, G.f.a), G.g.u) - D.grab, 0, G.g.L - o.w); D.moved = true; renderPlan(); return; }
  if (D?.kind === "area") { const a = plan().areas.find((x) => x.id === D.id), dd = sub(p, D.last); a.poly = a.poly.map((q) => add(q, dd)); D.last = p; D.moved = true; renderPlan(); return; }
  if (D?.kind === "acorner") { const a = plan().areas.find((x) => x.id === D.id); S.snap = areaSnap(p); a.poly[D.i] = [...S.snap.p]; D.moved = true; renderPlan(); return; }
  if (D?.kind === "rect") { S.snap = snap(p, null); renderPlan(); return; }
  if (D?.kind === "apending" && Math.hypot(e.clientX - D.sx, e.clientY - D.sy) > 5) S.drag = { kind: "arect", a: D.a };
  if (S.drag?.kind === "arect") { S.snap = areaSnap(p); renderPlan(); return; }
  if (S.tool === "opening") { S.prev = openingPreview(p); if (!S.prev.ok && S.prev.why && !S.flash) { /* hint only on click */ } renderPlan(); return; }
  if (S.tool === "device") { S.prev = devicePreview(p); renderPlan(); return; }
  if (S.tool === "select") { const h = S.view === "floor" ? hitAny(p) : null; const id = h && (h.t === "face" || h.t === "room") ? h.id : null; if (id !== S.hover) { S.hover = id; renderPlan(); } return; }
  if (S.tool === "eave") { const nf = nearestFace(p, R(), (f) => roomSide(f).outer); const id = nf?.f.id || null; if (id !== S.hover) { S.hover = id; renderPlan(); } return; }
  if (S.tool === "rect") { S.snap = snap(p, null); renderPlan(); return; }
  if (S.tool === "divider") { const d = S.draft; S.snap = snap(p, d?.pts[d.pts.length - 1]); renderPlan(); return; }
  if (isArea()) { const d = S.draft; S.snap = areaSnap(p, d?.pts[d.pts.length - 1]); renderPlan(); return; }
  if (S.tool !== "face") return;
  if (S.wallMode === "single") { const d = S.draft; S.snap = snap(p, d?.pts[d.pts.length - 1]); if (S.typed && d) { const q = typedPoint(); if (q) S.snap = { ...S.snap, p: q, kind: "Typed length" }; } renderPlan(); return; }
  const d = S.draft;
  if (!d || d.phase === "face") { S.snap = snap(p, d?.a); renderPlan(); return; }
  updatePartner(); S.snap = null; renderPlan();
});
document.addEventListener("pointerup", (e) => {
  const D = S.drag; if (!D) return; S.drag = null;
  const keepOrDrop = () => { if (D.moved) { S.changedSince = true; afterChange(); } else S.history.pop(); };
  if (D.kind === "vertex") { S.snap = null; keepOrDrop(); return render(); }
  if (D.kind === "dev" || D.kind === "op" || D.kind === "area" || D.kind === "acorner" || D.kind === "mid") { S.snap = null; keepOrDrop(); return render(); }
  if (D.kind === "rect") { const a = D.a, b = S.snap?.p; S.snap = null; if (b && Math.abs(b[0] - a[0]) > 8 && Math.abs(b[1] - a[1]) > 8) { const poly = [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]; let id; addFaces(RECT(a[0], a[1], b[0], b[1]), () => { id = newId("rm", "rm"); plan().rooms.push({ id, type: "other", num: null, name: null, named: false, poly }); }); S.sel = { t: "room", id }; S.focusType = true; } return render(); }
  if (D.kind === "opdrag") { const pv = S.prev; S.drag = null; if (!pv?.ok) { flash(pv?.why || "Move onto a Wall face."); return; } commit(() => plan().openings.push({ ...pv.o, id: newId("op", "op") })); S.prev = null; return render(); }
  if (D.kind === "apending") { S.draft = { pts: [D.a] }; return renderPlan(); }
  if (D.kind === "arect") { const a = D.a, b = S.snap?.p; S.snap = null; if (b) tryArea([[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]); return render(); }
  if (D.kind === "pan") render();
});
document.addEventListener("dblclick", (e) => {
  if (!e.target.closest(".plan")) return;
  if (S.tool === "face" && S.wallMode === "single" && S.draft) finishSingle();
  if (S.tool === "select" && S.view === "attic" && S.sel?.t === "area") { const a = plan().areas.find((x) => x.id === S.sel.id), p = toPlan(e); let bi = -1, bd = R(); a.poly.forEach((q, i) => { const [d] = segDist(p, q, a.poly[(i + 1) % a.poly.length]); if (d < bd) { bd = d; bi = i; } }); if (bi >= 0) { commit(() => a.poly.splice(bi + 1, 0, p)); render(); } }
});
document.addEventListener("wheel", (e) => { const svg = e.target.closest?.(".plan"); if (!svg) return; e.preventDefault(); zoomAt(toPlan(e), e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
function zoomAt(p, f) { const vb = S.vb; const w = clamp(vb.w / f, IW / 8, IW * 1.4), k = w / vb.w; S.vb = { x: p[0] - (p[0] - vb.x) * k, y: p[1] - (p[1] - vb.y) * k, w, h: vb.h * k }; render(); }

// ---------- clicks on chrome ----------
function deleteSel() {
  const s = S.sel; if (!s) return; const pl = plan();
  if (s.t === "face") { const ops = pl.openings.filter((o) => o.face === s.id).length, devs = pl.devices.filter((d) => d.face === s.id).length; if (ops + devs) { S.dialog = { kind: "delface", ops, devs, id: s.id }; return render(); } return delFace(s.id); }
  if (s.t === "area") { const a = pl.areas.find((x) => x.id === s.id); commit(() => { pl.areas = pl.areas.filter((x) => x !== a); }); }
  else if (s.t === "device") commit(() => { pl.devices = pl.devices.filter((x) => x.id !== s.id); });
  else if (s.t === "opening") commit(() => { pl.openings = pl.openings.filter((x) => x.id !== s.id); });
  else if (s.t === "room") commit(() => { pl.rooms = pl.rooms.filter((x) => x.id !== s.id); });
  else if (s.t === "divider") { flash("Deleting this divider would merge two rooms: the merge dialog goes here.", "notice"); return; }
  else return;
  S.sel = null; render();
}
function delFace(id) { commit(() => { const pl = plan(); pl.faces = pl.faces.filter((f) => f.id !== id); pl.openings = pl.openings.filter((o) => o.face !== id); pl.devices = pl.devices.filter((d) => d.face !== id); pl.eaves = pl.eaves.filter((x) => x !== id); }); S.sel = null; S.dialog = null; render(); }
function goWarn(w) {
  S.pop = null; if (w.view !== S.view) { S.view = w.view; setToolQuiet("select"); }
  if (w.rule === "noMainBoard") { setToolQuiet("device"); S.armDev = "board"; S.sel = null; return render(); }
  if (w.rule === "checkOff") { setToolQuiet("calibrate"); S.sel = null; return render(); }
  if (w.rule === "noEaves") { setToolQuiet("eave"); S.sel = null; return render(); }
  const id = w.ids[0]; const t = id.startsWith("wf") ? "face" : id.startsWith("rm") ? "room" : id.startsWith("de") ? "device" : id.startsWith("op") ? "opening" : id.startsWith("ar") ? "area" : null;
  setToolQuiet("select"); S.sel = t ? { t, id } : null;
  if (w.at) { const vb = S.vb; if (w.at[0] < vb.x || w.at[0] > vb.x + vb.w || w.at[1] < vb.y || w.at[1] > vb.y + vb.h) S.vb = { ...vb, x: w.at[0] - vb.w / 2, y: w.at[1] - vb.h / 2 }; }
  render();
}
function parseM(v) { const n = parseFloat(String(v).replace(",", ".")); return isFinite(n) ? n : null; }
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-tool],[data-act],[data-cycle],[data-zoom],[data-sel],[data-preset],[data-pop],[data-view],[data-wallmode],[data-arm-dev],[data-arm-op],[data-warn],[data-restore],[data-open],[data-new],[data-scene],[data-hinge],[data-swing],[data-ophinge],[data-reset],[data-wkeep],[data-unit]");
  if (!t) { if (S.pop && !e.target.closest(".pop")) { S.pop = null; render(); } return; }
  if (t.matches("select, input")) return;
  const ds = t.dataset, act = ds.act;
  if (ds.cycle) return cycle(+ds.cycle);
  if (ds.scene) return setScene(ds.scene);
  if (ds.open) { setScene(ds.open === "folder" ? "folder" : "zip"); return; }
  if (ds.new) { setScene(S.scene === "start-zip" ? "zip" : "folder"); if (ds.new === "empty") { S.plan = emptyPlan(); S.snaps = []; S.from = null; setToolQuiet("face"); render(); } return; }
  if (ds.tool) return setTool(ds.tool);
  if (ds.view) return setView(ds.view);
  if (ds.pop) { S.pop = S.pop === ds.pop ? null : ds.pop; return render(); }
  if (ds.zoom) return zoomAt([S.vb.x + S.vb.w / 2, S.vb.y + S.vb.h / 2], +ds.zoom);
  if (ds.sel) { const [ty, id] = ds.sel.split(":"); S.sel = { t: ty, id }; return render(); }
  if (ds.preset) { S.preset = +ds.preset; if (S.draft?.phase === "partner") { S.typed = S.preset + "cm"; updatePartner(); } return render(); }
  if (t.dataset.unit) { S.unit = t.dataset.unit; return render(); }
  if (t.dataset.wkeep) { S.wallKeep = t.dataset.wkeep; return render(); }
  if (ds.wallmode) { S.wallMode = ds.wallmode; S.draft = null; return render(); }
  if (ds.armDev) { S.armDev = ds.armDev; return render(); }
  if (ds.armOp) { S.armOp = ds.armOp; S.opHinge = null; return render(); }
  if (ds.ophinge) { S.opHinge = ds.ophinge; return render(); }
  if (ds.warn) return goWarn(W[+ds.warn]);
  if (ds.restore) { S.pop = null; S.dialog = { kind: "restore", name: ds.restore }; return render(); }
  if (ds.hinge) { const o = selObj(); commit(() => { o.ov.hinge = ds.hinge; if (ds.hinge === opType(o).hinge) delete o.ov.hinge; }); return render(); }
  if (ds.swing) { const o = selObj(); commit(() => { o.swing = ds.swing; }); return render(); }
  if (ds.reset) { const o = selObj(); commit(() => { if (ds.reset === "all") o.ov = {}; else if (ds.reset === "w") o.w = mm2px(opType(o).w); else delete o.ov[ds.reset]; }); return render(); }
  switch (act) {
    case "undo": undo(); return render();
    case "redo": redo(); return render();
    case "sheet": if (e.target.closest(".dialog") && !e.target.closest('button[data-act="sheet"]')) return; S.sheet = !S.sheet; return render();
    case "flipswing": S.opFlip = !S.opFlip; return render();
    case "eavetool": setView("attic"); return setTool("eave");
    case "traceother": S.sel = null; return setTool("face");
    case "recal": S.dialog = { kind: "recal" }; return render();
    case "dorecal": S.dialog = null; render(); return flash("Plan scaled with the image. One undo step. (Prototype: nothing moved.)", "notice");
    case "replace": return flash("Replacing the image starts a fresh Calibration and never scales the plan.", "notice");
    case "removeimg": return flash("Removing the image keeps everything traced on it.", "notice");
    case "moveimg": S.moveImage = !S.moveImage; return flash(S.moveImage ? "Image unlocked: drag or nudge it with the arrow keys." : "Image locked.", "notice");
    case "addlevel": S.pop = null; render(); return flash("A new top Level takes over the roof and attic areas; its Eave faces start empty. (Prototype: one Level only.)", "notice");
    case "cancel": S.dialog = null; return render();
    case "dorestore": { const snp = S.snaps.find((x) => x.name === S.dialog.name); S.snaps.unshift({ name: "Before restoring " + snp.name, parent: S.from, date: "just now", plan: JSON.stringify(S.plan) }); S.plan = JSON.parse(snp.plan); S.history = []; S.future = []; S.from = snp.name; S.changedSince = false; S.sel = null; S.dialog = null; afterChange(); render(); return flash(`Restored ${snp.name}. Undo history cleared.`, "notice"); }
    case "snapsave": { const name = $("#sn").value.trim() || "unnamed"; S.snaps.unshift({ name, parent: S.from, date: "just now", plan: JSON.stringify(S.plan) }); S.from = name; S.changedSince = false; S.pop = null; render(); return flash(`Snapshot ${name} saved.`, "notice"); }
    case "download": S.pop = null; S.dirty = false; if (S.dialog?.kind === "close") { S.dialog = null; } render(); return flash("Downloaded sample-house.zip with every Snapshot.", "notice");
    case "close": S.pop = null; if (S.mode === "zip" && S.dirty) { S.dialog = { kind: "close" }; return render(); } return setScene(S.mode === "zip" ? "start-zip" : "start");
    case "doclose": return setScene("start-zip");
    case "retry": S.save = "saving"; renderStatus(); setTimeout(() => { S.save = "saved"; renderStatus(); }, 900); return;
    case "conflict": S.dialog = { kind: "conflict" }; return render();
    case "reload": S.dialog = null; S.plan = samplePlan(); S.history = []; S.future = []; S.save = "saved"; render(); return flash("Reloaded plan.json from disk.", "notice");
    case "keepmine": S.dialog = null; S.save = "saving"; render(); setTimeout(() => { S.save = "saved"; renderStatus(); }, 900); return;
    case "dodelface": return delFace(S.dialog.id);
  }
});
document.addEventListener("change", (e) => {
  const t = e.target, o = selObj();
  if (t.matches("[data-roomtype]")) { commit(() => setRoomType(o, t.value)); return render(); }
  if (t.matches("[data-roomname]")) { commit(() => { o.named = true; o.name = t.value; }); return render(); }
  if (t.matches("[data-outname]")) { commit(() => { plan().outdoorName = t.value || "Outdoor"; }); return render(); }
  if (t.matches("[data-devtype]")) { commit(() => { o.type = t.value; }); return render(); }
  if (t.matches("[data-devh]")) { const m = parseLen(t.value); if (m != null) commit(() => { o.ov.h = Math.round(m); if (o.ov.h === DEV[o.type].h) delete o.ov.h; }); return render(); }
  if (t.matches("[data-oph]")) { const k = t.dataset.oph, m = parseLen(t.value); if (m != null) commit(() => { o.ov[k] = Math.round(m); if (o.ov[k] === opType(o)[k]) delete o.ov[k]; }); return render(); }
  if (t.matches("[data-face]")) {
    const len = t.dataset.face === "len", v = len ? parseLen(t.value) : parseM(t.value); if (v == null || !o) return render();
    const g = faceGeo(o), b0 = [...o.b];
    if (len) { if (v <= 0) return render(); commit(() => movePointTo(b0, add(o.a, mul(g.u, mm2px(v))))); }
    else { const a = (v * Math.PI) / 180; commit(() => movePointTo(b0, add(o.a, [Math.cos(a) * g.L, -Math.sin(a) * g.L]))); }
    return render();
  }
  if (t.matches("[data-thick]")) {
    const w = P.walls.find((x) => x.id === t.dataset.thick), v = (parseLen(t.value) ?? NaN) / 10; if (!w || !(v > 0)) return render();
    const keep = faceById(t.dataset.keep), other = faceById(w.faces.find((x) => x !== keep.id)), g = faceGeo(keep);
    const now = dot(sub(mul(add(other.a, other.b), 0.5), keep.a), g.n);
    const off = mul(g.n, Math.sign(now) * v * PXCM);
    commit(() => onFaceRefs(other).forEach((r) => { r.o[r.k] = add(add(keep.a, mul(g.u, dot(sub(r.orig, keep.a), g.u))), off); })); // parallel to the kept face, at the typed distance
    if (v > 70) flash("Over 70 cm the faces no longer pair into a Wall.", "notice");
    return render();
  }
  if (t.matches("[data-areakind]")) { commit(() => { o.kind = t.value; }); return render(); }
  if (t.matches("[data-check]")) { const m = parseLen(t.value); if (m) S.cal.typed = m / 1000; return render(); }
  if (t.matches("[data-callen]")) { const m = parseLen(t.value); if (m) S.cal.len = m / 1000; return render(); }
  if (t.matches("[data-roof]")) { const k = t.dataset.roof, r = plan().roof; commit(() => { if (k === "kind") r.kind = t.value; if (k === "pitch") r.pitch = parseM(t.value) || r.pitch; if (k === "knee") r.knee = Math.round(parseLen(t.value) ?? r.knee); }); return render(); }
  if (t.matches('[data-act="headroom"]')) { S.headroom = t.checked; return renderPlan(); }
});
document.addEventListener("input", (e) => { if (e.target.matches("[data-underlay]")) document.documentElement.style.setProperty("--underlay", e.target.value / 100); });

// ---------- keys ----------
document.addEventListener("keydown", (e) => {
  if (e.key === "Alt") { S.alt = true; refreshLive(); }
  if (e.key === "Shift") S.shift = true;
  if (S.scene.startsWith("start") || S.scene === "error") { if (e.shiftKey && e.key === "ArrowLeft") cycle(-1); if (e.shiftKey && e.key === "ArrowRight") cycle(1); return; }
  if (S.dialog) { if (e.key === "Escape" && S.dialog.kind !== "conflict") { S.dialog = null; render(); } return; }
  if (S.sheet) { if (e.key === "Escape" || e.key === "?") { S.sheet = false; render(); } return; }
  if (e.target.closest("input, textarea, select, [contenteditable]")) { if (e.key === "Enter") e.target.blur(); return; }
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return render(); }
  if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); if (S.mode === "zip") { S.dirty = false; render(); return flash("Downloaded sample-house.zip with every Snapshot.", "notice"); } return flash("Saved automatically to the folder.", "notice"); }
  if (mod) return;
  if (e.shiftKey && e.key === "ArrowLeft") return cycle(-1);
  if (e.shiftKey && e.key === "ArrowRight") return cycle(1);
  if (e.key === "?") { S.sheet = true; return render(); }
  if (e.key === " ") { e.preventDefault(); S.space = true; return; }
  if (e.key === "PageUp") { e.preventDefault(); return setView("attic"); }
  if (e.key === "PageDown") { e.preventDefault(); return setView("floor"); }
  const d = S.draft;
  if (S.tool === "face" && d) {
    if ((/^[0-9.,]$/.test(e.key) || (S.typed && /^[mc]$/i.test(e.key))) && (S.wallMode === "single" || d.phase === "partner")) { S.typed += e.key; if (S.wallMode === "pair") updatePartner(); return refreshLive(); }
    if (e.key === "Backspace") { e.preventDefault(); if (S.typed) S.typed = S.typed.slice(0, -1); else if (S.wallMode === "single") { d.pts.pop(); if (!d.pts.length) S.draft = null; } if (S.wallMode === "pair") updatePartner(); return refreshLive(); }
    if (e.key === "Enter") {
      if (S.wallMode === "single") { if (S.typed) { const q = typedPoint(); if (q) d.pts.push(q); S.typed = ""; return refreshLive(); } return finishSingle(); }
      if (d.phase === "partner") { if (S.typed) updatePartner(); return commitPair(!!S.typed); }
    }
    if (e.key === "Escape") { if (S.wallMode === "single" && d.pts.length > 1) return finishSingle(); S.draft = null; S.typed = ""; return render(); }
    if (S.wallMode === "pair" && d.phase === "partner") return;
  }
  if (S.tool === "divider" && d) {
    if (e.key === "Backspace") { e.preventDefault(); d.pts.pop(); if (!d.pts.length) S.draft = null; return renderPlan(); }
    if (e.key === "Enter") return finishDivider();
    if (e.key === "Escape") { S.draft = null; return render(); }
  }
  if (isArea() && d) {
    if (e.key === "Enter") return closeArea();
    if (e.key === "Backspace") { e.preventDefault(); d.pts.pop(); if (!d.pts.length) S.draft = null; return renderPlan(); }
    if (e.key === "Escape") { S.draft = null; return render(); }
  }
  if (S.tool === "opening" && (e.key === "f" || e.key === "F")) { S.opFlip = !S.opFlip; if (S.cursor) S.prev = openingPreview(S.cursor); return render(); }
  if (S.tool === "opening" && (e.key === "g" || e.key === "G")) { const order = ["left", "right", "none"], cur = S.opHinge || OPS[S.armOp].hinge; S.opHinge = order[(order.indexOf(cur) + 1) % 3]; if (S.cursor) S.prev = openingPreview(S.cursor); return render(); }
  if (e.key === "Escape") {
    if (S.pop) { S.pop = null; return render(); }
    if (S.tool === "device" && S.armDev) { S.armDev = null; S.prev = null; return render(); }
    if (S.tool !== "select" && !S.sel) return setTool("select");
    S.sel = null; S.drag = null; return render();
  }
  if ((e.key === "Delete" || e.key === "Backspace") && S.sel) { e.preventDefault(); return deleteSel(); }
  if (e.key === "0") return fit();
  if (e.key === "+" || e.key === "=") return zoomAt([S.vb.x + S.vb.w / 2, S.vb.y + S.vb.h / 2], 1.25);
  if (e.key === "-") return zoomAt([S.vb.x + S.vb.w / 2, S.vb.y + S.vb.h / 2], 0.8);
  const tool = tools().find((t) => t.key === e.key.toUpperCase());
  if (tool && !e.shiftKey) setTool(tool.id);
});
document.addEventListener("keyup", (e) => { if (e.key === "Alt") { S.alt = false; refreshLive(); } if (e.key === "Shift") S.shift = false; if (e.key === " ") S.space = false; });
function refreshLive() {
  if (S.cursor && S.tool === "face" && S.wallMode === "single") { const d = S.draft; S.snap = snap(S.cursor, d?.pts[d.pts.length - 1]); if (S.typed && d) { const q = typedPoint(); if (q) S.snap = { ...S.snap, p: q, kind: "Typed length" }; } }
  if (S.tool === "face" && S.wallMode === "pair" && S.draft?.phase === "partner") updatePartner();
  renderPlan();
}
window.addEventListener("resize", renderPlan);
window.addEventListener("beforeunload", (e) => { if (S.mode === "zip" && S.dirty) e.preventDefault(); });

freshSnaps();
const [h0, ...extra] = location.hash.slice(1).split("&");
setScene(SCENES.some((x) => x.id === h0) ? h0 : "folder");
// deep links for review, e.g. #folder&view=attic&tool=trunk&pop=warn&sel=device:de-9&sheet=1
for (const kv of extra) { const [k, v] = kv.split("="); if (k === "view") S.view = v; if (k === "tool") setToolQuiet(v); if (k === "pop") S.pop = v; if (k === "sheet") S.sheet = true; if (k === "arm") S.armDev = v; if (k === "dialog") S.dialog = { kind: v, name: "v2", ops: 1, devs: 2 }; if (k === "sel") { const [t, id] = v.split(":"); S.sel = { t, id }; } if (k === "mode") S.wallMode = v; }
if (extra.length) render();
const img = new Image(); img.onload = () => { buildMask(img); }; img.src = IMG;
