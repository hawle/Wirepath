import { Html } from "@react-three/drei";
import { cn } from "@/lib/utils";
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

/**
 * The "Crossing · N" label over each Crossing in 3D, as in 2D (N is the cables through it). With
 * the Select tool a click on it picks the Crossing. A label is hidden (not unmounted, which drei's
 * `<Html>` does not like mid-render) while its band is: Routes off, its Level above Show Levels up
 * to …, or every cable through it in a hidden Circuit; it fades with its band when a pick leaves
 * its cables out.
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
  if (plan === null) return null;
  const circuitOf = new Map(plan.cables.map((c) => [c.id, c.circuitId]));
  const lit = litCables(plan, result, { picked, isolatedCable, hoverCable });
  return (
    <>
      {(result?.crossings ?? []).map((crossing) => {
        const band = build.root.getObjectByName(`crossing:${crossing.id}:0`);
        if (band === undefined) return null;
        const shown =
          routesOn &&
          levelShown(build, upTo, tagOf(band)?.levelId ?? null) &&
          crossing.cableIds.some((id) => !hiddenCircuits.includes(circuitOf.get(id) ?? ""));
        const faded = lit !== null && !crossing.cableIds.some((id) => lit.has(id));
        const [a, b] = crossing.pieces[Math.floor(crossing.pieces.length / 2)]!;
        const at = V((a.x + b.x) / 2, (a.y + b.y) / 2, a.z + LABEL_ABOVE_MM);
        return (
          <Html
            key={crossing.id}
            position={at}
            center
            zIndexRange={[6, 0]}
            className={cn("select-none", !shown && "hidden")}
            style={faded ? { opacity: PICK_FADE } : undefined}
          >
            <button
              type="button"
              data-crossing-label={crossing.id}
              className="rounded border border-amber-500/60 bg-amber-50 px-1 text-[10px] whitespace-nowrap text-amber-900 shadow-sm dark:bg-amber-950 dark:text-amber-200"
              onClick={() => {
                if (routesPickable()) pickRoute({ kind: "crossing", id: crossing.id });
              }}
            >
              {t("routes.crossing", { count: crossing.cableIds.length })}
            </button>
          </Html>
        );
      })}
    </>
  );
}
