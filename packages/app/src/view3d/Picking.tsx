import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { sessionStore, useSession } from "../session/store.ts";
import { pickStore, usePickStore } from "./pickStore.ts";
import { selectFrom3d } from "./reveal.ts";
import type { SceneBuild } from "./scene/buildScene.ts";
import { buildHighlight, disposeHighlight } from "./scene/highlight.ts";
import type { Materials } from "./scene/materials.ts";
import { pickList, rayAt, selectionItemOf } from "./scene/picking.ts";
import { clickPick } from "./scene/routePicking.ts";
import { pickRoute, routesPickable } from "../routing/pickRoute.ts";
import { routingStore } from "../routing/routingStore.ts";
import { selectionMaterialsFor } from "./scene/selectionMaterials.ts";
import { view3dStore } from "./view3dStore.ts";

/** A press that moves more than this (pixels) is a drag (orbit or pan), not a click. */
const CLICK_SLOP = 5;

/**
 * Picking in the 3D view, inside the canvas: left click selects the best thing under the pointer
 * (nothing clears the selection), or with the Select tool picks a run, Drill point, Crossing or
 * box of the Routes layer (devices still win, `clickPick`); double-click frames it, a right-click that doesn't move opens
 * the menu of everything under it (right-drag still pans). Also draws the selection and hover
 * highlights.
 */
export function Picking({ build, materials }: { build: SceneBuild; materials: Materials }) {
  const { camera, gl, scene, invalidate } = useThree();

  useEffect(() => {
    const el = gl.domElement;
    let down: { button: number; x: number; y: number } | null = null;
    const under = (x: number, y: number) =>
      pickList(build.pickables, rayAt(camera, el.getBoundingClientRect(), x, y));
    const still = (e: PointerEvent) =>
      down !== null &&
      down.button === e.button &&
      Math.hypot(e.clientX - down.x, e.clientY - down.y) <= CLICK_SLOP;
    const onDown = (e: PointerEvent) => {
      down = { button: e.button, x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      const clicked = still(e);
      down = null;
      if (!clicked) return;
      if (e.button === 0) {
        const ray = rayAt(camera, el.getBoundingClientRect(), e.clientX, e.clientY);
        const hit = clickPick(build, ray, { routes: routesPickable() });
        if (hit !== null && "route" in hit) return pickRoute(hit.route);
        routingStore.getState().clearPick();
        if (hit !== null) selectFrom3d([hit.select]);
        else sessionStore.getState().clearSelection();
      } else if (e.button === 2) {
        const picks = under(e.clientX, e.clientY);
        if (picks.length > 0) pickStore.getState().open({ x: e.clientX, y: e.clientY, picks });
        else pickStore.getState().close();
      }
    };
    const onDouble = (e: MouseEvent) => {
      if (e.button !== 0 || under(e.clientX, e.clientY).length === 0) return;
      view3dStore.getState().frame();
    };
    const onContext = (e: MouseEvent) => e.preventDefault();
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("dblclick", onDouble);
    el.addEventListener("contextmenu", onContext);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("dblclick", onDouble);
      el.removeEventListener("contextmenu", onContext);
    };
  }, [build, camera, gl]);

  // A rebuilt scene closes the menu: its picks may be gone.
  useEffect(() => () => pickStore.getState().close(), [build]);

  const selection = useSession((s) => s.selection);
  const hover = usePickStore((s) => s.hover);
  const look = useMemo(() => selectionMaterialsFor(materials), [materials]);
  const selected = useMemo(() => buildHighlight(build, selection, look), [build, selection, look]);
  const hovered = useMemo(
    () => buildHighlight(build, hover === null ? [] : [selectionItemOf(hover)], look, "hover"),
    [build, hover, look],
  );
  useEffect(() => {
    scene.add(selected, hovered);
    invalidate();
    return () => {
      scene.remove(selected, hovered);
      disposeHighlight(selected);
      disposeHighlight(hovered);
      invalidate();
    };
  }, [scene, selected, hovered, invalidate]);
  return null;
}
