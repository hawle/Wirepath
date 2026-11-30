import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import { useSession } from "../session/store.ts";
import { useWarningEntries } from "../warnings/useWarnings.ts";
import type { SceneBuild } from "./scene/buildScene.ts";
import type { Materials } from "./scene/materials.ts";
import {
  applyMarkerVisibility,
  buildWarningMarkers,
  disposeWarningMarkers,
  warningMaterialsFor,
} from "./scene/warningMarkers.ts";
import { applyVisibility } from "./scene/visibility.ts";
import { useView3d } from "./view3dStore.ts";

/**
 * Amber markers on the objects of the current Warnings, for every shown Level. They live in a group
 * of their own in the scene, outside the building's parts.
 */
export function WarningMarkers3D({ build, materials }: { build: SceneBuild; materials: Materials }) {
  const { scene, invalidate } = useThree();
  const plan = useSession((s) => s.plan);
  const entries = useWarningEntries();
  const upTo = useView3d((s) => s.upTo);
  const roof = useView3d((s) => s.roof);
  const look = useMemo(() => warningMaterialsFor(materials), [materials]);
  const markers = useMemo(
    () => (plan === null ? null : buildWarningMarkers(plan, build.boxes, entries, look)),
    [plan, build, entries, look],
  );
  useLayoutEffect(() => {
    if (markers === null) return;
    applyVisibility(build, { upTo, roof }); // so the Levels' visibility is current before the markers read it
    applyMarkerVisibility(markers, build.levels, roof);
    invalidate();
  }, [markers, build, upTo, roof, invalidate]);
  useEffect(() => {
    if (markers === null) return;
    scene.add(markers);
    invalidate();
    return () => {
      scene.remove(markers);
      disposeWarningMarkers(markers);
      invalidate();
    };
  }, [scene, markers, invalidate]);
  return null;
}
