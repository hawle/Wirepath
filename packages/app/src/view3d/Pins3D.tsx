import { Html, Line } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { levelsByElevation, type Plan } from "@wirepath/engine";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { cn } from "@/lib/utils";
import { matchBinding } from "../keymap/registry.ts";
import { routesPickable } from "../routing/pickRoute.ts";
import {
  cancelDrag,
  dragLabel,
  endDrag,
  moveDrag,
  pinDragStore,
  startRunDrag,
  startWaypointDrag,
  usePinDrag,
  type PinDrag,
} from "../routing/pinDrag.ts";
import { KEEP_OUT_RED, runHandles, waypointSpots, type P3 } from "../routing/pins.ts";
import { routingStore, useRouting } from "../routing/routingStore.ts";
import { sessionStore, useSession } from "../session/store.ts";
import type { SceneBuild } from "./scene/buildScene.ts";
import { V } from "./scene/geometry.ts";
import { rayAt } from "./scene/picking.ts";
import { cableRunAt3d, pinHitAt3d, pointOnPlane } from "./scene/pinPicking.ts";
import { useView3d } from "./view3dStore.ts";

const at3 = (p: P3) => V(p.x, p.y, p.z);
const DRAGGING_COLOR = "#facc15";

/** The highest height (mm) shown under Show Levels up to …: the next Level's floor. */
function shownBelow(plan: Plan, upTo: string | null): number {
  if (upTo === null) return Infinity;
  const levels = levelsByElevation(plan);
  const i = levels.findIndex((l) => l.id === upTo);
  return i < 0 ? Infinity : (levels[i + 1]?.elevationMm ?? Infinity);
}

/**
 * Drag and pin in 3D (#190), as on the plan: ◆ Waypoints, the picked run's ⊕ handle, and Alt+drag
 * on any run. The pointer moves on the drag's plane (the height it started at), the camera is
 * paused while dragging, and a dashed line drops to the floor so the point reads. A press on a
 * handle or ◆ (or Alt on a run) is taken before the camera and the click picking see it.
 */
export function Pins3D({ build }: { build: SceneBuild }) {
  const plan = useSession((s) => s.plan);
  const { camera, gl, controls, invalidate } = useThree();
  const on = useRouting((s) => s.routesOn);
  const hidden = useRouting((s) => s.hiddenCircuits);
  const picked = useRouting((s) => s.picked);
  const isolatedCable = useRouting((s) => s.isolatedCable);
  const upTo = useView3d((s) => s.upTo);
  const drag = usePinDrag((s) => s.drag);
  const current = useRef({ build, upTo });
  current.current = { build, upTo };

  useEffect(() => invalidate());

  useEffect(() => {
    const el = gl.domElement;
    const paused = (yes: boolean) => {
      const c = controls as unknown as { enabled: boolean } | null;
      if (c !== null) c.enabled = !yes;
    };
    const onDown = (e: PointerEvent) => {
      const p = sessionStore.getState().plan;
      if (e.button !== 0 || p === null || !routesPickable()) return;
      const { picked, isolatedCable, hiddenCircuits } = routingStore.getState();
      const below = shownBelow(p, current.current.upTo);
      const ray = rayAt(camera, el.getBoundingClientRect(), e.clientX, e.clientY);
      const handles = runHandles(p, picked, isolatedCable, hiddenCircuits).filter((h) => h.at.z < below);
      const spots = waypointSpots(p, hiddenCircuits).filter((s) => s.at.z < below);
      const hit = pinHitAt3d(handles, spots, ray);
      let started = false;
      if (hit !== null && "handle" in hit) started = startRunDrag(hit.handle.cableIds, hit.handle.at);
      else if (hit !== null) started = startWaypointDrag(hit.spot);
      else if (e.altKey) {
        const run = cableRunAt3d(current.current.build, p, ray);
        if (run !== null) started = startRunDrag([run.cableId], run.grabbed);
      }
      if (!started) return;
      // Ours: the camera and the click picking never see this press.
      e.stopImmediatePropagation();
      e.preventDefault();
      paused(true);
      const z = pinDragStore.getState().drag!.z;
      const move = (m: PointerEvent) => {
        const point = pointOnPlane(rayAt(camera, el.getBoundingClientRect(), m.clientX, m.clientY), z);
        if (point !== null) moveDrag(point);
      };
      const finish = (commit: boolean) => {
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", up, true);
        window.removeEventListener("keydown", key, true);
        if (commit) endDrag();
        else cancelDrag();
        paused(false);
        invalidate();
      };
      const up = () => finish(true);
      const key = (k: KeyboardEvent) => {
        if (matchBinding(k, sessionStore.getState().mode)?.id !== "drawing.cancel") return;
        k.stopPropagation();
        finish(false);
      };
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", up, true);
      window.addEventListener("keydown", key, true);
    };
    el.addEventListener("pointerdown", onDown, true);
    return () => el.removeEventListener("pointerdown", onDown, true);
  }, [camera, gl, controls, invalidate]);

  if (plan === null || !on) return null;
  const below = shownBelow(plan, upTo);
  const spots = waypointSpots(plan, hidden).filter((s) => s.at.z < below);
  const handles =
    drag === null ? runHandles(plan, picked, isolatedCable, hidden).filter((h) => h.at.z < below) : [];
  const pickedIds = picked?.kind === "waypoint" ? picked.ids : [];
  return (
    <group name="pins">
      {spots.map((s) => {
        const isPicked = s.waypointIds.some((id) => pickedIds.includes(id));
        const moving = drag?.kind === "waypoint" && s.waypointIds.some((id) => drag.waypointIds.includes(id));
        return (
          <group key={s.key} name={`waypoint:${s.waypointIds.join(",")}`} position={at3(s.at)}>
            <mesh renderOrder={6}>
              <octahedronGeometry args={[isPicked ? 0.15 : 0.12]} />
              <meshBasicMaterial color={s.color} depthTest={false} transparent opacity={moving ? 0.35 : 1} />
            </mesh>
            {s.cableIds.length > 1 && (
              <mesh renderOrder={7}>
                <sphereGeometry args={[0.04, 10, 8]} />
                <meshBasicMaterial color="#ffffff" depthTest={false} transparent />
              </mesh>
            )}
          </group>
        );
      })}
      {handles.map((h) => (
        <group key={h.key} name={`run-handle:${h.cableIds.join(",")}`} position={at3(h.at)}>
          <mesh renderOrder={7}>
            <sphereGeometry args={[0.11, 16, 12]} />
            <meshBasicMaterial color="#ffffff" depthTest={false} transparent />
          </mesh>
          <mesh renderOrder={6}>
            <sphereGeometry args={[0.14, 16, 12]} />
            <meshBasicMaterial color="#0f172a" depthTest={false} transparent />
          </mesh>
        </group>
      ))}
      {drag !== null && <DragBand3D plan={plan} drag={drag} />}
    </group>
  );
}

/** The floor (absolute mm) under a height: the highest Level floor at or below it. */
function floorUnder(plan: Plan, z: number): number {
  const floors = plan.levels.map((l) => l.elevationMm).filter((f) => f <= z);
  return floors.length === 0 ? 0 : Math.max(...floors);
}

function DragBand3D({ plan, drag }: { plan: Plan; drag: PinDrag }) {
  const at = { ...drag.at, z: drag.z };
  const label = dragLabel(drag);
  return (
    <group name="pin-band">
      {drag.bands.map((b, i) => (
        <Line
          key={i}
          points={[
            at3(b.from),
            at3({ x: at.x, y: b.from.y, z: b.from.z }),
            at3({ ...at, z: b.from.z }),
            at3({ ...at, z: b.to.z }),
            at3({ x: b.to.x, y: at.y, z: b.to.z }),
            at3(b.to),
          ]}
          color={b.color}
          lineWidth={2.5}
          dashed
          dashSize={0.12}
          gapSize={0.08}
          transparent
          opacity={drag.willRemove ? 0.35 : 0.95}
          depthTest={false}
        />
      ))}
      <mesh position={at3(at)} renderOrder={8}>
        <octahedronGeometry args={[0.1]} />
        <meshBasicMaterial
          color={drag.keepOut !== null ? KEEP_OUT_RED : DRAGGING_COLOR}
          depthTest={false}
          transparent
          opacity={drag.willRemove ? 0.4 : 1}
        />
      </mesh>
      {/* A dashed line down to the floor, so the point reads. */}
      <Line
        points={[at3(at), at3({ ...at, z: floorUnder(plan, at.z) })]}
        color="#94a3b8"
        lineWidth={1}
        dashed
        dashSize={0.06}
        gapSize={0.06}
        transparent
        opacity={0.6}
      />
      <Html position={at3(at)} className="pointer-events-none select-none" zIndexRange={[20, 0]}>
        <span
          data-pin-label=""
          className={cn(
            "ml-3 inline-block translate-y-2 rounded-md border px-1.5 py-0.5 text-xs whitespace-nowrap shadow-sm",
            label.warn
              ? "border-red-500/60 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-200"
              : "bg-popover text-popover-foreground",
          )}
        >
          {label.text}
        </span>
      </Html>
    </group>
  );
}
