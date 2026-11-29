import { z } from "zod";
import { Plan } from "./schema.ts";
import { parseAnyPlan, type Migrations } from "./migrate.ts";
import { PlanInvalidError, serializePlan } from "./serialize.ts";

export const SNAPSHOT_DIR = "snapshots/";
/** Key in the plan's ID counters that issues Snapshot IDs (`snap-<n>`). */
export const SNAPSHOT_COUNTER = "snap";

/** Snapshot metadata, as listed in the Snapshot tree. */
export interface SnapshotInfo {
  id: string;
  name: string;
  /** The Snapshot this one came from; null for a root. */
  parentId: string | null;
  /** ISO 8601 UTC time. */
  createdAt: string;
}

const SnapshotMeta = z.object({
  id: z.string().regex(/^snap-[1-9]\d*$/),
  name: z.string(),
  parentId: z
    .string()
    .regex(/^snap-[1-9]\d*$/)
    .nullable(),
  createdAt: z.string(),
});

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

/** Stable text of a Snapshot file: metadata, then the full plan (without its last-Snapshot pointer). */
export function serializeSnapshot(info: SnapshotInfo, plan: Plan): string {
  const { lastSnapshotId: _pointer, ...content } = plan;
  const meta = SnapshotMeta.parse(info);
  return JSON.stringify({ ...meta, plan: JSON.parse(serializePlan(content)) }, null, 2) + "\n";
}

/** Snapshot file text around a plan kept exactly as it was on disk (e.g. an old-version plan). */
export function serializeRawSnapshot(info: SnapshotInfo, rawPlan: unknown): string {
  return JSON.stringify({ ...SnapshotMeta.parse(info), plan: rawPlan }, null, 2) + "\n";
}

/** Parse a Snapshot file; a plan of an older schema version is migrated in memory, never on disk. */
export function parseSnapshot(text: string, migrations?: Migrations): { info: SnapshotInfo; plan: Plan } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new PlanInvalidError([`$: not valid JSON (${(e as Error).message})`]);
  }
  const meta = SnapshotMeta.safeParse(json);
  if (!meta.success)
    throw new PlanInvalidError(meta.error.issues.map((i) => `${i.path.join(".") || "$"}: ${i.message}`));
  const { plan } = parseAnyPlan(JSON.stringify((json as { plan: unknown }).plan), migrations);
  return { info: meta.data, plan };
}

/**
 * Whether two plans differ in content. ID counters and the last-Snapshot pointer are bookkeeping,
 * not content, so they are ignored.
 */
export function sameContent(a: Plan, b: Plan): boolean {
  const strip = (p: Plan) => serializePlan({ ...p, counters: {}, lastSnapshotId: undefined });
  return strip(a) === strip(b);
}

/** Per-type maximum, so IDs issued in either plan are never issued again. */
export function mergeCounters(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const merged = { ...a };
  for (const [type, n] of Object.entries(b)) merged[type] = Math.max(merged[type] ?? 0, n);
  return merged;
}
