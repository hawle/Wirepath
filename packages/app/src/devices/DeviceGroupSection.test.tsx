import { applyEdit, createMemoryFolder, createProject, type Edit, type Plan } from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { Inspector } from "../workbench/Inspector.tsx";
import { memberEditor } from "./memberEditor.ts";

/** A 4000 x 3000 Kitchen; wall-face-1 is its top. */
let room: Plan;
beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  let p = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  p = applyEdit(p, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [
      { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
      { a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 } },
      { a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 } },
      { a: { x: 0, y: 3000 }, b: { x: 0, y: 0 } },
    ],
  });
  room = applyEdit(p, { type: "addRoom", levelId: "level-1", point: { x: 2000, y: 1500 }, name: "Kitchen" });
});

const add = (deviceType: string, extra: object = {}): Edit =>
  ({
    type: "addDevice",
    deviceType,
    mount: "wall",
    wallFaceId: "wall-face-1",
    offsetMm: 1000,
    ...extra,
  }) as Edit;

/** A socket (device-1, 300 mm) with a switch above it (device-2, 1050 mm): a Vertical group. */
const vertical = () =>
  [add("socket", { heightMm: 300 }), add("switch", { groupWith: "device-1" })].reduce(applyEdit, room);

function open(plan: Plan) {
  const state = sessionStore.getState();
  state.closeProject();
  state.openProject({ plan } as never);
  act(() => sessionStore.getState().select([{ kind: "device", id: "device-1" }]));
  return render(<Inspector />);
}
const plan = () => sessionStore.getState().plan!;
const spots = () =>
  plan().devices.map((d) => (d.mount === "ceiling" ? [] : [d.id, d.type, d.offsetMm, d.heightMm]));

beforeEach(() => sessionStore.getState().closeProject());

describe("the Device group section", () => {
  it("shows when one member is clicked: the whole group, its alignment and its members", () => {
    open(vertical());
    const section = screen.getByRole("region", { name: "Device group" });
    expect(within(section).getByRole("button", { name: "Vertical" })).toHaveAttribute("aria-pressed", "true");
    expect(within(section).getAllByRole("listitem")).toHaveLength(2);
    expect(within(section).getByRole("combobox", { name: "Member 1 type" })).toHaveValue("socket");
    expect(within(section).getByRole("combobox", { name: "Member 2 type" })).toHaveValue("switch");
  });

  it("Vertical: a member's height moves only that member; an overlapping height is refused", async () => {
    open(vertical());
    const height = screen.getByRole("textbox", { name: "Member 2 height" });
    await userEvent.clear(height);
    await userEvent.type(height, "900{Enter}");
    expect(spots()).toEqual([
      ["device-1", "socket", 1000, 300],
      ["device-2", "switch", 1000, 900],
    ]);
    await userEvent.clear(height);
    await userEvent.type(height, "320{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent(
      /^That height hits another device of this Device group\.$/,
    );
    expect(spots()[1]).toEqual(["device-2", "switch", 1000, 900]);
  });

  it("the Alignment switch lays the members side by side, in one undo step", async () => {
    open(vertical());
    await userEvent.click(screen.getByRole("button", { name: "Horizontal" }));
    expect(spots()).toEqual([
      ["device-1", "socket", 1000, 300],
      ["device-2", "switch", 1071, 300],
    ]);
    expect(screen.getByRole("textbox", { name: "Group height" })).toHaveValue("300 mm");
    act(() => sessionStore.getState().undo());
    expect(spots()[1]).toEqual(["device-2", "switch", 1000, 1050]);
  });

  it("a refused Alignment says why in the catalog's words, and changes nothing", async () => {
    // A 4-gang socket and a 2-gang switch side by side would take 6 positions.
    const wide = [
      { deviceId: "device-1", gangs: 4 },
      { deviceId: "device-2", gangs: 2 },
    ].reduce(
      (p, { deviceId, gangs }) =>
        applyEdit(p, { type: "updateDevice", deviceId, changes: { overrides: { gangs } } }),
      vertical(),
    );
    open(wide);
    await userEvent.click(screen.getByRole("button", { name: "Horizontal" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /^A frame holds 5 positions at most, one per box of each member\.$/,
    );
    expect(plan()).toBe(wide);
  });

  it("Horizontal: the group height moves every member", async () => {
    open(vertical());
    await userEvent.click(screen.getByRole("button", { name: "Horizontal" }));
    const height = screen.getByRole("textbox", { name: "Group height" });
    await userEvent.clear(height);
    await userEvent.type(height, "1200{Enter}");
    expect(plan().devices.map((d) => d.mount !== "ceiling" && d.heightMm)).toEqual([1200, 1200]);
  });

  it("has no gangs field: a member's gangs change in its own editor, only on that device", async () => {
    open(vertical());
    const section = screen.getByRole("region", { name: "Device group" });
    expect(within(section).queryAllByRole("textbox", { name: /gangs/i })).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Edit Member 2" }));
    const editor = screen.getByRole("region", { name: "Device" });
    const gangs = within(editor).getByRole("textbox", { name: "Gangs" });
    await userEvent.clear(gangs);
    await userEvent.type(gangs, "2{Enter}");
    expect(plan().devices[1]).toMatchObject({ gangs: 2 });
    expect(plan().devices[0]).not.toHaveProperty("gangs");
  });

  it("changing a member's type changes only that device", async () => {
    open(vertical());
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Member 2 type" }), "socket");
    expect(plan().devices.map((d) => d.type)).toEqual(["socket", "socket"]);
  });

  it("deletes one member, in one undo step: the others keep their group and their spots", async () => {
    open(applyEdit(vertical(), add("light-wall", { groupWith: "device-1" })));
    const before = spots();
    await userEvent.click(screen.getByRole("button", { name: "Delete Member 2" }));
    expect(plan().devices.map((d) => d.id)).toEqual(["device-1", "device-3"]);
    expect(plan().deviceGroups).toEqual([expect.objectContaining({ deviceIds: ["device-1", "device-3"] })]);
    expect(spots()).toEqual([before[0], before[2]]);
    expect(
      within(screen.getByRole("region", { name: "Device group" })).getAllByRole("listitem"),
    ).toHaveLength(2);
    act(() => sessionStore.getState().undo());
    expect(plan().devices).toHaveLength(3);
    expect(plan().deviceGroups[0]!.deviceIds).toHaveLength(3);
  });

  it("deleting a member of two dissolves the group: the device left is a plain device where it stands", async () => {
    open(vertical());
    const before = spots();
    await userEvent.click(screen.getByRole("button", { name: "Delete Member 1" }));
    expect(plan().deviceGroups).toEqual([]);
    expect(spots()).toEqual([before[1]]);
    expect(screen.queryByRole("region", { name: "Device group" })).toBeNull();
  });

  it("a member's Edit opens that device's own editor; Back returns to the group", async () => {
    open(vertical());
    await userEvent.click(screen.getByRole("button", { name: "Edit Member 2" }));
    const editor = screen.getByRole("region", { name: "Device" });
    expect(screen.queryByRole("region", { name: "Device group" })).toBeNull();
    await userEvent.click(within(editor).getByRole("checkbox", { name: "Continuous load" }));
    expect(plan().devices.find((d) => d.id === "device-2")).toMatchObject({ continuous: true });
    expect(plan().devices.find((d) => d.id === "device-1")).not.toHaveProperty("continuous");
    expect(sessionStore.getState().selection).toHaveLength(2);
    await userEvent.click(within(editor).getByRole("button", { name: "Back to the group" }));
    expect(screen.getByRole("region", { name: "Device group" })).toBeInTheDocument();
  });

  it("shows the member's editor the plan opens (a click on its icon), and Back returns to the group", async () => {
    open(vertical());
    act(() => memberEditor.getState().open({ groupId: "device-group-1", deviceId: "device-1" }));
    const editor = screen.getByRole("region", { name: "Device" });
    expect(within(editor).getByRole("heading", { level: 2 })).toHaveTextContent("Socket");
    act(() => memberEditor.getState().open({ groupId: "device-group-1", deviceId: "device-2" }));
    expect(
      within(screen.getByRole("region", { name: "Device" })).getByRole("heading", { level: 2 }),
    ).toHaveTextContent("Switch");
    await userEvent.click(screen.getByRole("button", { name: "Back to the group" }));
    expect(screen.getByRole("region", { name: "Device group" })).toBeInTheDocument();
    expect(memberEditor.getState().editing).toBeNull();
  });

  it("a member's editor closes when another group is selected: back on the first, its group shows", async () => {
    const two = [
      add("socket", { offsetMm: 3000 }),
      add("socket", { offsetMm: 3000, groupWith: "device-3" }),
    ].reduce(applyEdit, vertical());
    open(two);
    await userEvent.click(screen.getByRole("button", { name: "Edit Member 2" }));
    expect(screen.getByRole("region", { name: "Device" })).toBeInTheDocument();
    act(() => sessionStore.getState().select([{ kind: "device", id: "device-3" }]));
    expect(screen.getByRole("region", { name: "Device group" })).toBeInTheDocument();
    act(() => sessionStore.getState().select([{ kind: "device", id: "device-1" }]));
    expect(screen.getByRole("region", { name: "Device group" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Device" })).toBeNull();
  });

  it("Ungroup leaves every device in place, in one undo step", async () => {
    open(vertical());
    const before = spots();
    await userEvent.click(screen.getByRole("button", { name: "Ungroup" }));
    expect(plan().deviceGroups).toEqual([]);
    expect(spots()).toEqual(before);
    act(() => sessionStore.getState().undo());
    expect(plan().deviceGroups).toHaveLength(1);
  });
});
