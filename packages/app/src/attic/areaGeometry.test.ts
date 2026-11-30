import type { AtticArea } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import {
  areaM2,
  centroid,
  hitArea,
  rectangle,
  strongestLast,
  withCornerAdded,
  withEdgeMoved,
  withoutCorner,
} from "./areaGeometry.ts";

const area = (
  id: string,
  kind: AtticArea["kind"],
  x: number,
  y: number,
  w: number,
  h: number,
): AtticArea => ({
  id,
  levelId: "level-1",
  kind,
  polygon: rectangle({ x, y }, { x: x + w, y: y + h }),
});

describe("hitArea", () => {
  const trunk = area("attic-area-1", "trunk", 0, 0, 4000, 2000);
  const chimney = area("attic-area-2", "keep-out", 1000, 500, 500, 500);

  it("finds a corner before an edge before the inside", () => {
    expect(hitArea([trunk], { x: 20, y: 30 }, 50)).toEqual({ part: "corner", areaId: trunk.id, index: 0 });
    expect(hitArea([trunk], { x: 2000, y: 20 }, 50)).toEqual({ part: "edge", areaId: trunk.id, index: 0 });
    expect(hitArea([trunk], { x: 2000, y: 1000 }, 50)).toEqual({ part: "body", areaId: trunk.id });
    expect(hitArea([trunk], { x: 9000, y: 9000 }, 50)).toBeNull();
  });

  it("names the edge by the corner it starts from", () => {
    expect(hitArea([trunk], { x: 4000, y: 1000 }, 50)).toEqual({ part: "edge", areaId: trunk.id, index: 1 });
    expect(hitArea([trunk], { x: 2000, y: 2000 }, 50)).toEqual({ part: "edge", areaId: trunk.id, index: 2 });
    expect(hitArea([trunk], { x: 0, y: 1000 }, 50)).toEqual({ part: "edge", areaId: trunk.id, index: 3 });
  });

  it("picks the strongest kind where areas overlap, whatever the order they are stored in", () => {
    expect(hitArea([chimney, trunk], { x: 1250, y: 750 }, 50)).toEqual({ part: "body", areaId: chimney.id });
    expect(hitArea([trunk, chimney], { x: 1250, y: 750 }, 50)).toEqual({ part: "body", areaId: chimney.id });
  });
});

describe("strongestLast", () => {
  it("orders keep-out over avoid over trunk, keeping the stored order within a kind", () => {
    const list = [
      area("a", "keep-out", 0, 0, 1, 1),
      area("b", "trunk", 0, 0, 1, 1),
      area("c", "avoid", 0, 0, 1, 1),
      area("d", "trunk", 0, 0, 1, 1),
    ];
    expect(strongestLast(list).map((a) => a.id)).toEqual(["b", "d", "c", "a"]);
  });
});

describe("editing a polygon", () => {
  const box = rectangle({ x: 0, y: 0 }, { x: 4000, y: 2000 });

  it("moves an edge along its normal: the edge stays parallel and keeps its length", () => {
    // Edge 0 runs along the top, left to right; its normal points up the screen (negative y) or down.
    const moved = withEdgeMoved(box, 0, 300);
    const [a, b] = [moved[0]!, moved[1]!];
    expect(a.y - b.y).toBe(0);
    expect(b.x - a.x).toBe(4000);
    expect(Math.abs(a.y)).toBe(300);
    // The other two corners stay where they were.
    expect(moved.slice(2)).toEqual(box.slice(2));
  });

  it("keeps a slanted edge parallel to itself", () => {
    const slanted = [
      { x: 0, y: 0 },
      { x: 3000, y: 1000 },
      { x: 3000, y: 3000 },
      { x: 0, y: 3000 },
    ];
    const moved = withEdgeMoved(slanted, 0, 500);
    const before = { x: 3000, y: 1000 };
    const after = { x: moved[1]!.x - moved[0]!.x, y: moved[1]!.y - moved[0]!.y };
    expect(after.x * before.y - after.y * before.x).toBeCloseTo(0, 0);
  });

  it("adds a corner on the edge nearest the point, at the point on that edge", () => {
    const added = withCornerAdded(box, 1, { x: 4300, y: 700 });
    expect(added).toHaveLength(5);
    expect(added[2]).toEqual({ x: 4000, y: 700 });
    expect(added.slice(0, 2)).toEqual(box.slice(0, 2));
    expect(added.slice(3)).toEqual(box.slice(2));
  });

  it("removes a corner", () => {
    expect(withoutCorner(box, 2)).toEqual([box[0], box[1], box[3]]);
  });
});

describe("measures", () => {
  it("gives the centroid and the area in m2", () => {
    const box = rectangle({ x: 0, y: 0 }, { x: 4000, y: 2000 });
    expect(centroid(box)).toEqual({ x: 2000, y: 1000 });
    expect(areaM2(box)).toBe(8);
  });
});
