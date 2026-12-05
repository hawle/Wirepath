import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { t } from "../messages/t.ts";
import { pickRoute, routesPickable } from "../routing/pickRoute.ts";
import { litCables, PICK_FADE } from "../routing/routePick.ts";
import { useRouting } from "../routing/routingStore.ts";
import { useSession } from "../session/store.ts";
import type { SceneBuild } from "./scene/buildScene.ts";
import { V } from "./scene/geometry.ts";
import { tagOf } from "./scene/tags.ts";
import { useView3d } from "./view3dStore.ts";

/** How far above the Crossing's band its label floats (mm). */
const LABEL_ABOVE_MM = 150;

/** Whether a Level is shown under Show Levels up to … (the same rule as `applyVisibility`). */
function levelShown(build: SceneBuild, upTo: string | null, levelId: string | null): boolean {
  const ids = [...build.levels.keys()];
  const limit = upTo === null ? -1 : ids.indexOf(upTo);
  return limit < 0 || levelId === null || ids.indexOf(levelId) <= limit;
}

interface Label {
  readonly id: string;
  readonly text: string;
  readonly at: THREE.Vector3;
  readonly shown: boolean;
  readonly faded: boolean;
}

const LABEL_CLASS =
  "absolute top-0 left-0 z-[6] rounded border border-amber-500/60 bg-amber-50 px-1 text-[10px] whitespace-nowrap text-amber-900 shadow-sm select-none dark:bg-amber-950 dark:text-amber-200";

/**
 * The "Crossing · N" label over each Crossing in 3D, as in 2D (N is the cables through it). With
 * the Select tool a click on it picks the Crossing. A label is hidden while its band is: Routes
 * off, its Level above Show Levels up to …, or every cable through it in a hidden Circuit; it
 * fades with its band when a pick leaves its cables out.
 *
 * The labels are plain buttons over the canvas, placed on every frame. Not drei's `<Html>`: that
 * renders each label in a React root of its own, and when it mounts twice on the same element (as
 * Strict Mode does with every new 3D canvas: the panel turned back on) the first root's pending
 * unmount can empty the label after the second root drew it, so the label went missing.
 */
export function CrossingLabels3D({ build }: { build: SceneBuild }) {
  const plan = useSession((s) => s.plan);
  const result = useRouting((s) => s.result);
  const routesOn = useRouting((s) => s.routesOn);
  const hiddenCircuits = useRouting((s) => s.hiddenCircuits);
  const picked = useRouting((s) => s.picked);
  const isolatedCable = useRouting((s) => s.isolatedCable);
  const hoverCable = useRouting((s) => s.hoverCable);
  const upTo = useView3d((s) => s.upTo);
  const { gl, camera, size, invalidate } = useThree();
  // Where drei's <Html> would go: the element the events are connected to, else the canvas's parent.
  const connected = useThree((s) => s.events.connected as HTMLElement | null | undefined);
  const parent = connected ?? gl.domElement.parentElement;

  const labels: Label[] = [];
  if (plan !== null) {
    const circuitOf = new Map(plan.cables.map((c) => [c.id, c.circuitId]));
    const lit = litCables(plan, result, { picked, isolatedCable, hoverCable });
    for (const crossing of result?.crossings ?? []) {
      const band = build.root.getObjectByName(`crossing:${crossing.id}:0`);
      if (band === undefined) continue;
      const [a, b] = crossing.pieces[Math.floor(crossing.pieces.length / 2)]!;
      labels.push({
        id: crossing.id,
        text: t("routes.crossing", { count: crossing.cableIds.length }),
        at: V((a.x + b.x) / 2, (a.y + b.y) / 2, a.z + LABEL_ABOVE_MM),
        shown:
          routesOn &&
          levelShown(build, upTo, tagOf(band)?.levelId ?? null) &&
          crossing.cableIds.some((id) => !hiddenCircuits.includes(circuitOf.get(id) ?? "")),
        faded: lit !== null && !crossing.cableIds.some((id) => lit.has(id)),
      });
    }
  }

  const elements = useRef(new Map<string, HTMLButtonElement>());
  const current = useRef(labels);
  current.current = labels;
  // A button over its Crossing, centred (and hidden behind the camera).
  const v = useRef(new THREE.Vector3());
  const place = (el: HTMLElement, at: THREE.Vector3) => {
    const p = v.current.copy(at).project(camera);
    const x = ((p.x + 1) / 2) * size.width;
    const y = ((1 - p.y) / 2) * size.height;
    el.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
    el.style.visibility = p.z > 1 ? "hidden" : "";
  };

  // The buttons follow the labels: one per Crossing, its text, hidden and faded.
  useLayoutEffect(() => {
    if (parent === null) return;
    const map = elements.current;
    for (const label of labels) {
      let el = map.get(label.id);
      if (el === undefined) {
        el = document.createElement("button");
        el.type = "button";
        el.className = LABEL_CLASS;
        el.dataset.crossingLabel = label.id;
        const id = label.id;
        el.addEventListener("click", () => {
          if (routesPickable()) pickRoute({ kind: "crossing", id });
        });
        parent.appendChild(el);
        map.set(label.id, el);
      }
      if (el.textContent !== label.text) el.textContent = label.text;
      el.hidden = !label.shown;
      el.style.opacity = label.faded ? String(PICK_FADE) : "";
      place(el, label.at);
    }
    for (const [id, el] of map)
      if (!labels.some((l) => l.id === id)) {
        el.remove();
        map.delete(id);
      }
    invalidate();
  });
  useEffect(() => {
    const map = elements.current;
    return () => {
      for (const el of map.values()) el.remove();
      map.clear();
    };
  }, []);

  // Placed again on every frame, as the camera moves.
  useFrame(() => {
    for (const label of current.current) {
      const el = elements.current.get(label.id);
      if (el !== undefined) place(el, label.at);
    }
  });
  return null;
}
