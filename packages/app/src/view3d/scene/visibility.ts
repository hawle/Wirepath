import type { SceneBuild } from "./buildScene.ts";

/** What the 3D header shows: Show Levels up to … (null is All) and the Roof switch. */
export interface Visibility {
  readonly upTo: string | null;
  readonly roof: boolean;
}

/**
 * Hide every Level above `upTo` (with its roof and Attic areas), and the roof alone when the Roof
 * switch is off. An `upTo` that is not a Level of the building (a removed one) shows all.
 */
export function applyVisibility(
  build: Pick<SceneBuild, "levels" | "parts">,
  { upTo, roof }: Visibility,
): void {
  const ids = [...build.levels.keys()]; // lowest first
  const limit = upTo === null ? -1 : ids.indexOf(upTo);
  ids.forEach((id, index) => {
    build.levels.get(id)!.visible = limit < 0 || index <= limit;
  });
  const roofPart = build.parts.get("roof");
  if (roofPart !== undefined) roofPart.group.visible = roof;
}
