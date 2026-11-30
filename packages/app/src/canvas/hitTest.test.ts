import { applyEdit, createMemoryFolder, createProject, type Plan } from "@wirepath/engine";
import { beforeAll, describe, expect, it } from "vitest";
import { cornerAt, faceAt, hitAt } from "./hitTest.ts";

const faces = [
  { id: "wall-face-1", levelId: "level-1", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
  { id: "wall-face-2", levelId: "level-1", a: { x: 0, y: 200 }, b: { x: 4000, y: 200 } },
  { id: "wall-face-3", levelId: "level-2", a: { x: 0, y: 50 }, b: { x: 4000, y: 50 } },
];

describe("hit-testing Wall faces", () => {
  it("finds the nearest face of the Level within the radius", () => {
    expect(faceAt(faces, "level-1", { x: 2000, y: 60 }, 80)).toBe("wall-face-1");
    expect(faceAt(faces, "level-1", { x: 2000, y: 150 }, 80)).toBe("wall-face-2");
  });

  it("finds nothing beyond the radius or past a face's ends", () => {
    expect(faceAt(faces, "level-1", { x: 2000, y: 100 }, 80)).toBeNull();
    expect(faceAt(faces, "level-1", { x: 4200, y: 0 }, 80)).toBeNull();
  });
});

describe("hit-testing corners", () => {
  it("finds the nearest face end of the Level within the radius", () => {
    expect(cornerAt(faces, "level-1", { x: 3960, y: 30 }, 60)).toEqual({ x: 4000, y: 0 });
    expect(cornerAt(faces, "level-1", { x: 3960, y: 170 }, 60)).toEqual({ x: 4000, y: 200 });
  });

  it("finds nothing beyond the radius or on another Level", () => {
    expect(cornerAt(faces, "level-1", { x: 3900, y: 0 }, 60)).toBeNull();
    expect(cornerAt(faces, "level-2", { x: 4000, y: 200 }, 60)).toBeNull();
  });
});

/**
 * A 200 mm Wall (faces at y = 0 and y = 200) along the top of a room from y = 200 to 3000, split
 * by a Room divider at x = 2000.
 */
let plan: Plan;
beforeAll(async () => {
  const project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  const traced = applyEdit(project.plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: faces.slice(0, 2).map(({ a, b }) => ({ a, b })),
  });
  plan = {
    ...traced,
    roomDividers: [
      {
        id: "room-divider-1",
        levelId: "level-1",
        polyline: [
          { x: 2000, y: 200 },
          { x: 2000, y: 3000 },
        ],
      },
    ],
    spaces: [
      ...traced.spaces,
      {
        id: "space-2",
        levelId: "level-1",
        kind: "room",
        roomType: "living",
        name: "Living",
        polygon: {
          outline: [
            { x: 0, y: 200 },
            { x: 4000, y: 200 },
            { x: 4000, y: 3000 },
            { x: 0, y: 3000 },
          ],
          holes: [],
        },
      },
    ],
  };
});

describe("what a click selects", () => {
  const at = (x: number, y: number) => hitAt(plan, "level-1", { x, y }, 60);

  it("picks a divider before the room it is in", () => {
    expect(at(2030, 1500)).toEqual({ kind: "divider", id: "room-divider-1" });
  });

  it("picks a face before the Wall band and the room beside it", () => {
    expect(at(1000, 30)).toEqual({ kind: "face", id: "wall-face-1" });
    expect(at(1000, 230)).toEqual({ kind: "face", id: "wall-face-2" });
  });

  it("picks the Wall band between its faces", () => {
    expect(at(1000, 100)).toEqual({ kind: "wall", id: plan.walls[0]!.id });
  });

  it("picks the room inside its outline", () => {
    expect(at(1000, 1500)).toEqual({ kind: "space", id: "space-2" });
    expect(hitAt(plan, "level-2", { x: 1000, y: 1500 }, 60)).toBeNull();
  });

  it("picks the Outdoor area last: outside the closed building, and not on a Level without one", () => {
    const outdoor = plan.spaces.find((s) => s.kind === "outdoor" && s.levelId === "level-1")!;
    expect(at(1000, 5000)).toEqual({ kind: "space", id: outdoor.id });
    expect(at(-3000, 1500)).toEqual({ kind: "space", id: outdoor.id });
    expect(hitAt(plan, "level-2", { x: 1000, y: 5000 }, 60)).toBeNull();
  });
});
