import type { Edit } from "@wirepath/engine";
import type { SelectionItem } from "./selection.ts";

/**
 * The edit that deletes the selection, or null when nothing in it can be deleted yet. Each kind
 * gets its delete edit with the ticket that makes it editable; Wall faces and Openings are first.
 * Openings go before faces, so an Opening selected with its own face is not deleted twice.
 */
export function deleteEditFor(selection: readonly SelectionItem[]): Edit | null {
  const ids = (kind: SelectionItem["kind"]) =>
    selection.filter((item) => item.kind === kind).map((item) => item.id);
  const edits: Edit[] = [];
  const openingIds = ids("opening");
  if (openingIds.length > 0) edits.push({ type: "deleteOpenings", openingIds });
  const faceIds = ids("face");
  if (faceIds.length > 0) edits.push({ type: "deleteWallFaces", faceIds });
  if (edits.length === 0) return null;
  return edits.length === 1 ? edits[0]! : { type: "batch", edits };
}
