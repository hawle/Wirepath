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
  /**
   * What `removeObjects` does to an item whose reference points at a removed object: remove the
   * item too (`cascade`), drop the ID from the array (`filter`) or drop the field (`unset`). By
   * default a single ID cascades and an array of IDs is filtered.
   */
  onRemove?: "cascade" | "filter" | "unset";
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
  { from: "walls", field: "faceIds", to: "wallFaces", onRemove: "cascade" },
  { from: "boxes", field: "spaceId", to: "spaces" },
  { from: "circuits", field: "groupId", to: "circuitGroups", onRemove: "unset" },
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

const targetsOf = (rule: ReferenceRule): string[] => (Array.isArray(rule.to) ? rule.to : [rule.to]);
const idsIn = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter((id): id is string => typeof id === "string");
const policyOf = (rule: ReferenceRule, value: unknown) =>
  rule.onRemove ?? (Array.isArray(value) ? "filter" : "cascade");

/** A copy of `node` with the value at a dot-separated path replaced; `undefined` drops the field. */
function setAt<T>(node: T, path: string[], value: unknown): T {
  const [key, ...rest] = path as [string, ...string[]];
  const copy: Record<string, unknown> = { ...(node as Record<string, unknown>) };
  const next = rest.length === 0 ? value : setAt(copy[key], rest, value);
  if (next === undefined) delete copy[key];
  else copy[key] = next;
  return copy as T;
}

/**
 * Remove objects and everything that depends on them, following REFERENCE_RULES: an item whose
 * reference points at a removed object is removed in turn, has the ID dropped from its array, or
 * loses the field (see `onRemove`). Collections nothing touched are shared with the input.
 */
export function removeObjects(plan: Plan, collection: string, ids: readonly string[]): Plan {
  const removedItems = new Set<object>();
  const removedIds = new Map<string, Set<string>>();
  const gone = (paths: string[]) => (id: string) => paths.some((p) => removedIds.get(p)?.has(id));
  const remove = (path: string, item: { id?: string }) => {
    removedItems.add(item);
    if (item.id === undefined) return;
    if (!removedIds.has(path)) removedIds.set(path, new Set());
    removedIds.get(path)!.add(item.id);
  };

  for (const item of collectionAt(plan, collection)) if (ids.includes(item.id)) remove(collection, item);
  for (let changed = true; changed; ) {
    changed = false;
    for (const rule of REFERENCE_RULES) {
      const isGone = gone(targetsOf(rule));
      for (const item of collectionAt(plan, rule.from)) {
        if (removedItems.has(item)) continue;
        const value = valueAt(item, rule.field);
        if (policyOf(rule, value) !== "cascade" || !idsIn(value).some(isGone)) continue;
        remove(rule.from, item);
        changed = true;
      }
    }
  }

  const keep = (path: string, item: object) => {
    let kept = item;
    for (const rule of REFERENCE_RULES.filter((r) => r.from === path)) {
      const value = valueAt(kept, rule.field);
      const isGone = gone(targetsOf(rule));
      if (!idsIn(value).some(isGone)) continue;
      const policy = policyOf(rule, value);
      const field = rule.field.split(".");
      if (policy === "filter") kept = setAt(kept, field, (value as string[]).filter((id) => !isGone(id)));
      if (policy === "unset") kept = setAt(kept, field, undefined);
    }
    return kept;
  };

  let result = plan;
  const paths = new Set([collection, ...REFERENCE_RULES.map((r) => r.from)]);
  for (const path of paths) {
    const items = collectionAt(plan, path);
    const next = items.filter((item) => !removedItems.has(item)).map((item) => keep(path, item));
    if (next.length !== items.length || next.some((item, i) => item !== items[i])) {
      result = setAt(result, path.split("."), next);
    }
  }
  return result;
}

/** Dangling references of a shape-valid plan, as `<json path>: <id> does not exist`. */
export function checkReferences(plan: Plan): string[] {
  const errors: string[] = [];
  for (const rule of REFERENCE_RULES) {
    const targets = targetsOf(rule).flatMap((path) => collectionAt(plan, path));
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
