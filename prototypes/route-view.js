// Wirepath route view prototype: three.js scene and UI wiring.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { ROOMS, OUTDOOR, AREAS, CIRCUITS, TERMINALS, WALL_RUNS, CEILING, ATTIC, FOOT, RIDGE_Y, route, conduitFor } from './route-model.js';

const $ = id => document.getElementById(id);
const viewport = $('viewport');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function fail(msg) {
  window.__routeViewReady = true;
  $('state-loading').hidden = true;
  if (msg) $('error-text').textContent = msg;
  $('state-error').hidden = false;
}

// ---------- colours from tokens ----------
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const rootStyle = getComputedStyle(document.documentElement);
function token(name) {
  const v = rootStyle.getPropertyValue(name).trim();
  probe.clearRect(0, 0, 1, 1); probe.fillStyle = v; probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
}

// ---------- coordinates ----------
const CX = (FOOT.x0 + FOOT.x1) / 2, CY = (FOOT.y0 + FOOT.y1) / 2;
const V = (x, y, z) => new THREE.Vector3(x - CX, z, y - CY);

// ---------- renderer ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (e) {
  fail('WebGL is turned off in this browser, so the 3D view cannot draw. Turn on hardware acceleration, or open the page in a recent Chrome, Safari or Firefox.');
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
viewport.prepend(renderer.domElement);
renderer.domElement.setAttribute('aria-label', '3D view of the sample house with routed cables');
renderer.domElement.setAttribute('role', 'img');
const labelRenderer = new CSS2DRenderer({ element: $('labels') });

const scene = new THREE.Scene();
scene.background = token('--color-paper');
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = !reduceMotion;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 4; controls.maxDistance = 45;

scene.add(new THREE.AmbientLight(0xffffff, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(6, 14, 8); scene.add(sun);

// ---------- static house ----------
const layers = { roof: new THREE.Group(), ceiling: new THREE.Group(), walls: new THREE.Group(), areas: new THREE.Group(), devices: new THREE.Group(), labels: new THREE.Group() };
Object.values(layers).forEach(g => scene.add(g));
const lineMat = (name, opacity) => new THREE.LineBasicMaterial({ color: token(name), transparent: true, opacity, depthWrite: false });
const fillMat = (name, opacity) => new THREE.MeshBasicMaterial({ color: token(name), transparent: opacity < 1, opacity, depthWrite: false, side: THREE.DoubleSide });

function outline(geo, mat, pos) { const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo), mat); l.position.copy(pos); return l; }
function slab(r, name, y = 0) {
  const g = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0, 0.06, r.y1 - r.y0), new THREE.MeshLambertMaterial({ color: token(name) }));
  g.position.copy(V((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, y - 0.03));
  scene.add(g);
}
for (const r of ROOMS) slab(r, '--slab');
for (const r of OUTDOOR) slab(r, '--slab-out', -0.02);

// walls from merged room edges
function mergedWalls() {
  const h = new Map(), v = new Map();
  const push = (m, k, a, b) => { k = Math.round(k * 100) / 100; if (!m.has(k)) m.set(k, []); m.get(k).push([Math.min(a, b), Math.max(a, b)]); };
  for (const r of ROOMS) { push(h, r.y0, r.x0, r.x1); push(h, r.y1, r.x0, r.x1); push(v, r.x0, r.y0, r.y1); push(v, r.x1, r.y0, r.y1); }
  const merge = list => { list.sort((a, b) => a[0] - b[0]); const out = []; for (const s of list) { const l = out[out.length - 1]; if (l && s[0] <= l[1] + 1e-6) l[1] = Math.max(l[1], s[1]); else out.push([...s]); } return out; };
  const walls = [];
  for (const [y, l] of h) for (const [a, b] of merge(l)) walls.push({ x0: a, x1: b, y0: y, y1: y });
  for (const [x, l] of v) for (const [a, b] of merge(l)) walls.push({ x0: x, x1: x, y0: a, y1: b });
  return walls;
}
const wallFill = fillMat('--wall', 0.07), wallEdge = lineMat('--wall', 0.42);
for (const w of mergedWalls()) {
  const t = 0.1, lx = Math.max(w.x1 - w.x0, t), ly = Math.max(w.y1 - w.y0, t);
  const geo = new THREE.BoxGeometry(lx, CEILING, ly);
  const m = new THREE.Mesh(geo, wallFill); m.position.copy(V((w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, CEILING / 2)); m.renderOrder = 1;
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), wallEdge); e.position.copy(m.position);
  layers.walls.add(m, e);
}
// ceilings
const ceilFill = fillMat('--ceiling', 0.12), ceilEdge = lineMat('--ceiling', 0.5);
for (const r of ROOMS) {
  const geo = new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, ceilFill); m.position.copy(V((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, CEILING)); m.renderOrder = 2;
  layers.ceiling.add(m, outline(geo, ceilEdge, m.position));
}
// gable roof, ridge along x
{
  const eave = CEILING + 0.05, ridgeZ = CEILING + 2.3, o = 0.4;
  const x0 = FOOT.x0 - o, x1 = FOOT.x1 + o, yN = FOOT.y0 - o, yS = FOOT.y1 + o;
  const p = [V(x0, yN, eave), V(x1, yN, eave), V(x1, RIDGE_Y, ridgeZ), V(x0, RIDGE_Y, ridgeZ), V(x0, yS, eave), V(x1, yS, eave)];
  const idx = [0, 1, 2, 0, 2, 3, 3, 2, 5, 3, 5, 4];
  const geo = new THREE.BufferGeometry().setFromPoints(p); geo.setIndex(idx); geo.computeVertexNormals();
  layers.roof.add(new THREE.Mesh(geo, fillMat('--ceiling', 0.1)));
  const lines = [0, 1, 1, 2, 2, 3, 3, 0, 3, 4, 4, 5, 5, 2].map(i => p[i]);
  layers.roof.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), lineMat('--wall', 0.5)));
}
// attic areas
function areaRect(r, name, op) {
  const geo = new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, fillMat(name, op)); m.position.copy(V((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, CEILING + 0.03)); m.renderOrder = 3;
  layers.areas.add(m, outline(geo, lineMat(name, 0.8), m.position));
}
AREAS.trunk.forEach(r => areaRect(r, '--area-trunk', 0.14));
AREAS.avoid.forEach(r => areaRect(r, '--area-avoid', 0.16));
AREAS.keepout.forEach(r => areaRect(r, '--area-keepout', 0.28));
{ // chimney
  const c = AREAS.keepout[0];
  const geo = new THREE.BoxGeometry(c.x1 - c.x0, CEILING + 3, c.y1 - c.y0);
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: token('--color-paper-3') }));
  m.position.copy(V((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, (CEILING + 3) / 2)); scene.add(m);
}
// devices
const devMat = new THREE.MeshLambertMaterial({ color: token('--device') });
const boxMat = new THREE.MeshLambertMaterial({ color: token('--box') });
function addBox(w, h, d, x, y, z, mat) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.copy(V(x, y, z)); layers.devices.add(m); return m; }
for (const t of Object.values(TERMINALS)) {
  if (t.kind === 'box') addBox(0.1, 0.1, 0.1, t.x, t.y, t.z, boxMat);
  else if (t.kind === 'light') { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 20), devMat); m.position.copy(V(t.x, t.y, CEILING - 0.02)); layers.devices.add(m); }
  else if (t.kind === 'light-wall') addBox(0.12, 0.12, 0.12, t.x, t.y, t.z, devMat);
  else if (t.kind === 'device') addBox(0.18, 0.18, 0.18, t.x, t.y, t.z, devMat);
  else if (t.kind === 'board') {
    addBox(0.14, 0.75, 0.5, t.x, t.y, t.z, boxMat);
    const el = document.createElement('div'); el.className = 'board-label'; el.textContent = 'Board';
    const l = new CSS2DObject(el); l.position.copy(V(t.x, t.y, t.z + 0.6)); layers.devices.add(l);
  }
}
for (const w of WALL_RUNS) {
  for (const s of (w.sockets || [])) addBox(0.08, 0.08, 0.08, s[0], s[1], s[2], devMat);
  if (w.switchAt) addBox(0.07, 0.1, 0.07, w.switchAt[0], w.switchAt[1], w.switchAt[2], devMat);
}
for (const r of [...ROOMS, ...OUTDOOR]) {
  const el = document.createElement('div'); el.className = 'room-label'; el.textContent = r.name;
  const l = new CSS2DObject(el); l.position.copy(V((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0.05)); layers.labels.add(l);
}

// ---------- cables ----------
const circuitColor = Object.fromEntries(CIRCUITS.map(c => [c.id, token('--c-' + c.id)]));
const mats = {};
for (const c of CIRCUITS) {
  mats[c.id] = {
    normal: new THREE.MeshLambertMaterial({ color: circuitColor[c.id] }),
    dim: new THREE.MeshLambertMaterial({ color: circuitColor[c.id], transparent: true, opacity: 0.16, depthWrite: false }),
    hi: new THREE.MeshLambertMaterial({ color: circuitColor[c.id], emissive: circuitColor[c.id], emissiveIntensity: 0.35 }),
  };
}
const pickMat = new THREE.MeshBasicMaterial({ visible: false });
const cableGroup = new THREE.Group(); scene.add(cableGroup);
const SLOT = 0.036, R = 0.014;
let tubes = [], picks = [], runLabel = null;

function tube(points, circuit, segId) {
  const path = new THREE.CurvePath();
  for (let i = 1; i < points.length; i++) if (points[i].distanceToSquared(points[i - 1]) > 1e-8) path.add(new THREE.LineCurve3(points[i - 1], points[i]));
  if (!path.curves.length) return;
  const m = new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(2, path.curves.length * 6), R, 6, false), mats[circuit].normal);
  m.userData = { circuit, segId }; cableGroup.add(m); tubes.push(m);
}
function pick(points, segId) {
  const path = new THREE.CurvePath();
  for (let i = 1; i < points.length; i++) if (points[i].distanceToSquared(points[i - 1]) > 1e-8) path.add(new THREE.LineCurve3(points[i - 1], points[i]));
  if (!path.curves.length) return;
  const m = new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(2, path.curves.length * 2), 0.11, 5, false), pickMat);
  m.userData = { segId }; cableGroup.add(m); picks.push(m);
}

function drawResult(res) {
  for (const m of [...tubes, ...picks]) { m.geometry.dispose(); cableGroup.remove(m); }
  tubes = []; picks = [];
  const { grid, edgeSeg, edgeCables, dropSeg, cableInfo, segments } = res;
  const offsetOf = (key, id) => { const cs = edgeCables.get(key); const k = cs.indexOf(id); return (k - (cs.length - 1) / 2) * SLOT; };

  for (const c of Object.values(cableInfo)) {
    if (c.wallRun || !c.routed) continue;
    const p = c.path, keys = c.keys;
    const P = p.map(n => grid.pos(n));
    const dir = i => { const a = P[i], b = P[i + 1]; const dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
    const nrm = d => [-d[1], d[0]];
    const S = [], E = [];
    for (let i = 0; i < keys.length; i++) {
      const d = dir(i), n = nrm(d), o = offsetOf(keys[i], c.id);
      if (i === 0) S[0] = [P[0][0] + n[0] * o, P[0][1] + n[1] * o];
      if (i === keys.length - 1) { E[i] = [P[i + 1][0] + n[0] * o, P[i + 1][1] + n[1] * o]; continue; }
      const d2 = dir(i + 1), n2 = nrm(d2), o2 = offsetOf(keys[i + 1], c.id), N = P[i + 1];
      if (Math.abs(d[0] * d2[0] + d[1] * d2[1]) < 0.5) { // corner
        const q = [N[0] + n[0] * o + n2[0] * o2, N[1] + n[1] * o + n2[1] * o2]; E[i] = q; S[i + 1] = q;
      } else if (Math.abs(o - o2) < 1e-6) {
        const q = [N[0] + n[0] * o, N[1] + n[1] * o]; E[i] = q; S[i + 1] = q;
      } else {
        const j = Math.min(0.06, (Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1])) / 3);
        E[i] = [N[0] - d[0] * j + n[0] * o, N[1] - d[1] * j + n[1] * o];
        S[i + 1] = [N[0] + d2[0] * j + n2[0] * o2, N[1] + d2[1] * j + n2[1] * o2];
      }
    }
    // group edges by segment
    let cur = null, pts = [];
    const flush = () => { if (cur !== null) tube(pts, c.circuit, cur); };
    for (let i = 0; i < keys.length; i++) {
      const sid = edgeSeg.get(keys[i]);
      if (sid !== cur) { const last = pts[pts.length - 1]; flush(); cur = sid; pts = last ? [last] : []; }
      pts.push(V(S[i][0], S[i][1], ATTIC), V(E[i][0], E[i][1], ATTIC));
    }
    flush();
    // drops at both ends
    for (const [end, tid] of [[S[0], c.from], [E[keys.length - 1], c.to]]) {
      const t = TERMINALS[tid], seg = segments[dropSeg[tid]];
      const k = seg.cables.indexOf(c.id), o = (k - (seg.cables.length - 1) / 2) * SLOT;
      const ax = t.axis === 'x' ? [1, 0] : [0, 1];
      const x = t.x + ax[0] * o, y = t.y + ax[1] * o;
      tube([V(end[0], end[1], ATTIC), V(x, y, ATTIC), V(x, y, t.topZ)], c.circuit, seg.id);
    }
  }
  for (const s of segments) {
    if (s.kind === 'attic') pick(s.pts.map(([x, y]) => V(x, y, ATTIC)), s.id);
    else if (s.kind === 'drop') { const t = TERMINALS[s.terminal]; pick([V(t.x, t.y, ATTIC), V(t.x, t.y, t.topZ)], s.id); }
    else {
      const w = s.wall;
      if (w.horizontal.length > 1) { const pts = w.horizontal.map(q => V(...q)); tube(pts, w.circuit, s.id); pick(pts, s.id); }
      for (const st of w.stubs) { const pts = st.map(q => V(...q)); tube(pts, w.circuit, s.id); pick(pts, s.id); }
    }
  }
  applyVisibility();
}

// ---------- state ----------
const state = { useTrunk: true, dismissCrossings: false, passes: 0, hidden: new Set(), selected: null, proposal: null };
let result = null, previous = null;

function compute(passes = state.passes) { return route({ useTrunk: state.useTrunk, dismissCrossings: state.dismissCrossings, passes }); }

function applyVisibility() {
  const sel = state.selected;
  for (const m of tubes) {
    const hidden = state.hidden.has(m.userData.circuit);
    m.visible = !hidden;
    const set = mats[m.userData.circuit];
    m.material = sel === null ? set.normal : (m.userData.segId === sel ? set.hi : set.dim);
  }
}
const segVisible = s => s.cables.some(id => !state.hidden.has(id.split(':')[0]));

// ---------- formatting ----------
const fmt = (n, d = 1) => n.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const metres = (n, d = 1) => `${fmt(n, d)}<span class="u">&thinsp;m</span>`;
function delta(cur, prev, unit, d, lowerIsBetter = true) {
  if (prev === undefined || prev === null) return '';
  const diff = cur - prev;
  if (Math.abs(diff) < Math.pow(10, -d) / 2) return '<span class="delta">no change</span>';
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  return `<span class="delta ${good ? 'good' : 'bad'}">${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff), d)}${unit}</span>`;
}

function renderSummary() {
  const s = result.summary, p = previous && previous.summary;
  $('summary').innerHTML = `
    <div class="fig"><dt>Total cable</dt><dd><span class="val">${metres(s.total)}</span>${p ? delta(s.total, p.total, ' m', 1) : ''}</dd></div>
    <div class="fig"><dt>Drill points</dt><dd><span class="val">${s.drills}</span>${p ? delta(s.drills, p.drills, '', 0) : ''}</dd></div>
    <div class="fig"><dt>In shared trunks</dt><dd><span class="val">${Math.round(s.trunkShare * 100)}<span class="u">&thinsp;%</span></span>${p ? delta(Math.round(s.trunkShare * 100), Math.round(p.trunkShare * 100), ' %', 0, false) : ''}</dd></div>
    <div class="fig"><dt>Walkway crossings</dt><dd><span class="val">${s.crossings}</span>${p ? delta(s.crossings, p.crossings, '', 0) : ''}</dd></div>
    ${s.unrouted ? `<p class="warn">${s.unrouted} cable${s.unrouted > 1 ? 's have' : ' has'} no route. Allow walkway crossings or move the box.</p>` : ''}`;
}

function renderCircuits() {
  const groups = ['Lighting', 'Sockets', 'Dedicated'];
  $('circuit-groups').innerHTML = groups.map(g => `
    <div class="group-name">${g}</div>
    <ul class="circuits">${CIRCUITS.filter(c => c.kind === g).map(c => `
      <li><label class="circuit" for="cb-${c.id}">
        <input type="checkbox" id="cb-${c.id}" data-circuit="${c.id}" ${state.hidden.has(c.id) ? '' : 'checked'}>
        <span class="swatch" style="--sw: var(--c-${c.id})"></span>
        <span class="name"><b>${c.id}</b>${c.name}</span>
        <span class="len num">${result ? fmt(result.summary.perCircuit[c.id] || 0) + '&thinsp;m' : ''}</span>
      </label></li>`).join('')}
    </ul>`).join('');
}
$('circuit-groups').addEventListener('change', e => {
  const id = e.target.dataset.circuit; if (!id) return;
  if (e.target.checked) state.hidden.delete(id); else state.hidden.add(id);
  applyVisibility(); renderRuns();
});
$('all-on').addEventListener('click', () => { state.hidden.clear(); renderCircuits(); applyVisibility(); renderRuns(); });
$('all-off').addEventListener('click', () => { CIRCUITS.forEach(c => state.hidden.add(c.id)); renderCircuits(); applyVisibility(); renderRuns(); });

const circuitOf = id => id.split(':')[0];
function renderInspector() {
  const el = $('inspector');
  const s = state.selected !== null ? result.segments[state.selected] : null;
  if (!s) {
    el.innerHTML = `<div class="insp-title"><h2>No run selected</h2><p>Click a cable run in the view to see its cables and the conduit it needs.</p></div>`;
    return;
  }
  const cables = s.cables.map(id => result.cableInfo[id]);
  const types = {}; cables.forEach(c => { types[c.type] = (types[c.type] || 0) + 1; });
  const cd = conduitFor(cables.map(c => c.type));
  const conduit = cd.size
    ? `<div class="big">${cd.n > 1 ? cd.n + '&thinsp;×&thinsp;' : ''}${cd.size}</div><p>Fill ${Math.round(cd.fill * 100)}&thinsp;% of the ${Math.round(cd.limit * 100)}&thinsp;% limit${cd.n > 1 ? ' in each conduit' : ''}. Cable area ${fmt(cd.total, 0)}&thinsp;mm².</p>`
    : `<div class="big">Open bundle</div><p>${fmt(cd.total, 0)}&thinsp;mm² of cable does not fit four M50 conduits. Lay it on a cable tray above the insulation.</p>`;
  const kind = { attic: 'Attic run', drop: 'Vertical drop', wall: 'Wall zone run' }[s.kind];
  el.innerHTML = `
    <div class="insp-title"><h2>${s.label}</h2><p>Run ${s.id + 1}, ${kind.toLowerCase()}</p></div>
    <dl class="kv">
      <dt>Length</dt><dd>${metres(s.length, 2)}</dd>
      <dt>Cables</dt><dd>${cables.length}</dd>
      <dt>Types</dt><dd>${Object.entries(types).map(([t, n]) => `${n}&thinsp;×&thinsp;${t}`).join(', ')}</dd>
    </dl>
    <table class="cables"><thead><tr><th>Circuit</th><th>Cable</th><th>Type</th></tr></thead><tbody>
      ${cables.map(c => `<tr><td><span class="cid"><span class="swatch" style="--sw: var(--c-${c.circuit})"></span>${c.circuit}</span></td><td>${c.role}</td><td>${c.type}</td></tr>`).join('')}
    </tbody></table>
    <div class="conduit ticks"><span class="field-label">Conduit suggestion</span>${conduit}</div>
    <button type="button" class="btn btn--line" id="clear-sel">Clear selection</button>`;
  $('clear-sel').addEventListener('click', () => select(null));
}

function renderRuns() {
  if (!result) return;
  const runs = result.segments.filter(s => s.kind !== 'wall' && segVisible(s)).sort((a, b) => b.cables.length - a.cables.length || b.length - a.length).slice(0, 6);
  $('runs').innerHTML = runs.length ? runs.map(s => `<li><button type="button" data-seg="${s.id}" aria-pressed="${state.selected === s.id}"><span>${s.label}</span><span class="n">Run ${s.id + 1}, ${s.cables.length} cables</span></button></li>`).join('') : '<li class="hint">All circuits are hidden. Turn one on in the circuit list.</li>';
}
$('runs').addEventListener('click', e => { const b = e.target.closest('button[data-seg]'); if (b) select(+b.dataset.seg); });

function select(id) {
  state.selected = id;
  if (runLabel) { scene.remove(runLabel); runLabel = null; }
  if (id !== null) {
    const s = result.segments[id];
    let p;
    if (s.kind === 'attic') { const m = s.pts[(s.pts.length / 2) | 0]; p = V(m[0], m[1], ATTIC + 0.25); }
    else if (s.kind === 'drop') { const t = TERMINALS[s.terminal]; p = V(t.x, t.y, ATTIC + 0.25); }
    else { const q = s.wall.horizontal[0] || s.wall.stubs[0][0]; p = V(q[0], q[1], q[2] + 0.25); }
    const el = document.createElement('div'); el.className = 'run-label'; el.textContent = `Run ${id + 1}, ${fmt(s.length, 2)} m`;
    runLabel = new CSS2DObject(el); runLabel.position.copy(p); scene.add(runLabel);
  }
  applyVisibility(); renderInspector(); renderRuns();
}

// ---------- routing actions ----------
function commit(next, keepPrevious = true) {
  previous = keepPrevious ? result : null;
  result = next;
  state.selected = null;
  drawResult(result); renderSummary(); renderCircuits(); renderRuns(); select(null);
}
function reroute() { clearProposal(); commit(compute()); }

$('opt-trunk').addEventListener('change', e => { state.useTrunk = e.target.checked; reroute(); });
for (const [id, val] of [['walk-allow', false], ['walk-dismiss', true]]) {
  $(id).addEventListener('click', () => {
    if (state.dismissCrossings === val) return;
    state.dismissCrossings = val;
    $('walk-allow').setAttribute('aria-pressed', String(!val)); $('walk-dismiss').setAttribute('aria-pressed', String(val));
    reroute();
  });
}

function clearProposal() {
  if (state.proposal) { state.proposal = null; $('proposal-slot').innerHTML = ''; }
  $('reoptimize').disabled = false;
}
$('reoptimize').addEventListener('click', () => {
  const btn = $('reoptimize');
  btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Routing';
  requestAnimationFrame(() => setTimeout(() => {
    const cand = compute(3);
    btn.removeAttribute('aria-busy'); btn.textContent = 'Re-optimize';
    const a = result.summary, b = cand.summary;
    const same = cand.segments.length === result.segments.length && Math.abs(a.total - b.total) < 0.05 && Math.round(a.trunkShare * 100) === Math.round(b.trunkShare * 100);
    if (same) {
      $('proposal-slot').innerHTML = `<div class="proposal" role="status"><span>Already optimised. ${cand.passesRun} rip-up passes found no better routing.</span><button type="button" class="btn btn--line" id="prop-ok">Close</button></div>`;
      $('prop-ok').addEventListener('click', clearProposal);
      state.proposal = 'none'; return;
    }
    const before = result;
    state.proposal = cand;
    commit(cand);
    const dl = b.total - a.total, ds = Math.round(b.trunkShare * 100) - Math.round(a.trunkShare * 100);
    const parts = [];
    if (ds) parts.push(`<strong>${Math.round(b.trunkShare * 100)}&thinsp;%</strong> of attic cable in shared trunks (was ${Math.round(a.trunkShare * 100)}&thinsp;%)`);
    parts.push(`${dl > 0 ? '+' : '−'}${fmt(Math.abs(dl))}&thinsp;m cable`);
    if (b.drills !== a.drills) parts.push(`${b.drills - a.drills > 0 ? '+' : '−'}${Math.abs(b.drills - a.drills)} drill points`);
    $('proposal-slot').innerHTML = `<div class="proposal" role="status"><span>Re-optimize: ${parts.join(', ')}.</span><button type="button" class="btn" id="prop-accept">Accept</button><button type="button" class="btn btn--line" id="prop-reject">Keep current</button></div>`;
    btn.disabled = true;
    $('prop-accept').addEventListener('click', () => { state.passes = 3; clearProposal(); });
    $('prop-reject').addEventListener('click', () => { clearProposal(); commit(before, false); });
  }, 0));
});

// ---------- layers ----------
const layerMap = { 'ly-roof': 'roof', 'ly-ceiling': 'ceiling', 'ly-walls': 'walls', 'ly-areas': 'areas', 'ly-devices': 'devices', 'ly-labels': 'labels' };
for (const [id, name] of Object.entries(layerMap)) {
  const input = $(id);
  layers[name].visible = input.checked;
  input.addEventListener('change', () => {
    layers[name].visible = input.checked;
    layers[name].traverse(o => { if (o.isCSS2DObject) o.element.hidden = !input.checked; });
  });
}
layers.roof.visible = $('ly-roof').checked;

// ---------- camera ----------
const VIEWS = {
  oblique: { pos: new THREE.Vector3(11, 13, 16), target: new THREE.Vector3(0, 1.4, 0) },
  top: { pos: new THREE.Vector3(0, 24, 0.01), target: new THREE.Vector3(0, 0, 0) },
  front: { pos: new THREE.Vector3(0, 3.5, 19), target: new THREE.Vector3(0, 1.6, 0) },
};
let camAnim = null;
function setView(name) {
  const v = VIEWS[name];
  document.querySelectorAll('[data-cam]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cam === name)));
  if (reduceMotion) { camera.position.copy(v.pos); controls.target.copy(v.target); controls.update(); return; }
  camAnim = { t0: performance.now(), from: camera.position.clone(), fromT: controls.target.clone(), to: v.pos, toT: v.target };
}
document.querySelectorAll('[data-cam]').forEach(b => b.addEventListener('click', () => setView(b.dataset.cam)));
camera.position.copy(VIEWS.oblique.pos); controls.target.copy(VIEWS.oblique.target); controls.update();

// ---------- picking ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const tip = $('tip');
function hit(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(picks, false);
  for (const h of hits) { const s = result.segments[h.object.userData.segId]; if (segVisible(s)) return s; }
  return null;
}
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) { down = null; return; }
  down = null; const s = hit(e); select(s ? s.id : null);
});
let hoverPending = false;
renderer.domElement.addEventListener('pointermove', e => {
  if (hoverPending || e.buttons) return; hoverPending = true;
  requestAnimationFrame(() => {
    hoverPending = false;
    const s = result && hit(e);
    renderer.domElement.style.cursor = s ? 'pointer' : '';
    if (s) {
      tip.hidden = false; tip.textContent = `Run ${s.id + 1}, ${s.cables.length} cable${s.cables.length > 1 ? 's' : ''}, ${fmt(s.length, 2)} m`;
      tip.style.left = `${e.clientX + 14}px`; tip.style.top = `${e.clientY + 14}px`;
    } else tip.hidden = true;
  });
});
renderer.domElement.addEventListener('pointerleave', () => { tip.hidden = true; });

// ---------- loop ----------
function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h); labelRenderer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);
resize();

const ease = t => 1 - Math.pow(1 - t, 3);
function frame(now) {
  if (camAnim) {
    const t = Math.min(1, (now - camAnim.t0) / 420), k = ease(t);
    camera.position.lerpVectors(camAnim.from, camAnim.to, k);
    controls.target.lerpVectors(camAnim.fromT, camAnim.toT, k);
    if (t === 1) camAnim = null;
  }
  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// ---------- start ----------
try {
  commit(compute(), false);
  $('state-loading').hidden = true;
  $('legend').hidden = false; $('cam-controls').hidden = false;
  window.__routeViewReady = true;
  requestAnimationFrame(frame);
} catch (e) {
  console.error(e);
  fail('Routing the sample house failed. Reload the page; if it fails again, the sample data has a box the router cannot reach.');
}
