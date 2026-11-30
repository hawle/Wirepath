import { compareIds, type SnapshotInfo } from "@wirepath/engine";

/** The name the Snapshot field starts with: one past the highest `v<n>` so far. */
export function nextSnapshotName(snapshots: readonly SnapshotInfo[]): string {
  const numbers = snapshots
    .map((s) => /^v(\d+)$/.exec(s.name))
    .flatMap((m) => (m === null ? [] : [Number(m[1])]));
  return `v${Math.max(0, ...numbers) + 1}`;
}

export interface SnapshotRow {
  readonly info: SnapshotInfo;
  /** The name of the Snapshot this one came from; null for a root. */
  readonly parentName: string | null;
  /** The Working state came from this Snapshot. */
  readonly here: boolean;
}

/** The popover's list: newest first, with parent names, and the Snapshot the Working state came from. */
export function snapshotRows(
  snapshots: readonly SnapshotInfo[],
  workingFromId: string | undefined,
): SnapshotRow[] {
  const names = new Map(snapshots.map((s) => [s.id, s.name]));
  return [...snapshots]
    .sort((a, b) => compareIds(b.id, a.id))
    .map((info) => ({
      info,
      parentName: info.parentId === null ? null : (names.get(info.parentId) ?? null),
      here: info.id === workingFromId,
    }));
}

const DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

/** "30 Nov 2026, 12:00" in the viewer's time zone; text that is not a date is returned as it is. */
export function formatSnapshotDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : DATE.format(date);
}
