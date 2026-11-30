import type { SnapshotInfo } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import { formatSnapshotDate, nextSnapshotName, snapshotRows } from "./rows.ts";

const snap = (n: number, name: string, parent: number | null): SnapshotInfo => ({
  id: `snap-${n}`,
  name,
  parentId: parent === null ? null : `snap-${parent}`,
  createdAt: "2026-11-30T12:00:00.000Z",
});

describe("nextSnapshotName", () => {
  it("suggests v1 for a project without Snapshots", () => {
    expect(nextSnapshotName([])).toBe("v1");
  });

  it("goes one past the highest v<n>, ignoring other names", () => {
    const snaps = [
      snap(1, "v1", null),
      snap(2, "Before restoring v1", 1),
      snap(3, "v4", 1),
      snap(4, "idea", 3),
    ];
    expect(nextSnapshotName(snaps)).toBe("v5");
  });
});

describe("snapshotRows", () => {
  const snaps = [snap(1, "v1", null), snap(2, "v2", 1), snap(3, "v3", 1)];

  it("lists newest first, each with its parent's name", () => {
    expect(snapshotRows(snaps, undefined).map((r) => [r.info.name, r.parentName])).toEqual([
      ["v3", "v1"],
      ["v2", "v1"],
      ["v1", null],
    ]);
  });

  it("marks only the Snapshot the Working state came from", () => {
    expect(snapshotRows(snaps, "snap-2").map((r) => r.here)).toEqual([false, true, false]);
    expect(snapshotRows(snaps, undefined).some((r) => r.here)).toBe(false);
  });

  it("orders ids numerically, not as text", () => {
    const many = [snap(2, "b", null), snap(10, "c", 2), snap(9, "a", null)];
    expect(snapshotRows(many, undefined).map((r) => r.info.id)).toEqual(["snap-10", "snap-9", "snap-2"]);
  });
});

describe("formatSnapshotDate", () => {
  it("writes the day and the time", () => {
    expect(formatSnapshotDate("2026-11-30T12:00:00.000Z")).toMatch(/30 Nov 2026/);
  });

  it("shows unreadable text as it is", () => {
    expect(formatSnapshotDate("yesterday")).toBe("yesterday");
  });
});
