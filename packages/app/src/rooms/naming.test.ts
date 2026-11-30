import { applyEdit, createMemoryFolder, createProject, type Plan } from "@wirepath/engine";
import { beforeAll, describe, expect, it } from "vitest";
import { makeRoomEdit, roomTypeEdit } from "./naming.ts";

/** One Level with three closed rooms side by side, none made yet. */
let traced: Plan;
beforeAll(async () => {
  const project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  const p = (x: number, y: number) => ({ x, y });
  traced = applyEdit(project.plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [
      { a: p(0, 0), b: p(9000, 0) },
      { a: p(9000, 0), b: p(9000, 3000) },
      { a: p(9000, 3000), b: p(0, 3000) },
      { a: p(0, 3000), b: p(0, 0) },
      { a: p(3000, 0), b: p(3000, 3000) },
      { a: p(6000, 0), b: p(6000, 3000) },
    ],
  });
});

const names = (plan: Plan) => plan.spaces.filter((s) => s.kind === "room").map((s) => s.name);
const make = (plan: Plan, x: number) => applyEdit(plan, makeRoomEdit(plan, "level-1", { x, y: 1500 }));
const retype = (plan: Plan, spaceId: string, roomType: Plan["spaces"][number]["roomType"]) =>
  applyEdit(plan, roomTypeEdit(plan, spaceId, roomType)!);

describe("suggested room names", () => {
  it("names a new room after its type, Other", () => {
    expect(names(make(traced, 1500))).toEqual(["Other"]);
  });

  it("numbers a name only when the type repeats: a second Bedroom renames the first to Bedroom 1", () => {
    let plan = retype(make(traced, 1500), "space-2", "bedroom");
    expect(names(plan)).toEqual(["Bedroom"]);

    plan = retype(make(plan, 4500), "space-3", "bedroom");
    expect(names(plan)).toEqual(["Bedroom 1", "Bedroom 2"]);

    plan = retype(make(plan, 7500), "space-4", "bedroom");
    expect(names(plan)).toEqual(["Bedroom 1", "Bedroom 2", "Bedroom 3"]);
  });

  it("never issues a number twice: after Bedroom 3 is gone, the next is Bedroom 4", () => {
    let plan = retype(make(traced, 1500), "space-2", "bedroom");
    plan = retype(make(plan, 4500), "space-3", "bedroom");
    plan = retype(make(plan, 7500), "space-4", "bedroom");
    plan = retype(plan, "space-4", "kitchen");
    expect(names(plan)).toEqual(["Bedroom 1", "Bedroom 2", "Kitchen"]);

    plan = retype(plan, "space-4", "bedroom");
    expect(names(plan)).toEqual(["Bedroom 1", "Bedroom 2", "Bedroom 4"]);
  });

  it("never renames a name the user typed, neither on a type change nor when the type repeats", () => {
    let plan = retype(make(traced, 1500), "space-2", "bedroom");
    plan = applyEdit(plan, {
      type: "setRoomTypeAndName",
      spaceId: "space-2",
      roomType: "bedroom",
      name: "Master",
    });
    plan = retype(plan, "space-2", "office");
    expect(plan.spaces.find((s) => s.id === "space-2")).toMatchObject({ roomType: "office", name: "Master" });

    plan = retype(plan, "space-2", "bedroom");
    plan = retype(make(plan, 4500), "space-3", "bedroom");
    expect(names(plan)).toEqual(["Master", "Bedroom 2"]);
  });

  it("changes nothing when the type stays the same", () => {
    const plan = make(traced, 1500);
    expect(roomTypeEdit(plan, "space-2", "other")).toBeNull();
  });
});
