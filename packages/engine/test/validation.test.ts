import { describe, expect, it } from "vitest";
import { createMemoryFolder, createProject, openProject, type Folder } from "../src/index.ts";
import { dec, editJson, enc, planErrors, region, square } from "./helpers.ts";

/** A valid plan.json with one of each referencing object, handed to `break_` to damage. */
async function folderWith(break_: (plan: any) => void): Promise<Folder> {
  const folder = createMemoryFolder();
  await createProject(folder, { name: "House" });
  const plan = JSON.parse(dec.decode((await folder.read("plan.json"))!));
  Object.assign(plan, {
    levels: [
      {
        id: "level-1",
        name: "Ground",
        elevationMm: 0,
        ceilingHeightMm: 2700,
        roof: { kind: "gable", pitchDegrees: 30, kneeWallMm: 300, eaveWallFaceIds: ["wall-face-1"] },
        atticCablePlaneMm: 2950,
      },
    ],
    spaces: [
      {
        id: "space-1",
        levelId: "level-1",
        kind: "room",
        roomType: "kitchen",
        name: "K",
        polygon: region(0, 0, 4000),
      },
      { id: "space-2", levelId: "level-1", kind: "outdoor", roomType: "outdoor", name: "Outdoor" },
    ],
    wallFaces: [
      {
        id: "wall-face-1",
        levelId: "level-1",
        a: { x: 0, y: 0 },
        b: { x: 0, y: 4000 },
      },
    ],
    roomDividers: [
      {
        id: "room-divider-1",
        levelId: "level-1",
        polyline: [
          { x: 0, y: 0 },
          { x: 0, y: 4000 },
        ],
      },
    ],
    openings: [
      {
        id: "opening-1",
        wallFaceId: "wall-face-1",
        type: "door-90",
        kind: "door",
        offsetMm: 0,
        widthMm: 900,
        heightMm: 2100,
        sillMm: 0,
        hinge: "left",
        swing: "face",
      },
    ],
    atticAreas: [{ id: "attic-area-1", levelId: "level-1", kind: "avoid", polygon: square(0, 0, 1000) }],
    devices: [
      {
        id: "device-1",
        type: "socket",
        spaceId: "space-1",
        mount: "wall",
        wallFaceId: "wall-face-1",
        offsetMm: 0,
        heightMm: 300,
      },
    ],
    circuits: [
      {
        id: "circuit-1",
        label: "D1",
        breaker: { curve: "B", ratingA: 16, poles: 1 },
        deviceIds: [],
        pinnedDeviceIds: [],
        starWiring: false,
      },
    ],
    cables: [
      {
        id: "cable:circuit-1:direct:device-1:device-1:1",
        type: "nym-j-3x1.5",
        circuitId: "circuit-1",
        kind: "direct",
        from: "device-1",
        to: "device-1",
      },
    ],
    waypoints: [
      {
        id: "waypoint-1",
        cableId: "cable:circuit-1:direct:device-1:device-1:1",
        position: { x: 0, y: 0, z: 0 },
      },
    ],
    dismissedCrossings: [{ id: "crossing-1", atticAreaId: "attic-area-1" }],
  });
  break_(plan);
  await folder.write("plan.json", enc.encode(JSON.stringify(plan)));
  return folder;
}

const refusal = (folder: Folder) => planErrors(openProject(folder));

describe("validation on open", () => {
  it("opens a plan whose references all resolve", async () => {
    await expect(openProject(await folderWith(() => {}))).resolves.toBeDefined();
  });

  it("refuses a dangling Device space reference with its JSON path", async () => {
    const folder = await folderWith((p) => {
      p.devices.push({ ...p.devices[0], id: "device-2" });
      p.devices[1].spaceId = "space-40";
    });
    expect(await refusal(folder)).toEqual(["devices[1].spaceId: space-40 does not exist"]);
  });

  it("checks every reference the schema holds", async () => {
    const folder = await folderWith((p) => {
      p.levels[0].roof.eaveWallFaceIds = ["wall-face-1", "wall-face-9"];
      p.spaces[0].levelId = "level-9";
      p.wallFaces[0].levelId = "level-9";
      p.roomDividers[0].levelId = "level-9";
      p.atticAreas[0].levelId = "level-9";
      p.openings[0].wallFaceId = "wall-face-9";
      p.openings[0].type = "trapdoor";
      p.devices[0].type = "teleporter";
      p.devices[0].wallFaceId = "wall-face-9";
      p.dismissedCrossings[0].atticAreaId = "attic-area-9";
      p.waypoints[0].cableId = "cable:nowhere";
    });
    expect(await refusal(folder)).toEqual([
      "levels[0].roof.eaveWallFaceIds[1]: wall-face-9 does not exist",
      "spaces[0].levelId: level-9 does not exist",
      "wallFaces[0].levelId: level-9 does not exist",
      "roomDividers[0].levelId: level-9 does not exist",
      "openings[0].wallFaceId: wall-face-9 does not exist",
      "openings[0].type: trapdoor does not exist",
      "atticAreas[0].levelId: level-9 does not exist",
      "devices[0].type: teleporter does not exist",
      "devices[0].wallFaceId: wall-face-9 does not exist",
      "dismissedCrossings[0].atticAreaId: attic-area-9 does not exist",
      "waypoints[0].cableId: cable:nowhere does not exist",
    ]);
  });

  it("refuses a Waypoint whose Cable does not exist", async () => {
    const folder = await folderWith((p) => {
      p.waypoints[0].cableId = "cable:nowhere";
    });
    expect(await refusal(folder)).toEqual(["waypoints[0].cableId: cable:nowhere does not exist"]);
  });

  it("reports every shape error, not just the first, and skips reference checks", async () => {
    const folder = await folderWith((p) => {
      p.devices[0].spaceId = "space-40";
      p.spaces[0].roomType = "dungeon";
      p.devices[0].offsetMm = 1.5;
      p.supply.phases = 2;
    });
    const errors = await refusal(folder);
    expect(errors.map((e) => e.split(":")[0]).sort()).toEqual([
      "devices[0].offsetMm",
      "spaces[0].roomType",
      "supply.phases",
    ]);
  });

  it("refuses a hinged Opening without a swing", async () => {
    const folder = await folderWith((p) => {
      delete p.openings[0].swing;
    });
    expect((await refusal(folder)).map((e) => e.split(":")[0])).toEqual(["openings[0].swing"]);
  });

  it("refuses a Level without an Outdoor Space, so the Outdoor Space cannot be deleted", async () => {
    const folder = await folderWith((p) => {
      p.spaces = p.spaces.filter((s: { kind: string }) => s.kind !== "outdoor");
    });
    expect(await refusal(folder)).toEqual(["levels[0]: level-1 has no Outdoor Space"]);
  });

  it("refuses a Level with two Outdoor Spaces", async () => {
    const folder = await folderWith((p) => {
      p.spaces.push({ ...p.spaces[1], id: "space-3", name: "Garden" });
    });
    expect(await refusal(folder)).toEqual(["levels[0]: level-1 has 2 Outdoor Spaces (space-2, space-3)"]);
  });

  it("refuses a Snapshot whose plan has a dangling reference", async () => {
    const folder = createMemoryFolder();
    const project = await createProject(folder, { name: "House" });
    await project.createSnapshot("good");
    const path = (await folder.list("snapshots/"))[0]!;
    await editJson(folder, path, (snap) => {
      snap.plan.spaces = [
        {
          id: "space-1",
          levelId: "level-7",
          kind: "room",
          roomType: "kitchen",
          name: "K",
          polygon: region(0, 0, 4000),
        },
      ];
    });
    expect(await planErrors(project.restoreSnapshot("snap-1"))).toEqual([
      "spaces[0].levelId: level-7 does not exist",
    ]);
  });
});
