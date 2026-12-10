import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo } from "react";
import { sessionStore } from "../session/store.ts";
import { useRouting } from "../routing/routingStore.ts";
import { buildScene, disposeScene } from "./scene/buildScene.ts";
import { crossingLayer, drillLayer, routeLayer } from "./scene/layers/routes.ts";
import type { Materials } from "./scene/materials.ts";
import { applyVisibility } from "./scene/visibility.ts";
import { useView3d } from "./view3dStore.ts";

/**
 * Re-optimize's proposal in 3D (#189): the proposed Routes, Drill points and Crossings built by
 * the same Routes layers as the current ones, drawn over them (the current cables dim, see
 * `routeLegend.ts`). Built once per proposal; follows Show Levels up to … and the Routes toggle.
 */
export function ProposalRoutes({ materials }: { materials: Materials }) {
  const { invalidate } = useThree();
  const proposal = useRouting((s) => s.proposal);
  const routes = useRouting((s) => s.routesOn);
  const upTo = useView3d((s) => s.upTo);
  const roof = useView3d((s) => s.roof);
  const build = useMemo(() => {
    if (proposal === null) return null;
    const plan = proposal.split ?? sessionStore.getState().plan ?? proposal.plan;
    const { result } = proposal;
    return buildScene({ ...plan, routes: result.routes, routeLegs: result.routeLegs }, materials, {
      layers: [routeLayer, drillLayer, crossingLayer],
      routing: result,
    });
  }, [proposal, materials]);
  useLayoutEffect(() => () => (build === null ? undefined : disposeScene(build)), [build]);
  useLayoutEffect(() => {
    if (build !== null) applyVisibility(build, { upTo, roof, routes });
    invalidate();
  }, [build, upTo, roof, routes, invalidate]);
  return build === null ? null : <primitive object={build.root} />;
}
