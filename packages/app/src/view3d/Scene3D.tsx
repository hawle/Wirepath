import type { Plan } from "@wirepath/engine";
import { CameraControls, CameraControlsImpl } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { cameraMemory, MAX_POLAR_ANGLE, prefersReducedMotion, presetPose } from "./camera.ts";
import { ProposalRoutes } from "./ProposalRoutes.tsx";
import { PickMenu } from "./PickMenu.tsx";
import { Picking } from "./Picking.tsx";
import { WarningMarkers3D } from "./WarningMarkers3D.tsx";
import type { SceneBuild } from "./scene/buildScene.ts";
import { materialsFor, type Materials } from "./scene/materials.ts";
import { createSceneUpdater } from "./scene/sceneUpdater.ts";
import { readPalette } from "./scene/palette.ts";
import { tagOf } from "./scene/tags.ts";
import { boxOfObject, roofBox } from "./scene/warningMarkers.ts";
import { applyVisibility } from "./scene/visibility.ts";
import { createIsolateFade } from "./scene/isolate.ts";
import { createRouteLegendView } from "./scene/routeLegend.ts";
import { createRoutePickView } from "./scene/routePickView.ts";
import { cablesAtBox, cablesOfDevices, fadeOf, litCables } from "../routing/routePick.ts";
import { CrossingLabels3D } from "./CrossingLabels3D.tsx";
import { useSupplyPath } from "../routing/useSupplyPath.ts";
import { onlyRoutesChanged } from "../routing/sameUnlessRoutes.ts";
import { Pins3D } from "./Pins3D.tsx";
import { SegmentMark3D } from "./SegmentMark3D.tsx";
import { useLayout, type IsolateTarget } from "../workbench/layoutStore.ts";
import { routingStore, useRouting } from "../routing/routingStore.ts";
import { recordSceneBuild, sceneBuilds, setView3dTestApi, type View3dObject } from "./testHandle.ts";
import { useView3d, view3dStore, type Preset } from "./view3dStore.ts";
import styles from "./view3d.module.css";

const { ACTION } = CameraControlsImpl;

/** Framing leaves this much room (metres) around what it frames. */
const FRAME_MARGIN = 1.5;

/** The 3D view of the Plan on screen. View only: editing is in 2D. */
export function Scene3D() {
  const open = useSession((s) => s.plan !== null);
  const palette = useMemo(readPalette, []);
  const materials = materialsFor(palette);
  const box = useRef<HTMLDivElement>(null);
  if (!open) return null;
  return (
    <div ref={box} className={styles.sceneBox}>
      <Canvas
        className={styles.canvas}
        frameloop="demand"
        camera={{ fov: 38, near: 0.1, far: 1000 }}
        dpr={[1, 2]}
        scene={{ background: palette.paper }}
        aria-label={t("view3d.label")}
      >
        <Live materials={materials} />
      </Canvas>
      <PickMenu within={box} />
    </div>
  );
}

/**
 * The scene of the Plan on screen. It is rebuilt from the one before, reusing every part whose
 * Plan objects are unchanged (replaced parts free their geometry); during a drag the roof lags
 * (see `sceneUpdater.ts`). Each build goes on the stage at once and asks for a frame.
 */
function Live({ materials }: { materials: Materials }) {
  const { invalidate } = useThree();
  const plan = useSession((s) => s.plan);
  const gestureOpen = useSession((s) => s.history?.gestureBase != null);
  const routing = useRouting((s) => s.result);
  const [build, setBuild] = useState<SceneBuild | null>(null);
  const onBuild = useRef<(build: SceneBuild, ms: number) => void>(() => {});
  onBuild.current = (b, ms) => {
    // Before the frame: a rebuilt roof or Level must not show for a frame when it is hidden.
    const { upTo, roof, atticAreas } = view3dStore.getState();
    applyVisibility(b, { upTo, roof, atticAreas, routes: routingStore.getState().routesOn });
    const built = b.rebuilt.length;
    recordSceneBuild({ ms, built, reused: b.parts.size - built, roof: b.rebuilt.includes("roof") });
    setBuild(b);
    invalidate();
  };
  const updater = useMemo(
    () => createSceneUpdater(materials, (b, ms) => onBuild.current(b, ms)),
    [materials],
  );
  useLayoutEffect(
    () => () => {
      updater.dispose();
      setBuild(null);
    },
    [updater],
  );
  // A routing result folded in changes only the Routes (and the routing marks): its 3D build runs
  // in a task of its own, after the 2D plan has drawn it, so the two are never one long task
  // (PRD #172: no main-thread task over 100 ms while routing). Any other change builds before paint.
  const built = useRef<Plan | null>(null);
  useLayoutEffect(() => {
    if (plan === null) return;
    const show = () => {
      built.current = plan;
      updater.update(plan, gestureOpen, routing);
    };
    if (built.current === null || gestureOpen || !onlyRoutesChanged(built.current, plan)) return show();
    const pending = setTimeout(show, 0);
    return () => clearTimeout(pending);
  }, [updater, plan, gestureOpen, routing]);
  return (
    <>
      <primitive object={updater.stage} />
      {build !== null && <Contents build={build} materials={materials} />}
    </>
  );
}

function Contents({ build, materials }: { build: SceneBuild; materials: Materials }) {
  const { camera, gl, scene, invalidate } = useThree();
  const upTo = useView3d((s) => s.upTo);
  const roof = useView3d((s) => s.roof);
  const atticAreas = useView3d((s) => s.atticAreas);
  const routes = useRouting((s) => s.routesOn);
  // Show Levels up to …, the Roof switch and the Routes toggle: set before paint, so a rebuilt
  // scene never flashes.
  useLayoutEffect(() => {
    applyVisibility(build, { upTo, roof, atticAreas, routes });
    invalidate();
  }, [build, upTo, roof, atticAreas, routes, invalidate]);
  const controls = useRef<CameraControls>(null);
  const current = useRef(build);
  current.current = build;

  // The Circuit legend (hidden Circuits, the hovered one lit) and Isolate (the rest fades), again
  // on every build; a newly isolated room is framed. Both swap materials in place, so Isolate's
  // fade comes off first and goes on last, over the legend's dimmed cables.
  const plan = useSession((s) => s.plan);
  const isolate = useLayout((s) => s.isolate);
  const hiddenCircuits = useRouting((s) => s.hiddenCircuits);
  const hoverCircuit = useRouting((s) => s.hoverCircuit);
  const underProposal = useRouting((s) => s.proposal !== null);
  const fade = useMemo(createIsolateFade, []);
  const legend = useMemo(createRouteLegendView, []);
  const pickView = useMemo(createRoutePickView, []);
  const picked = useRouting((s) => (s.routesOn ? s.picked : null));
  const isolatedCable = useRouting((s) => s.isolatedCable);
  const hoverCable = useRouting((s) => s.hoverCable);
  const result = useRouting((s) => s.result);
  const supply = useSupplyPath();
  // A selected device (or Device group) lights its own cables; the others fade softly.
  const selection = useSession((s) => s.selection);
  const framed = useRef<IsolateTarget | null>(null);
  useLayoutEffect(() => {
    let box: THREE.Box3 | null = null;
    fade.clear();
    pickView.clear();
    legend.apply(build, { hiddenCircuits, hoverCircuit, underProposal });
    if (plan !== null) {
      const light = {
        picked,
        isolatedCable,
        hoverCable,
        supply: supply?.cableIds ?? null,
        selected: cablesOfDevices(
          plan,
          new Set(selection.filter((i) => i.kind === "device").map((i) => i.id)),
        ),
      };
      const lit = litCables(plan, result, light);
      pickView.apply(build, {
        picked,
        lit,
        boxCables: (boxId) => cablesAtBox(plan, boxId),
        fade: fadeOf(light),
      });
    }
    if (plan !== null) {
      if (supply !== null) box = fade.applySupply(build, plan, supply.cableIds);
      else if (isolate?.kind === "room") box = fade.apply(build, plan, isolate.spaceId);
    }
    // A newly isolated room or Supply path is framed (not again for the same one).
    const target = supply !== null ? isolate : isolate?.kind === "room" ? isolate : null;
    if (target !== framed.current) {
      framed.current = target;
      // A sphere keeps the camera's direction (a box would turn it to the nearest axis).
      if (box !== null)
        void controls.current?.fitToSphere(
          box.getBoundingSphere(new THREE.Sphere()),
          !prefersReducedMotion(),
        );
    }
    invalidate();
  }, [
    build,
    plan,
    isolate,
    supply,
    hiddenCircuits,
    hoverCircuit,
    underProposal,
    picked,
    isolatedCable,
    hoverCable,
    result,
    selection,
    fade,
    legend,
    pickView,
    invalidate,
  ]);
  useEffect(
    () => () => {
      fade.clear();
      legend.clear();
      pickView.clear();
    },
    [fade, legend, pickView],
  );

  // Keep the target over the ground (with the polar limit, the camera stays above it too).
  useEffect(() => {
    const boundary = build.bounds.clone().expandByScalar(60);
    boundary.min.y = 0;
    controls.current?.setBoundary(boundary);
  }, [build]);

  // The session's camera, or the ISO view the first time; requests from the header and the rail.
  useEffect(() => {
    const c = controls.current;
    if (c === null) return;
    const goTo = (preset: Preset, animate: boolean) => {
      const { position: p, target: q } = presetPose(current.current.bounds, preset);
      void c.setLookAt(p.x, p.y, p.z, q.x, q.y, q.z, animate && !prefersReducedMotion());
    };
    const frame = () => {
      const box = new THREE.Box3();
      const { frameRoof } = view3dStore.getState();
      const plan = sessionStore.getState().plan;
      if (frameRoof !== null) {
        const b = roofBox(current.current.boxes, frameRoof);
        if (b !== undefined) box.union(b);
      } else if (plan !== null) {
        for (const item of sessionStore.getState().selection) {
          const b = boxOfObject(plan, current.current.boxes, item.id);
          if (b !== undefined) box.union(b);
        }
      }
      if (box.isEmpty()) box.copy(current.current.bounds);
      void c.fitToBox(box.expandByScalar(FRAME_MARGIN), !prefersReducedMotion());
    };
    if (cameraMemory.json !== null) c.fromJSON(cameraMemory.json, false);
    else goTo(view3dStore.getState().iso, false);
    const unsubscribe = view3dStore.subscribe((s, prev) => {
      if (s.presetRequest !== prev.presetRequest && s.presetRequest !== null)
        goTo(s.presetRequest.preset, true);
      if (s.frameRequest !== prev.frameRequest) frame();
    });
    return () => {
      unsubscribe();
      cameraMemory.json = c.toJSON();
    };
  }, []);

  // Shift-drag pans like right-drag.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = controls.current;
      if (c !== null) c.mouseButtons.left = e.shiftKey ? ACTION.TRUCK : ACTION.ROTATE;
    };
    const onBlur = () => controls.current && (controls.current.mouseButtons.left = ACTION.ROTATE);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    setView3dTestApi(testApi(scene, camera, gl, () => controls.current));
    return () => setView3dTestApi(null);
  }, [scene, camera, gl]);

  return (
    <>
      <CameraControls
        ref={controls}
        makeDefault
        maxPolarAngle={MAX_POLAR_ANGLE}
        minDistance={1.5}
        maxDistance={300}
        smoothTime={0.25}
      />
      <ambientLight intensity={1.6} />
      <directionalLight position={[8, 14, 6]} intensity={1.4} />
      <ProposalRoutes materials={materials} />
      <Picking build={build} materials={materials} />
      <WarningMarkers3D build={build} materials={materials} />
      <CrossingLabels3D build={build} />
      <Pins3D build={build} />
      <SegmentMark3D />
    </>
  );
}

const round = (v: THREE.Vector3): [number, number, number] => [
  Math.round(v.x * 1000) / 1000,
  Math.round(v.y * 1000) / 1000,
  Math.round(v.z * 1000) / 1000,
];

function shownInTree(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p !== null; p = p.parent) if (!p.visible) return false;
  return true;
}

function testApi(
  scene: THREE.Scene,
  camera: THREE.Camera,
  gl: THREE.WebGLRenderer,
  controls: () => CameraControls | null,
) {
  return {
    three: {
      scene,
      camera,
      gl,
      get controls() {
        return controls();
      },
    },
    objects() {
      const out: View3dObject[] = [];
      scene.traverse((o) => {
        const tag = tagOf(o);
        if (tag === undefined) return;
        const box = new THREE.Box3().setFromObject(o);
        out.push({ name: o.name, ...tag, visible: shownInTree(o), min: round(box.min), max: round(box.max) });
      });
      return out;
    },
    screenPoint(name: string) {
      const o = scene.getObjectByName(name);
      if (o === undefined) return null;
      const centre = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).project(camera);
      if (Math.abs(centre.x) > 1 || Math.abs(centre.y) > 1 || centre.z > 1) return null;
      const r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((centre.x + 1) / 2) * r.width, y: r.top + ((1 - centre.y) / 2) * r.height };
    },
    camera() {
      const c = controls();
      const target = c === null ? new THREE.Vector3() : c.getTarget(new THREE.Vector3());
      return { position: round(camera.position), target: round(target) };
    },
    renderer() {
      const context = gl.getContext();
      const info = context.getExtension("WEBGL_debug_renderer_info");
      const name = info === null ? "" : String(context.getParameter(info.UNMASKED_RENDERER_WEBGL));
      return {
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        name,
      };
    },
    builds: sceneBuilds,
  };
}
