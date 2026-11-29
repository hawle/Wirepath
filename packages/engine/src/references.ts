import type { Plan } from "./schema.ts";

/**
 * One reference from one object to another: every item of the `from` collection holds, in its
 * `field`, the ID of an item of the `to` collection.
 *
 * Both are dot-separated paths into the plan (`devices`, `catalog.deviceTypes`), each ending at
 * an array. A rule whose `to` collection is not in the plan is skipped, so rules can be declared
 * before the collection they point at exists.
 */
export interface ReferenceRule {
  from: string;
  field: string;
  /** One collection, or several when the ID may point into any of them (a Box or a Device). */
  to: string | string[];
}

/**
 * Every reference the schema holds. To add one (e.g. when a new object type gets an ID field
 * pointing at another object), add one line here; errors are reported as
 * `<from>[<index>].<field>: <id> does not exist` in this order.
 */
export const REFERENCE_RULES: readonly ReferenceRule[] = [
  { from: "spaces", field: "levelId", to: "levels" },
  { from: "wallFaces", field: "levelId", to: "levels" },
  { from: "roomDividers", field: "levelId", to: "levels" },
  { from: "openings", field: "wallFaceId", to: "wallFaces" },
  { from: "atticAreas", field: "levelId", to: "levels" },
  { from: "devices", field: "spaceId", to: "spaces" },
  { from: "devices", field: "type", to: "catalog.deviceTypes" },
  { from: "dismissedCrossings", field: "atticAreaId", to: "atticAreas" },
  { from: "waypoints", field: "cableId", to: "cables" },
  // Accepted-result tier. A field may hold one ID or an array of IDs.
  { from: "walls", field: "faceIds", to: "wallFaces" },
  { from: "boxes", field: "spaceId", to: "spaces" },
  { from: "circuits", field: "groupId", to: "circuitGroups" },
  { from: "circuits", field: "deviceIds", to: "devices" },
  { from: "circuits", field: "pinnedDeviceIds", to: "devices" },
  { from: "switchedOutputs", field: "circuitId", to: "circuits" },
  { from: "switchedOutputs", field: "lightIds", to: "devices" },
  { from: "switchedOutputs", field: "switchIds", to: "devices" },
  { from: "cables", field: "type", to: "catalog.cableTypes" },
  { from: "cables", field: "circuitId", to: "circuits" },
  { from: "cables", field: "from", to: ["boxes", "devices"] },
  { from: "cables", field: "to", to: ["boxes", "devices"] },
  { from: "routes", field: "cableId", to: "cables" },
  { from: "routes", field: "segmentIds", to: "segments" },
  { from: "routes", field: "waypointIds", to: "waypoints" },
  { from: "routes", field: "pinnedTrunkIds", to: "atticAreas" },
  { from: "segments", field: "routeId", to: "routes" },
  { from: "segments", field: "trunkId", to: "atticAreas" },
];

function collectionAt(plan: unknown, path: string): { id: string }[] | undefined {
  let node: unknown = plan;
  for (const key of path.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return Array.isArray(node) ? node : undefined;
}

/** Dangling references of a shape-valid plan, as `<json path>: <id> does not exist`. */
export function checkReferences(plan: Plan, rules: readonly ReferenceRule[] = REFERENCE_RULES): string[] {
  const errors: string[] = [];
  for (const rule of rules) {
    const targets = (Array.isArray(rule.to) ? rule.to : [rule.to]).map((path) => collectionAt(plan, path));
    const items = collectionAt(plan, rule.from);
    if (targets.some((t) => t === undefined) || items === undefined) continue;
    const known = new Set(targets.flatMap((t) => t!.map((x) => x.id)));
    items.forEach((item, index) => {
      const value = (item as unknown as Record<string, string | string[] | undefined>)[rule.field];
      const ids = Array.isArray(value) ? value : [value];
      ids.forEach((id, j) => {
        if (id === undefined || known.has(id)) return;
        const at = Array.isArray(value) ? `${rule.field}[${j}]` : rule.field;
        errors.push(`${rule.from}[${index}].${at}: ${id} does not exist`);
      });
    });
  }
  return errors;
}
