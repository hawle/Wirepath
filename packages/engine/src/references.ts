import type { Plan } from "./schema.ts";

/**
 * One reference from one object to another: every item of the `from` collection holds, in its
 * `field`, the ID of an item of the `to` collection.
 *
 * Both are dot-separated paths into the plan (`devices`, `catalog.deviceTypes`), each ending at
 * an array. A path that names no array is a bug in the rule and throws.
 */
interface ReferenceRule {
  from: string;
  /** A dot-separated path inside each item (`roof.eaveWallFaceIds`); an absent field is no reference. */
  field: string;
  /** One collection, or several when the ID may point into any of them (a Box or a Device). */
  to: string | string[];
}

/**
 * Every reference the schema holds. To add one (e.g. when a new object type gets an ID field
 * pointing at another object), add one line here; errors are reported as
 * `<from>[<index>].<field>: <id> does not exist` in this order.
 */
const REFERENCE_RULES: readonly ReferenceRule[] = [
  { from: "underlays", field: "levelId", to: "levels" },
  { from: "levels", field: "roof.eaveWallFaceIds", to: "wallFaces" },
  { from: "spaces", field: "levelId", to: "levels" },
  { from: "wallFaces", field: "levelId", to: "levels" },
  { from: "roomDividers", field: "levelId", to: "levels" },
  { from: "openings", field: "wallFaceId", to: "wallFaces" },
  { from: "openings", field: "type", to: "catalog.openingTypes" },
  { from: "atticAreas", field: "levelId", to: "levels" },
  { from: "devices", field: "spaceId", to: "spaces" },
  { from: "devices", field: "type", to: "catalog.deviceTypes" },
  { from: "devices", field: "wallFaceId", to: "wallFaces" },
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

/** The value at a dot-separated path, or undefined where the path leads nowhere. */
const valueAt = (node: unknown, path: string): unknown =>
  path.split(".").reduce((n, key) => (n as Record<string, unknown> | undefined)?.[key], node);

function collectionAt(plan: Plan, path: string): { id: string }[] {
  const node = valueAt(plan, path);
  if (!Array.isArray(node)) throw new Error(`reference rule names no collection: ${path}`);
  return node;
}

/** Dangling references of a shape-valid plan, as `<json path>: <id> does not exist`. */
export function checkReferences(plan: Plan): string[] {
  const errors: string[] = [];
  for (const rule of REFERENCE_RULES) {
    const targets = (Array.isArray(rule.to) ? rule.to : [rule.to]).flatMap((path) =>
      collectionAt(plan, path),
    );
    const known = new Set(targets.map((t) => t.id));
    collectionAt(plan, rule.from).forEach((item, index) => {
      const value = valueAt(item, rule.field) as string | string[] | undefined;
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
