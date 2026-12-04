// PROTOTYPE (throwaway, #162): the fake routes in the 3D scene. Mounted inside the Canvas by
// Scene3D on the 3D tab. Clicks on a cable are caught before the scene's own picking.
import { Html } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { cn } from "@/lib/utils";
import { useSession } from "../session/store.ts";
import { circuitColour, type P3, type RouteResult, type Stretch } from "./routes.ts";
import { litCables, routesStore, useRoutes, useRoutesUi } from "./routesStore.ts";
import { useTopology, useWiring } from "./wiringStore.ts";
import { Pins3D } from "./Pins3D.tsx";
import { usePins } from "./pins.ts";

const UP = new THREE.Vector3(0, 1, 0);
const CLICK_SLOP = 5;

function rod(a: THREE.Vector3, b: THREE.Vector3, r: number): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len + r * 1.6, 8, 1, false);
  const dir = b.clone().sub(a).normalize();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir));
  const mid = a.clone().add(b).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

export function Routes3D() {
  const tab = useWiring((s) => s.tab);
  const r = useRoutes();
  if (tab !== "plan" || r === null) return null;
  // Kept mounted while Routes is off (hidden instead): unmounting drei <Html> labels mid-render throws.
  return (
    <>
      <RoutesScene r={r} />
      <Boxes3D r={r} />
      <Pins3D r={r} />
    </>
  );
}

/** Room junction boxes in 3D: always shown (like 2D), highlighted when picked or on a lit cable. */
function Boxes3D({ r }: { r: RouteResult }) {
  const plan = useSession((s) => s.plan)!;
  const levelId = useSession((s) => s.activeLevelId)!;
  const elev = plan.levels.find((l) => l.id === levelId)?.elevationMm ?? 0;
  const picked = useRoutesUi((s) => s.picked);
  const cable = useRoutesUi((s) => s.cable);
  const hoverCircuit = useRoutesUi((s) => s.hoverCircuit);
  useRoutesUi((s) => s.pathIds);
  const lit = litCables(r, picked, cable, hoverCircuit);
  return (
    <group>
      {r.boxes.map((b) => {
        const on = picked === b.id || (lit !== null && r.cables.some((c) => lit.has(c.id) && (c.from === b.id || c.to === b.id)));
        const faint = lit !== null && !on;
        return (
          <group key={b.id} position={[b.at.x / 1000, (b.at.z + elev) / 1000, b.at.y / 1000]}>
            <mesh renderOrder={4}>
              <boxGeometry args={[0.2, 0.2, 0.2]} />
              <meshBasicMaterial color={on ? "#facc15" : "#e8a33a"} transparent opacity={faint ? 0.25 : 1} />
            </mesh>
            <lineSegments renderOrder={5}>
              <edgesGeometry args={[new THREE.BoxGeometry(0.2, 0.2, 0.2)]} />
              <lineBasicMaterial color={b.user ? "#0f172a" : "#7c4a03"} transparent opacity={faint ? 0.25 : 1} />
            </lineSegments>
          </group>
        );
      })}
    </group>
  );
}

function RoutesScene({ r }: { r: RouteResult }) {
  const t = useTopology()!;
  const plan = useSession((s) => s.plan)!;
  const levelId = useSession((s) => s.activeLevelId)!;
  const elev = plan.levels.find((l) => l.id === levelId)?.elevationMm ?? 0;
  const ui0 = useRoutesUi((s) => s);
  const ui = { ...ui0, variant: "C" as "A" | "B" | "C" };
  const { camera, gl, invalidate } = useThree();
  const pickGroup = useRef<THREE.Group>(null);
  const routing = usePins((s) => s.routing);

  const V = (p: P3, dx = 0, dz = 0) => new THREE.Vector3((p.x + dx) / 1000, (p.z + elev) / 1000, (p.y + dz) / 1000);
  const cableById = useMemo(() => new Map(r.cables.map((c) => [c.id, c])), [r]);
  const shown = (cableId: string) => !ui.hidden.includes(cableById.get(cableId)?.circuitId ?? "");
  const lit = litCables(r, ui.picked, ui.cable, ui.hoverCircuit);
  const hover = ui.hoverCable;

  // One drawn rod per cable per stretch (A, C) or one per stretch (B).
  const rods = useMemo(() => {
    const out: { key: string; geo: THREE.BufferGeometry; colour: string; cableId: string | null; st: Stretch }[] = [];
    for (const st of r.stretches) {
      const ids = st.cableIds.filter(shown);
      if (ids.length === 0) continue;
      const horizontalX = st.a.y === st.b.y && st.a.x !== st.b.x;
      const vertical = st.a.z !== st.b.z;
      if (ui.variant === "B") {
        const rad = (10 + 9 * Math.sqrt(ids.length)) / 1000;
        out.push({ key: st.key, geo: rod(V(st.a), V(st.b), rad), colour: "#7c8594", cableId: null, st });
        continue;
      }
      const sorted = [...ids].sort();
      sorted.forEach((id, i) => {
        const off = (i - (sorted.length - 1) / 2) * 42;
        const [dx, dz] = vertical ? [off, 0] : horizontalX ? [0, off] : [off, 0];
        const c = cableById.get(id)!;
        out.push({ key: `${st.key}#${id}`, geo: rod(V(st.a, dx, dz), V(st.b, dx, dz), 0.016), colour: circuitColour(t, c.circuitId), cableId: id, st });
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, ui.variant, ui.hidden.join(","), elev, t]);
  useEffect(() => () => rods.forEach((x) => x.geo.dispose()), [rods]);

  // B: the hovered or lit cables drawn in their Circuit colour on top of the grey bundles.
  const overlay = useMemo(() => {
    if (ui.variant !== "B") return [];
    const ids = new Set<string>([...(lit ?? []), ...(hover !== null ? [hover] : [])]);
    return [...ids].filter(shown).flatMap((id) => {
      const c = cableById.get(id)!;
      return c.path.slice(1).map((p, i) => ({ key: `${id}-${i}`, geo: rod(V(c.path[i]!), V(p), 0.016), colour: circuitColour(t, c.circuitId) }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.variant, lit === null ? "" : [...lit].join(","), hover, r, ui.hidden.join(","), elev]);
  useEffect(() => () => overlay.forEach((x) => x.geo.dispose()), [overlay]);

  // Fat invisible pick rods, one per stretch.
  const picks = useMemo(
    () =>
      r.stretches
        .filter((st) => st.cableIds.some(shown))
        .map((st) => ({ st, geo: rod(V(st.a), V(st.b), 0.09) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [r, ui.hidden.join(","), elev],
  );
  useEffect(() => () => picks.forEach((x) => x.geo.dispose()), [picks]);

  useEffect(() => invalidate());

  // Click a stretch → pick it; hover → the cable under the pointer (nearest of its cables to the ray).
  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const hit = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      ray.setFromCamera(
        new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1),
        camera,
      );
      const g = pickGroup.current;
      if (g === null || !routesStore.getState().routesOn) return null;
      const h = ray.intersectObjects(g.children, false)[0];
      return h === undefined ? null : (h.object.userData as { id: string; cableIds: string[] });
    };
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (e.button !== 0 || down === null || Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_SLOP) return;
      const h = hit(e);
      const s = routesStore.getState();
      if (h === null) {
        if (s.picked !== null) s.set({ picked: null, cable: null, popover: null });
        return;
      }
      e.stopImmediatePropagation();
      const rect = el.parentElement!.getBoundingClientRect();
      s.set({ picked: h.id, cable: null, popover: { x: e.clientX - rect.left, y: e.clientY - rect.top } });
    };
    let last = 0;
    const onMove = (e: PointerEvent) => {
      if (e.buttons !== 0 || performance.now() - last < 40) return;
      last = performance.now();
      const h = hit(e);
      const id = h === null ? null : h.cableIds.filter(shown)[0] ?? null;
      if (routesStore.getState().hoverCable !== id) routesStore.getState().set({ hoverCable: id });
      el.style.cursor = h === null ? "" : "pointer";
    };
    el.addEventListener("pointerdown", onDown, true);
    el.addEventListener("pointerup", onUp, true);
    el.addEventListener("pointermove", onMove);
    return () => {
      el.removeEventListener("pointerdown", onDown, true);
      el.removeEventListener("pointerup", onUp, true);
      el.removeEventListener("pointermove", onMove);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, gl, ui.hidden.join(",")]);

  const dim = (cableId: string | null, st: Stretch) => {
    if (lit === null) return hover !== null && ui.variant !== "B" ? cableId !== hover : false;
    return cableId === null ? !st.cableIds.some((id) => lit.has(id)) : !lit.has(cableId);
  };

  return (
    <group visible={ui.routesOn}>
      {rods.map((x) => {
        const faint = dim(x.cableId, x.st);
        return (
          <mesh key={x.key} geometry={x.geo} renderOrder={2}>
            <meshBasicMaterial color={x.colour} transparent opacity={(faint ? 0.14 : 1) * (routing ? 0.4 : 1)} depthWrite={!faint} />
          </mesh>
        );
      })}
      {overlay.map((x) => (
        <mesh key={x.key} geometry={x.geo} renderOrder={3}>
          <meshBasicMaterial color={x.colour} />
        </mesh>
      ))}
      <group ref={pickGroup} visible={true}>
        {picks.map(({ st, geo }) => (
          <mesh key={st.key} geometry={geo} userData={{ id: st.key, cableIds: st.cableIds }}>
            <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
          </mesh>
        ))}
        {r.boxes.map((b) => (
          <mesh
            key={b.id}
            position={V(b.at)}
            userData={{ id: b.id, cableIds: r.cables.filter((c) => c.from === b.id || c.to === b.id).map((c) => c.id) }}
          >
            <boxGeometry args={[0.32, 0.32, 0.32]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
          </mesh>
        ))}
      </group>
      {ui.picked !== null &&
        (() => {
          const st = r.stretches.find((s) => s.key === ui.picked);
          if (st === undefined) return null;
          const g = rod(V(st.a), V(st.b), 0.05);
          return (
            <mesh geometry={g} renderOrder={1}>
              <meshBasicMaterial color="#facc15" transparent opacity={0.45} depthWrite={false} />
            </mesh>
          );
        })()}
      {ui.showAreas &&
        r.areas.map((a) => {
          const s = new THREE.Shape(a.ring.map((p) => new THREE.Vector2(p.x / 1000, -p.y / 1000)));
          const colour = a.kind === "trunk" ? "#30a46c" : a.kind === "avoid" ? "#f5a524" : "#e5484d";
          const xs = a.ring.map((p) => p.x),
            ys = a.ring.map((p) => p.y);
          return (
            <group key={a.id}>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, (r.planeMm + elev - 20) / 1000, 0]}>
                <shapeGeometry args={[s]} />
                <meshBasicMaterial color={colour} transparent opacity={a.kind === "keep-out" ? 0.45 : 0.22} depthWrite={false} side={THREE.DoubleSide} />
              </mesh>
              <Html
                position={[(Math.min(...xs) + 150) / 1000, (r.planeMm + elev) / 1000, (Math.min(...ys) + 150) / 1000]}
                className={cn("pointer-events-none select-none", !ui.routesOn && "hidden")}
                zIndexRange={[5, 0]}
              >
                <span className="rounded bg-background/80 px-1 text-[10px] whitespace-nowrap text-muted-foreground">{a.name}</span>
              </Html>
            </group>
          );
        })}
      {ui.showDrills &&
        r.drills.map((d, i) => {
          const on = ui.picked === d.id || (lit !== null && d.cableIds.some((id) => lit.has(id)));
          return (
            <group key={d.id} position={V(d.at)}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.06, 0.012, 6, 20]} />
                <meshBasicMaterial color={on ? "#facc15" : "#334155"} />
              </mesh>
              
            </group>
          );
        })}
      {r.crossings.map((c) => (
        <group key={c.id} position={V(c.at)}>
          <mesh>
            <boxGeometry args={[c.lengthMm / 1000, 0.02, 0.24]} />
            <meshBasicMaterial color="#f5a524" transparent opacity={ui.picked === c.id ? 0.9 : 0.55} depthWrite={false} />
          </mesh>
          <Html center className={cn("pointer-events-auto select-none", !ui.routesOn && "hidden")} zIndexRange={[6, 0]}>
            <button
              className="rounded border border-amber-500/60 bg-amber-50 px-1 text-[10px] whitespace-nowrap text-amber-900 shadow-sm dark:bg-amber-950 dark:text-amber-200"
              onClick={(e) => {
                const rect = gl.domElement.parentElement!.getBoundingClientRect();
                routesStore.getState().set({ picked: c.id, cable: null, popover: { x: e.clientX - rect.left, y: e.clientY - rect.top } });
              }}
            >
              Crossing · {c.cableIds.length}
            </button>
          </Html>
        </group>
      ))}
    </group>
  );
}

/* ---------- round 8: Isolate in 3D ---------- */

const ghostOf = new WeakMap<THREE.Material, THREE.Material>();
const originals = new Map<THREE.Mesh | THREE.Line, THREE.Material | THREE.Material[]>();
function ghost(m: THREE.Material): THREE.Material {
  let g = ghostOf.get(m);
  if (g === undefined) {
    g = m.clone();
    g.transparent = true;
    g.opacity = Math.min(m.opacity, 0.07);
    g.depthWrite = false;
    ghostOf.set(m, g);
  }
  return g;
}

/** Fades every object whose middle lies outside the isolated room (walls on its edge stay). */
export function Isolate3D({ build }: { build: unknown }) {
  const { scene, invalidate } = useThree();
  const plan = useSession((s) => s.plan);
  const isolate = useRoutesUi((s) => s.isolate);
  const routesKey = useRoutesUi((s) => [s.hidden.join(","), s.picked, s.cable, s.hoverCable, s.hoverCircuit, s.routesOn, (s.pathIds ?? []).join(",")].join("|"));
  useEffect(() => {
    const restore = () => {
      for (const [o, m] of originals) o.material = m;
      originals.clear();
    };
    restore();
    const sp = plan?.spaces.find((x) => x.id === isolate);
    if (sp === undefined || sp.kind === "outdoor") {
      invalidate();
      return;
    }
    const ring = sp.polygon.outline;
    const xs = ring.map((p) => p.x), ys = ring.map((p) => p.y);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 1000;
    const near = (x: number, y: number) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]!, b = ring[j]!;
        if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
      }
      if (inside) return true;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
        const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l));
        if (Math.hypot(x - a.x - t * dx, y - a.y - t * dy) < 250) return true;
      }
      return false;
    };
    const box = new THREE.Box3(), c = new THREE.Vector3(), size = new THREE.Vector3();
    // After React has applied the routes' own materials.
    const id = requestAnimationFrame(() => {
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh || o instanceof THREE.Line) || !o.visible) return;
        const mat = o.material as THREE.Material | THREE.Material[];
        if (!Array.isArray(mat) && (mat.colorWrite === false || mat.opacity === 0)) return; // pick rods
        box.setFromObject(o).getCenter(c);
        box.getSize(size);
        if (Math.max(size.x, size.z) > span * 1.6) return; // slabs and ground: keep
        if (near(c.x * 1000, c.z * 1000)) return;
        originals.set(o, mat);
        o.material = Array.isArray(mat) ? mat.map(ghost) : ghost(mat);
      });
      invalidate();
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, plan, isolate, build, routesKey]);
  return null;
}
