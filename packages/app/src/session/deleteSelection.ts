import type { Edit } from "@wirepath/engine";
import type { SelectionItem } from "./selection.ts";

/**
 * The edit that deletes the selection, or null when nothing in it can be deleted yet. Each kind
 * gets its delete edit with the ticket that makes it editable; Wall faces are first.
 */
export function deleteEditFor(selection: readonly SelectionItem[]): Edit | null {
  const faceIds = selection.filter((item) => item.kind === "face").map((item) => item.id);
  return faceIds.length === 0 ? null : { type: "deleteWallFaces", faceIds };
}
