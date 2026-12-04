// PROTOTYPE (throwaway, #163): drag and pin in 3D. Same rules as the plan (drag.ts): the pointer
// is projected onto the horizontal plane at the drag's height (attic plane or wall zone).
import { Html, Line } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { cn } from "@/lib/utils";
import { useSession } from "../session/store.ts";
import { draggableRun, endDrag, midOf, moveDrag, startBoxDrag, startDropDrag, startRunDrag, startWaypointDrag, waypointSpots } from "./drag.ts";
import { pinsStore, usePins } from "./pins.ts";
import { circuitColour, type P3, type RouteResult } from "./routes.ts";
import { routesStore, useRoutesUi } from "./routesStore.ts";
import { useHandles } from "./Pins2D.tsx";
import { useTopology } from "./wiringStore.ts";

type Grab =
  | { kind: "run"; ids: string[]; at: P3 }
  | { kind: "pin"; at: P3 }
  | { kind: "box"; id: string }
  | { kind: "drill"; ids: string[]; at: P3 };

export function Pins3D({ r }: { r: RouteResult }) {
  const t = useTopology()!;
  const plan = useSession((s) => s.plan)!;
  const levelId = useSession((s) => s.activeLevelId)!;
  const elev = plan.levels.find((l) => l.id === levelId)?.elevationMm ?? 0;
  const { camera, gl, controls, invalidate, scene } = useThree();
  const on = useRoutesUi((s) => s.routesOn);
  const hidden = useRoutesUi((s) => s.hidden);
  const drag = usePins((s) => s.drag);
  const selectedPin = usePins((s) => s.selectedPin);
  const { runs, drills, pinsLive, boxesLive } = useHandles(r);
  const grabGroup = useRef<THREE.Group>(null);
  const V = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x / 1000, (p.z + elev) / 1000, p.y / 1000);
  const spots = waypointSpots(r, (c) => !hidden.includes(c.circuitId));

  useEffect(() => invalidate());

  // Press on a handle, Waypoint or live box (or, in B, any horizontal run) → drag on its plane.
  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    };
    const cc = () => controls as unknown as { enabled: boolean } | null;
    const onPlane = (e: PointerEvent, z: number) => {
      ray.setFromCamera(ndc(e), camera);
      const hit = new THREE.Vector3();
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(z + elev) / 1000);
      return ray.ray.intersectPlane(plane, hit) === null ? null : { x: hit.x * 1000, y: hit.z * 1000 };
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || !routesStore.getState().routesOn || grabGroup.current === null) return;
      ray.setFromCamera(ndc(e), camera);
      const h = ray.intersectObjects(grabGroup.current.children, true).find((x) => x.object.userData.grab !== undefined);
      let grab = h?.object.userData.grab as Grab | undefined;
      const rr = (window as unknown as { __routes: RouteResult }).__routes;
      if (grab === undefined && (pinsStore.getState().variant === "B" || (pinsStore.getState().variant === "A" && e.altKey))) {
        // B: grab a run directly. The routes' own pick rods carry the stretch.
        const hits = ray.intersectObjects(scene.children, true).filter((x) => (x.object.userData as { id?: string }).id !== undefined);
        const st = rr.stretches.find((s) => s.key === (hits[0]?.object.userData as { id?: string } | undefined)?.id);
        const dropAt = st !== undefined && st.kind === "drop" ? rr.drills.find((d) => d.at.x === st.a.x && d.at.y === st.a.y) : undefined;
        if (dropAt !== undefined) grab = { kind: "drill", ids: dropAt.cableIds, at: dropAt.at };
        else if (st !== undefined && draggableRun(st)) {
          const p = onPlane(e, st.a.z);
          const only = e.altKey ? routesStore.getState().hoverCable : null;
          if (p !== null) grab = { kind: "run", ids: only !== null ? [only] : st.cableIds.filter((id) => !routesStore.getState().hidden.includes(rr.cables.find((c) => c.id === id)!.circuitId)), at: { ...p, z: st.a.z } };
          if (only !== null) routesStore.getState().set({ cable: only });
        }
      }
      if (grab === undefined) return;
      const c = cc();
      if (c !== null) c.enabled = false;
      const tt = (window as unknown as { __topo: typeof t }).__topo;
      if (grab.kind === "run") startRunDrag(rr, tt, grab.ids, grab.at, grab.at.z);
      else if (grab.kind === "drill") startDropDrag(rr, tt, grab.ids, grab.at);
      else if (grab.kind === "pin") {
        startWaypointDrag(rr, tt, grab.at, null);
        routesStore.getState().set({ picked: null });
      } else {
        routesStore.getState().set({ picked: grab.id, cable: null });
        startBoxDrag(rr, grab.id);
      }
      const z = pinsStore.getState().drag?.z ?? 0;
      const move = (m: PointerEvent) => {
        const p = onPlane(m, z);
        if (p !== null) moveDrag(p);
      };
      const up = () => {
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", up, true);
        endDrag();
        const c2 = cc();
        if (c2 !== null) c2.enabled = true;
      };
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", up, true);
    };
    el.addEventListener("pointerdown", onDown, true);
    return () => el.removeEventListener("pointerdown", onDown, true);
  }, [camera, gl, controls, elev, t, scene]);

  if (!on) return null;
  return (
    <group>
      <group ref={grabGroup}>
        {spots.map((s) => {
          const isSel = selectedPin !== null && selectedPin.x === s.at.x && selectedPin.y === s.at.y && selectedPin.z === s.at.z;
          const hit = r.keepOutHits.some((h) => s.cables.some((c, i) => c.key === h.key && s.indices[i] === h.index));
          return (
            <group key={`${s.at.x},${s.at.y},${s.at.z}`} position={V(s.at)}>
              <mesh renderOrder={6}>
                <octahedronGeometry args={[isSel ? 0.15 : 0.12]} />
                <meshBasicMaterial color={hit ? "#e5484d" : circuitColour(t, s.cables[0]!.circuitId)} depthTest={false} transparent />
              </mesh>
              <mesh userData={pinsLive ? { grab: { kind: "pin", at: s.at } satisfies Grab } : {}}>
                <sphereGeometry args={[0.16, 8, 8]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
              </mesh>
            </group>
          );
        })}
        {drag === null &&
          runs.map(({ st, at, ids }) => (
            <group key={`h-${st.key}`} position={V(at)}>
              <mesh renderOrder={7}>
                <sphereGeometry args={[0.11, 16, 12]} />
                <meshBasicMaterial color="#ffffff" depthTest={false} transparent />
              </mesh>
              <mesh renderOrder={6}>
                <sphereGeometry args={[0.14, 16, 12]} />
                <meshBasicMaterial color="#0f172a" depthTest={false} transparent />
              </mesh>
              <mesh userData={{ grab: { kind: "run", ids, at } satisfies Grab }}>
                <sphereGeometry args={[0.2, 8, 8]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
              </mesh>
            </group>
          ))}
        {drag === null &&
          drills.map((d) => (
            <group key={`d-${d.at.x},${d.at.y}`} position={V(d.at)}>
              <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={7}>
                <torusGeometry args={[0.12, 0.025, 8, 24]} />
                <meshBasicMaterial color="#0f172a" depthTest={false} transparent />
              </mesh>
              <mesh userData={{ grab: { kind: "drill", ids: d.ids, at: d.at } satisfies Grab }}>
                <sphereGeometry args={[0.2, 8, 8]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
              </mesh>
            </group>
          ))}
        {r.boxes.map((b) => (
          <group key={b.id} position={V(b.at)}>
            {b.pinned && (
              <mesh position={[0.13, 0.13, 0]} renderOrder={6}>
                <sphereGeometry args={[0.035, 10, 8]} />
                <meshBasicMaterial color="#0f172a" />
              </mesh>
            )}
            {boxesLive(b.id) && (
              <mesh userData={{ grab: { kind: "box", id: b.id } satisfies Grab }}>
                <boxGeometry args={[0.36, 0.36, 0.36]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
              </mesh>
            )}
          </group>
        ))}
      </group>
      {drag !== null && <DragBand3D r={r} V={V} />}
    </group>
  );
}

function DragBand3D({ r, V }: { r: RouteResult; V: (p: P3) => THREE.Vector3 }) {
  const drag = usePins((s) => s.drag)!;
  const at = { ...drag.at, z: drag.z };
  const inKeepOut = r.areas.some((a) => a.kind === "keep-out" && at.x >= a.ring[0]!.x && at.x <= a.ring[2]!.x && at.y >= a.ring[0]!.y && at.y <= a.ring[2]!.y);
  const text =
    drag.kind === "box"
      ? "Release to pin the box here"
      : drag.willRemove
        ? "Release to remove the Waypoint"
        : inKeepOut
          ? "In a Keep-out area: Route through keep-out"
          : `${drag.keys.length} ${drag.keys.length === 1 ? "cable" : "cables"} · release to pin`;
  return (
    <group>
      {drag.bands.map((b, i) => (
        <Line
          key={i}
          points={[V(b.from), V({ x: at.x, y: b.from.y, z: b.from.z }), V({ ...at, z: b.from.z }), V({ ...at, z: b.to.z }), V({ x: b.to.x, y: at.y, z: b.to.z }), V(b.to)]}
          color={b.colour}
          lineWidth={2.5}
          dashed
          dashSize={0.12}
          gapSize={0.08}
          transparent
          opacity={drag.willRemove ? 0.35 : 0.95}
          depthTest={false}
        />
      ))}
      <mesh position={V(at)} renderOrder={8}>
        {drag.kind === "box" ? <boxGeometry args={[0.22, 0.22, 0.22]} /> : <octahedronGeometry args={[0.1]} />}
        <meshBasicMaterial color={inKeepOut && drag.kind !== "box" ? "#e5484d" : "#facc15"} depthTest={false} transparent opacity={drag.willRemove ? 0.4 : 1} />
      </mesh>
      {/* A drop line to the floor below so the height reads. */}
      <Line points={[V(at), V({ ...at, z: 0 })]} color="#94a3b8" lineWidth={1} dashed dashSize={0.06} gapSize={0.06} transparent opacity={0.6} />
      <Html position={V(at)} className="pointer-events-none select-none" zIndexRange={[20, 0]}>
        <span
          className={cn(
            "ml-3 inline-block translate-y-2 rounded-md border px-1.5 py-0.5 text-xs whitespace-nowrap shadow-sm",
            inKeepOut && drag.kind !== "box" && !drag.willRemove ? "border-red-500/60 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-200" : "bg-popover text-popover-foreground",
          )}
        >
          {text}
        </span>
      </Html>
    </group>
  );
}
