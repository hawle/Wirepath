// PROTOTYPE (throwaway): the 3D view of the Plan on screen. View only; selection is shared with 2D.
import { CameraControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { applyEdit } from "@wirepath/engine";
import { useSession, sessionStore } from "../session/store.ts";
import type { SelectionItem } from "../session/selection.ts";
import { useWarningEntries } from "../warnings/useWarnings.ts";
import { buildScene, lastBuild, M, type Built, type Palette, type Pick, type SceneCache } from "./buildScene.ts";
import { cameraMemory, useView3d, view3dStore, type Preset } from "./view3dStore.ts";
import styles from "./Scene3D.module.css";

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function readPalette(): Palette {
  const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const el = document.createElement("div");
  document.body.appendChild(el);
  const c = (expr: string) => {
    el.style.color = expr;
    const v = getComputedStyle(el).color;
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#000";
    probe.fillStyle = v;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    return new THREE.Color().setRGB(r! / 255, g! / 255, b! / 255, THREE.SRGBColorSpace);
  };
  const pal: Palette = {
    paper: c("var(--color-paper)"),
    slab: c("var(--color-paper-3)"),
    wall: c("var(--point-mid)"),
    room: c("color-mix(in oklab, var(--point-lo) 34%, var(--color-paper-2))"),
    device: c("var(--point-hi)"),
    accent: c("var(--color-accent)"),
    warn: c("var(--warn)"),
    trunk: c("var(--color-success)"),
    avoid: c("var(--warn)"),
    keepout: c("var(--keepout)"),
    ceiling: c("var(--point-lo)"),
    glass: c("var(--point-hi)"),
  };
  el.remove();
  return pal;
}

const keyOf = (i: SelectionItem) => `${i.kind}:${i.id}`;

/** The last selection made in 3D itself: it is visible already, so it never widens the view. */
let pickedIn3d: readonly SelectionItem[] | null = null;
const select3d = (items: readonly SelectionItem[]) => {
  pickedIn3d = items;
  sessionStore.getState().select(items);
};

interface Hit {
  pick: Pick;
  distance: number;
}

function visibleInTree(o: THREE.Object3D | null): boolean {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/** All distinct objects under a screen point, in picking order (smaller kind first, then nearest). */
function hitsAt(built: Built, camera: THREE.Camera, ndc: THREE.Vector2): Hit[] {
  const ray = new THREE.Raycaster();
  ray.params.Line = { threshold: 0.02 };
  ray.setFromCamera(ndc, camera);
  const seen = new Map<string, Hit>();
  for (const x of ray.intersectObjects(built.pickables, false)) {
    if (!visibleInTree(x.object)) continue;
    const pick = x.object.userData.pick as Pick;
    const k = keyOf(pick.item);
    if (!seen.has(k)) seen.set(k, { pick, distance: x.distance });
  }
  return [...seen.values()].sort((a, b) => a.pick.rank - b.pick.rank || a.distance - b.distance);
}

function Contents({
  built,
  onHits,
  hover,
}: {
  built: Built;
  onHits: (hits: Hit[], at: { x: number; y: number }, button: number, dbl: boolean) => void;
  hover: string | null;
}) {
  const { camera, gl } = useThree();
  const controls = useRef<CameraControls>(null);
  const plan = useSession((s) => s.plan)!;
  const selection = useSession((s) => s.selection);
  const upTo = useView3d((s) => s.upTo);
  const roof = useView3d((s) => s.roof);
  const presetRequest = useView3d((s) => s.presetRequest);
  const frameRequest = useView3d((s) => s.frameRequest);
  const entries = useWarningEntries();
  const pal = useMemo(readPalette, []);

  // PROTOTYPE (perf ticket): the perf run drives the camera and reads draw calls from here.
  useEffect(() => {
    perfHook.controls = controls.current;
  });
  useFrame(() => {
    perfHook.calls = gl.info.render.calls;
    perfHook.triangles = gl.info.render.triangles;
    perfHook.geometries = gl.info.memory.geometries;
  });

  // Levels up to the chosen one; the roof only with the top Level and the switch on.
  const sortedLevels = useMemo(() => [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm), [plan]);
  useEffect(() => {
    const limit = upTo === null ? Infinity : (plan.levels.find((l) => l.id === upTo)?.elevationMm ?? Infinity);
    for (const l of sortedLevels) {
      const g = built.levels.get(l.id);
      if (g) g.visible = l.elevationMm <= limit;
    }
    for (const g of built.roofs.values()) g.visible = roof;
  }, [built, upTo, roof, sortedLevels, plan]);

  // Selecting something hidden widens the view to include it.
  useEffect(() => {
    if (selection === pickedIn3d || (selection.length > 0 && pickedIn3d?.[0]?.id === selection[0]?.id)) return;
    const st = view3dStore.getState();
    for (const item of selection) {
      const obj = built.pickables.find((o) => (o.userData.pick as Pick).item.id === item.id);
      if (!obj) continue;
      const lvl = plan.levels.find((l) => l.id === (obj.userData.pick as Pick).levelId);
      const limit = st.upTo === null ? Infinity : (plan.levels.find((l) => l.id === st.upTo)?.elevationMm ?? Infinity);
      if (lvl && lvl.elevationMm > limit) st.setUpTo(lvl.id);
      if (item.kind === "attic-area" && !st.roof) st.setRoof(true);
    }
  }, [selection, built, plan]);

  // Highlights: selection (accent outline + tint) and the hovered menu line.
  const highlight = useMemo(() => {
    const g = new THREE.Group();
    const keys = new Set(selection.map(keyOf));
    const tint = new THREE.MeshBasicMaterial({ color: pal.accent, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    const line = new THREE.LineBasicMaterial({ color: pal.accent, transparent: true, opacity: 1, depthTest: false });
    const hoverLine = new THREE.LineBasicMaterial({ color: pal.device, transparent: true, opacity: 0.9, depthTest: false });
    for (const o of built.pickables) {
      const pick = o.userData.pick as Pick;
      const k = keyOf(pick.item);
      const sel = keys.has(k);
      if (!sel && k !== hover) continue;
      if (!visibleInTree(o)) continue;
      const mesh = o as THREE.Mesh;
      o.updateWorldMatrix(true, false);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), sel ? line : hoverLine);
      edges.applyMatrix4(o.matrixWorld);
      edges.renderOrder = 10;
      g.add(edges);
      if (sel) {
        const t = new THREE.Mesh(mesh.geometry, tint);
        t.applyMatrix4(o.matrixWorld);
        t.renderOrder = 9;
        g.add(t);
      }
    }
    return g;
  }, [built, selection, hover, pal, upTo, roof]); // eslint-disable-line react-hooks/exhaustive-deps

  // Warning markers: amber diamonds on the objects.
  const markers = useMemo(() => {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: pal.warn });
    const geo = new THREE.OctahedronGeometry(0.14);
    for (const e of entries) {
      if (e.warning.severity === "info") continue;
      const first = e.selection[0];
      const box = first && built.boxes.get(first.id);
      let at: THREE.Vector3 | null = null;
      if (box) {
        const c = box.getCenter(new THREE.Vector3());
        at = new THREE.Vector3(c.x, box.max.y + 0.25, c.z);
      } else if (e.at && e.levelId) {
        const l = plan.levels.find((x) => x.id === e.levelId);
        at = new THREE.Vector3(M(e.at.x), M((l?.elevationMm ?? 0) + 1500), M(e.at.y));
      }
      if (!at) continue;
      const lvlGroup = e.levelId ? built.levels.get(e.levelId) : undefined;
      if (lvlGroup && !lvlGroup.visible) continue;
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(at);
      m.userData.warning = e.selection;
      g.add(m);
    }
    return g;
  }, [entries, built, plan, pal, upTo]);

  // Camera: restore the session camera, else Oblique.
  const goPreset = (preset: Preset, animate: boolean) => {
    const c = controls.current;
    if (!c) return;
    const b = built.bounds;
    const center = b.getCenter(new THREE.Vector3());
    const size = b.getSize(new THREE.Vector3());
    const r = Math.max(size.x, size.z, 6);
    const pos =
      preset === "top"
        ? new THREE.Vector3(center.x, center.y + r * 1.8, center.z + 0.01)
        : preset === "front"
          ? new THREE.Vector3(center.x, center.y + r * 0.25, center.z + r * 1.6)
          : new THREE.Vector3(center.x + r * 0.9, center.y + r * 0.95, center.z + r * 1.15);
    void c.setLookAt(pos.x, pos.y, pos.z, center.x, center.y, center.z, animate && !reduceMotion());
  };
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    if (cameraMemory.json) c.fromJSON(cameraMemory.json, false);
    else goPreset("oblique", false);
    return () => {
      cameraMemory.json = c.toJSON();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (presetRequest) goPreset(presetRequest.preset, true);
  }, [presetRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  const frameSelection = () => {
    const c = controls.current;
    if (!c) return;
    const sel = sessionStore.getState().selection;
    const box = new THREE.Box3();
    for (const i of sel) {
      const b = built.boxes.get(i.id);
      if (b) box.union(b);
    }
    if (box.isEmpty()) box.copy(built.bounds);
    const padded = box.clone().expandByScalar(1.5);
    void c.fitToBox(padded, !reduceMotion(), { paddingTop: 0.2, paddingBottom: 0.2, paddingLeft: 0.2, paddingRight: 0.2 });
  };
  useEffect(() => {
    if (frameRequest > 0) frameSelection();
  }, [frameRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pointer: click selects (smaller kind wins), right-click without moving opens the menu,
  // double-click frames. Shift-drag pans.
  useEffect(() => {
    const el = gl.domElement;
    let down: { x: number; y: number; b: number } | null = null;
    const ndc = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    };
    const markerHit = (e: MouseEvent): SelectionItem[] | null => {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc(e), camera);
      const x = ray.intersectObjects(markers.children, false)[0];
      return x ? (x.object.userData.warning as SelectionItem[]) : null;
    };
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY, b: e.button });
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return (down = null);
      const r = el.getBoundingClientRect();
      const at = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (down.b === 0) {
        const w = markerHit(e);
        if (w) {
          select3d(w);
          down = null;
          return;
        }
      }
      onHits(hitsAt(built, camera, ndc(e)), at, down.b, false);
      down = null;
    };
    const onDbl = (e: MouseEvent) => {
      const hits = hitsAt(built, camera, ndc(e));
      if (hits[0]) {
        select3d([hits[0].pick.item]);
        requestAnimationFrame(frameSelection);
      }
    };
    const onCtx = (e: MouseEvent) => e.preventDefault();
    const onKey = (e: KeyboardEvent) => {
      const c = controls.current;
      if (!c) return;
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.type === "keydown" && (e.key === "f" || e.key === "F") && !e.metaKey && !e.ctrlKey) {
        if (!el.isConnected || el.getBoundingClientRect().width === 0) return;
        e.stopPropagation();
        frameSelection();
      }
      c.mouseButtons.left = e.shiftKey ? 2 /* TRUCK */ : 1; /* ROTATE */
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("dblclick", onDbl);
    el.addEventListener("contextmenu", onCtx);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("dblclick", onDbl);
      el.removeEventListener("contextmenu", onCtx);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
    };
  }, [gl, camera, built, markers, onHits]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <CameraControls
        ref={controls}
        makeDefault
        maxPolarAngle={Math.PI * 0.49}
        minDistance={1.5}
        maxDistance={120}
        smoothTime={0.25}
      />
      <ambientLight intensity={1.6} />
      <directionalLight position={[8, 14, 6]} intensity={1.4} />
      <primitive object={built.root} />
      <primitive object={highlight} />
      <primitive object={markers} />
    </>
  );
}

/** PROTOTYPE (perf ticket): ?rebuild=full|parts and ?gesture=live|throttle pick the strategy. */
const params = new URLSearchParams(location.search);
export const strategy = {
  rebuild: params.get("rebuild") === "parts" ? "parts" : "full",
  gesture: (["throttle", "roof"] as const).find((g) => g === params.get("gesture")) ?? "live",
} as const;
const THROTTLE_MS = 150;
export const perfHook: {
  controls: CameraControls | null;
  calls: number;
  triangles: number;
  geometries: number;
  builds: { total: number; built: number; reused: number; phases: Record<string, number> }[];
} = { controls: null, calls: 0, triangles: 0, geometries: 0, builds: [] };
(window as unknown as { __proto3d: unknown }).__proto3d = { hook: perfHook, strategy, lastBuild, sessionStore, applyEdit };

/** The Plan 3D draws: the Plan on screen, or during a gesture (throttle) at most one new one per THROTTLE_MS. */
function useShownPlan() {
  const plan = useSession((s) => s.plan)!;
  const gestureOpen = useSession((s) => s.history?.gestureBase != null);
  const [shown, setShown] = useState(plan);
  const last = useRef(0);
  useEffect(() => {
    if (strategy.gesture !== "throttle" || !gestureOpen) {
      last.current = performance.now();
      setShown(plan);
      return;
    }
    const wait = THROTTLE_MS - (performance.now() - last.current);
    const t = setTimeout(() => {
      last.current = performance.now();
      setShown(plan);
    }, Math.max(0, wait));
    return () => clearTimeout(t);
  }, [plan, gestureOpen]);
  return strategy.gesture !== "throttle" ? plan : shown;
}

export function Scene3D({ children, compact = false }: { children?: ReactNode; compact?: boolean }) {
  const plan = useShownPlan();
  const pal = useMemo(readPalette, []);
  const cache = useMemo<SceneCache | undefined>(() => (strategy.rebuild === "parts" ? new Map() : undefined), []);
  const prevRoot = useRef<THREE.Group | null>(null);
  // gesture=roof: during a drag everything stays live except the roof, at most one per THROTTLE_MS.
  const gestureOpen = useSession((s) => s.history?.gestureBase != null);
  const lastRoof = useRef(0);
  const [roofTick, setRoofTick] = useState(0);
  useEffect(() => {
    if (strategy.gesture !== "roof" || !gestureOpen) return;
    const t = setInterval(() => setRoofTick((n) => n + 1), THROTTLE_MS);
    return () => clearInterval(t);
  }, [gestureOpen]);
  const built = useMemo(() => {
    const now = performance.now();
    const hold = strategy.gesture === "roof" && gestureOpen && now - lastRoof.current < THROTTLE_MS;
    if (!hold) lastRoof.current = now;
    const b = buildScene(plan, pal, cache, hold);
    // full: the old scene's geometry is dropped (the prototype leaked it before this ticket).
    if (!cache && prevRoot.current) prevRoot.current.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    prevRoot.current = b.root;
    perfHook.builds.push({ total: lastBuild.total, built: lastBuild.built, reused: lastBuild.reused, phases: { ...lastBuild.phases } });
    return b;
  }, [plan, pal, cache, gestureOpen, roofTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [menu, setMenu] = useState<{ x: number; y: number; hits: Hit[] } | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  const onHits = (hits: Hit[], at: { x: number; y: number }, button: number) => {
    if (button === 2) {
      setMenu(hits.length ? { ...at, hits } : null);
      return;
    }
    setMenu(null);
    select3d(hits[0] ? [hits[0].pick.item] : []);
  };

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), setMenu(null), setHover(null));
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [menu]);

  return (
    <div className={styles.wrap} data-compact={compact || undefined}>
      <Canvas
        className={styles.canvas}
        camera={{ fov: 38, near: 0.1, far: 400 }}
        dpr={[1, 2]}
        scene={{ background: pal.paper }}
        aria-label="3D view of the plan"
        onPointerDown={() => menu && (setMenu(null), setHover(null))}
      >
        <Contents built={built} onHits={onHits} hover={hover} />
      </Canvas>
      {children}
      {menu && (
        <div className={styles.menu} style={{ left: menu.x, top: menu.y }} role="menu">
          {menu.hits.map((h) => (
            <button
              key={keyOf(h.pick.item)}
              type="button"
              role="menuitem"
              onMouseEnter={() => setHover(keyOf(h.pick.item))}
              onMouseLeave={() => setHover(null)}
              onClick={() => {
                select3d([h.pick.item]);
                setMenu(null);
                setHover(null);
              }}
            >
              {h.pick.label}
            </button>
          ))}
        </div>
      )}
      <span className={styles.perf}>
        {strategy.rebuild}/{strategy.gesture} · rebuild {lastBuild.total.toFixed(1)} ms ({lastBuild.built} built,{" "}
        {lastBuild.reused} reused) ·{" "}
        {Object.entries(lastBuild.phases)
          .filter(([, v]) => v >= 0.5)
          .map(([k, v]) => `${k} ${v.toFixed(1)}`)
          .join(" · ")}
      </span>
    </div>
  );
}
