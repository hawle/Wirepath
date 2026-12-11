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
  /**
   * A dot-separated path inside each item (`roof.eaveWallFaceIds`); an absent field is no reference.
   * A key ending in `[]` steps into every element of that array (`lockedOrder.chains[].boxId`).
   */
  field: string;
  /** One collection, or several when the ID may point into any of them (a Box or a Device). */
  to: string | string[];
  /**
   * What `removeObjects` does to an item whose reference points at a removed object: remove the
   * item too (`cascade`), drop the ID from the array (`filter`) or drop the field (`unset`). By
   * default a single ID cascades and an array of IDs is filtered. Below a `[]` step, `cascade`
   * removes only the array element holding the reference (one chain), not the whole item.
   */
  onRemove?: "cascade" | "filter" | "unset";
}

/**
 * Every reference the schema holds. To add one (e.g. when a new object type gets an ID field
 * pointing at another object), add one line here; errors are reported as
 * `<from>[<index>].<field>: <id> does not exist` in this order.
 *
 * `waypoints.cableId` has no rule on purpose: a Waypoint whose cable is gone is kept, and raises
 * "Waypoint has no cable".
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
  // A deleted member leaves its Device group; `applyEdit` then dissolves a group left with one.
  { from: "deviceGroups", field: "deviceIds", to: "devices" },
  // Accepted-result tier. A field may hold one ID or an array of IDs.
  { from: "walls", field: "faceIds", to: "wallFaces", onRemove: "cascade" },
  { from: "boxes", field: "spaceId", to: "spaces" },
  { from: "circuits", field: "groupId", to: "circuitGroups", onRemove: "unset" },
  { from: "circuits", field: "deviceIds", to: "devices" },
  { from: "circuits", field: "lockedDeviceIds", to: "devices" },
  { from: "circuits", field: "lockedOrder.boxIds", to: "boxes" },
  { from: "circuits", field: "lockedOrder.chains[].boxId", to: "boxes" },
  { from: "circuits", field: "lockedOrder.chains[].deviceIds", to: "devices" },
  { from: "switchedOutputs", field: "circuitId", to: "circuits" },
  { from: "switchedOutputs", field: "lightIds", to: "devices" },
  { from: "switchedOutputs", field: "switches[].deviceId", to: "devices" },
  { from: "cables", field: "type", to: "catalog.cableTypes" },
  { from: "cables", field: "circuitId", to: "circuits" },
  { from: "cables", field: "from", to: ["boxes", "devices"] },
  { from: "cables", field: "to", to: ["boxes", "devices"] },
  { from: "routes", field: "cableId", to: "cables" },
  { from: "routes", field: "legIds", to: "routeLegs" },
  { from: "routes", field: "waypointIds", to: "waypoints" },
  { from: "routeLegs", field: "routeId", to: "routes" },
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
/** A rule whose field steps into an array: its cascade stays inside the item. */
const stepsIntoArray = (rule: ReferenceRule) => rule.field.includes("[]");

/** One step of a field path: the key, and whether it steps into every element of an array. */
const stepOf = (key: string) =>
  key.endsWith("[]") ? { name: key.slice(0, -2), each: true } : { name: key, each: false };

/**
 * What a field holds in one item, each with its JSON path inside the item: one value for a plain
 * field, one per array element below a `[]` step (`lockedOrder.chains[1].boxId`).
 */
function leavesOf(node: unknown, keys: string[], at = ""): { at: string; value: unknown }[] {
  const [key, ...rest] = keys as [string, ...string[]];
  const { name, each } = stepOf(key);
  const value = (node as Record<string, unknown> | undefined)?.[name];
  const path = at === "" ? name : `${at}.${name}`;
  if (rest.length === 0) return [{ at: path, value }];
  if (!each) return leavesOf(value, rest, path);
  if (!Array.isArray(value)) return [];
  return value.flatMap((element, i) => leavesOf(element, rest, `${path}[${i}]`));
}

const REMOVE = Symbol("remove");

/**
 * A copy of `node` with the gone IDs at the field path handled by the rule's policy, or `REMOVE`
 * when `node` itself must go. Below a `[]` step a removed element leaves its array. Returns `node`
 * itself when nothing changed.
 */
function prune(node: unknown, keys: string[], rule: ReferenceRule, isGone: (id: string) => boolean): unknown {
  const [key, ...rest] = keys as [string, ...string[]];
  const { name, each } = stepOf(key);
  const record = node as Record<string, unknown> | undefined;
  const value = record?.[name];
  if (value === undefined) return node;
  let next: unknown;
  if (rest.length === 0) {
    if (!idsIn(value).some(isGone)) return node;
    const policy = policyOf(rule, value);
    if (policy === "cascade") return REMOVE;
    next = policy === "filter" ? (value as string[]).filter((id) => !isGone(id)) : undefined;
  } else if (each) {
    if (!Array.isArray(value)) return node;
    const elements = value.map((element) => prune(element, rest, rule, isGone));
    if (elements.every((element, i) => element === value[i])) return node;
    next = elements.filter((element) => element !== REMOVE);
  } else {
    next = prune(value, rest, rule, isGone);
    if (next === value) return node;
    if (next === REMOVE) return REMOVE;
  }
  const copy: Record<string, unknown> = { ...record };
  if (next === undefined) delete copy[name];
  else copy[name] = next;
  return copy;
}

/** A copy of `node` with the value at a dot-separated path replaced. */
function setAt<T>(node: T, path: string[], value: unknown): T {
  const [key, ...rest] = path as [string, ...string[]];
  const copy: Record<string, unknown> = { ...(node as Record<string, unknown>) };
  copy[key] = rest.length === 0 ? value : setAt(copy[key], rest, value);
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
  for (let changed = true; changed;) {
    changed = false;
    for (const rule of REFERENCE_RULES) {
      if (stepsIntoArray(rule)) continue;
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
      const next = prune(kept, rule.field.split("."), rule, gone(targetsOf(rule)));
      // A plain field's cascade removed the whole item above, so only nested ones get here.
      if (next !== REMOVE) kept = next as object;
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
      for (const leaf of leavesOf(item, rule.field.split("."))) {
        const value = leaf.value as string | string[] | undefined;
        const ids = Array.isArray(value) ? value : [value];
        ids.forEach((id, j) => {
          if (id === undefined || known.has(id)) return;
          const at = Array.isArray(value) ? `${leaf.at}[${j}]` : leaf.at;
          errors.push(`${rule.from}[${index}].${at}: ${id} does not exist`);
        });
      }
    });
  }
  return errors;
}
