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
  to: string;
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
  // Cables (accepted-result tier) do not exist in the plan yet; skipped until they do.
  { from: "waypoints", field: "cableId", to: "cables" },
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
    const targets = collectionAt(plan, rule.to);
    const items = collectionAt(plan, rule.from);
    if (targets === undefined || items === undefined) continue;
    const known = new Set(targets.map((t) => t.id));
    items.forEach((item, index) => {
      const id = (item as unknown as Record<string, string>)[rule.field];
      if (id !== undefined && !known.has(id)) errors.push(`${rule.from}[${index}].${rule.field}: ${id} does not exist`);
    });
  }
  return errors;
}
