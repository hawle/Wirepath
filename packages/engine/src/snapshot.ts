import { z } from "zod";
import { idOf, type Plan } from "./schema.ts";
import { parseAnyPlan, type Migrations } from "./migrate.ts";
import { PlanInvalidError, formatIssues, parseJsonText, serializePlan, stablePlan } from "./serialize.ts";

export const SNAPSHOT_DIR = "snapshots/";
/** Key in the plan's ID counters that issues Snapshot IDs (`snap-<n>`). */
export const SNAPSHOT_COUNTER = "snap";

const SnapshotMeta = z.object({
  id: idOf(SNAPSHOT_COUNTER),
  name: z.string(),
  /** The Snapshot this one came from; null for a root. */
  parentId: idOf(SNAPSHOT_COUNTER).nullable(),
  /** ISO 8601 UTC time. */
  createdAt: z.string(),
});

/** Snapshot metadata, as listed in the Snapshot tree. */
export type SnapshotInfo = z.infer<typeof SnapshotMeta>;

export function snapshotPath(info: SnapshotInfo): string {
  const slug =
    info.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "snapshot";
  return `${SNAPSHOT_DIR}${info.id}-${slug}.json`;
}

/** The plan without its last-Snapshot pointer: the part a Snapshot holds. */
const contentOf = ({ lastSnapshotId: _pointer, ...content }: Plan): Plan => content;

/** Snapshot file text around a plan kept exactly as given (e.g. an old-version plan from disk). */
export function serializeRawSnapshot(info: SnapshotInfo, rawPlan: unknown): string {
  return JSON.stringify({ ...SnapshotMeta.parse(info), plan: rawPlan }, null, 2) + "\n";
}

/** Stable text of a Snapshot file: metadata, then the full plan (without its last-Snapshot pointer). */
export function serializeSnapshot(info: SnapshotInfo, plan: Plan): string {
  return serializeRawSnapshot(info, stablePlan(contentOf(plan)));
}

/** Parse a Snapshot file; a plan of an older schema version is migrated in memory, never on disk. */
export function parseSnapshot(text: string, migrations?: Migrations): { info: SnapshotInfo; plan: Plan } {
  const json = parseJsonText(text);
  const meta = SnapshotMeta.safeParse(json);
  if (!meta.success) throw new PlanInvalidError(formatIssues(meta.error));
  const { plan } = parseAnyPlan((json as { plan: unknown }).plan, migrations);
  return { info: meta.data, plan };
}

/**
 * Whether two plans differ in content. ID counters and the last-Snapshot pointer are bookkeeping,
 * not content, so they are ignored.
 */
export function sameContent(a: Plan, b: Plan): boolean {
  const strip = (p: Plan) => serializePlan({ ...contentOf(p), counters: {} });
  return strip(a) === strip(b);
}

/** Per-type maximum, so IDs issued in either plan are never issued again. */
export function mergeCounters(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const merged = { ...a };
  for (const [type, n] of Object.entries(b)) merged[type] = Math.max(merged[type] ?? 0, n);
  return merged;
}
