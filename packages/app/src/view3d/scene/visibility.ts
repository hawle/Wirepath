import type { SceneBuild } from "./buildScene.ts";
import { isRoutePart } from "./layers/routes.ts";

/** What the 3D view shows: Show Levels up to … (null is All), the Roof switch and the Routes toggle. */
export interface Visibility {
  readonly upTo: string | null;
  readonly roof: boolean;
  /** The Routes toggle: cables and Drill points (boxes stay). Absent is on. */
  readonly routes?: boolean;
  /** The Attic areas switch: the area plates. Absent is on. */
  readonly atticAreas?: boolean;
}

/**
 * Hide every Level above `upTo` (with its roof and Attic areas), and the roof alone when the Roof
 * switch is off. An `upTo` that is not a Level of the building (a removed one) shows all.
 */
export function applyVisibility(
  build: Pick<SceneBuild, "levels" | "parts">,
  { upTo, roof, routes = true, atticAreas = true }: Visibility,
): void {
  const ids = [...build.levels.keys()]; // lowest first
  const limit = upTo === null ? -1 : ids.indexOf(upTo);
  ids.forEach((id, index) => {
    build.levels.get(id)!.visible = limit < 0 || index <= limit;
  });
  const roofPart = build.parts.get("roof");
  if (roofPart !== undefined) roofPart.group.visible = roof;
  const areaPart = build.parts.get("attic-areas");
  if (areaPart !== undefined) areaPart.group.visible = atticAreas;
  for (const part of build.parts.values()) if (isRoutePart(part.id)) part.group.visible = routes;
}
