import type { Edit, Plan } from "@wirepath/engine";
import { withoutCorner } from "../attic/areaGeometry.ts";
import { cornerSelection } from "../attic/cornerSelection.ts";
import type { SelectionItem } from "./selection.ts";

/**
 * The edit that deletes the selection, or null when nothing in it can be deleted yet. Each kind
 * gets its delete edit with the ticket that makes it editable; Wall faces and Openings are first.
 * Openings and devices go before faces, so an Opening or device selected with its own face is not
 * deleted twice.
 * Attic areas: with one area selected and one of its corners picked (and more than 3 corners
 * left), Delete removes that corner, otherwise the area. The corner needs the Plan.
 */
export function deleteEditFor(selection: readonly SelectionItem[], plan: Plan | null = null): Edit | null {
  const ids = (kind: SelectionItem["kind"]) =>
    selection.filter((item) => item.kind === kind).map((item) => item.id);
  const edits: Edit[] = [];
  const openingIds = ids("opening");
  if (openingIds.length > 0) edits.push({ type: "deleteOpenings", openingIds });
  const deviceIds = ids("device");
  if (deviceIds.length > 0) edits.push({ type: "deleteDevices", deviceIds });
  const faceIds = ids("face");
  if (faceIds.length > 0) edits.push({ type: "deleteWallFaces", faceIds });
  const dividerIds = ids("divider");
  if (dividerIds.length > 0) edits.push({ type: "deleteRoomDividers", dividerIds });

  const areaIds = ids("attic-area");
  const corner = cornerSelection.getState();
  for (const areaId of areaIds) {
    const polygon = plan?.atticAreas.find((a) => a.id === areaId)?.polygon;
    const cornerPicked =
      areaIds.length === 1 && corner?.areaId === areaId && corner.index < (polygon?.length ?? 0);
    if (polygon !== undefined && cornerPicked && corner !== null && polygon.length > 3) {
      edits.push({
        type: "updateAtticArea",
        areaId,
        changes: { polygon: withoutCorner(polygon, corner.index) },
      });
    } else edits.push({ type: "deleteAtticArea", areaId });
  }

  if (edits.length === 0) return null;
  return edits.length === 1 ? edits[0]! : { type: "batch", edits };
}
