import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { PickMenu } from "./PickMenu.tsx";
import { pickStore } from "./pickStore.ts";
import { PICK_RANK, type Pick } from "./scene/picking.ts";

const state = () => sessionStore.getState();
const pick = (kind: Pick["kind"], id: string, distance: number): Pick => ({
  kind,
  id,
  levelId: null,
  rank: PICK_RANK[kind],
  distance,
});

let device: Pick;
let wall: Pick;
let room: Pick;
beforeEach(async () => {
  state().closeProject();
  state().openProject(await createProjectFromSample(createMemoryFolder()));
  const plan = state().plan!;
  device = pick("device", plan.devices[0]!.id, 1);
  wall = pick("wall", plan.walls[0]!.id, 2);
  room = pick("room", plan.spaces.find((s) => s.kind === "room")!.id, 3);
  pickStore.getState().close();
});

const open = () => {
  render(<PickMenu within={createRef<HTMLElement>()} />);
  act(() => pickStore.getState().open({ x: 10, y: 20, picks: [device, wall, room] }));
};

describe("the 3D right-click menu", () => {
  it("lists kind · name in the order it is given", () => {
    open();
    const rows = screen.getAllByRole("menuitem").map((r) => r.textContent);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toMatch(/^Wall · \d+ mm$/);
    expect(rows[2]).toMatch(/^Room · /);
    expect(rows[0]).toMatch(/ · /);
  });

  it("highlights the row under the pointer, selects on click and closes", async () => {
    open();
    const rows = screen.getAllByRole("menuitem");
    await userEvent.hover(rows[1]!);
    expect(pickStore.getState().hover).toBe(wall);
    await userEvent.unhover(rows[1]!);
    expect(pickStore.getState().hover).toBeNull();
    await userEvent.click(rows[1]!);
    expect(state().selection).toEqual([{ kind: "wall", id: wall.id }]);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("closes on Esc without clearing the selection, and on a click elsewhere", async () => {
    state().select([{ kind: "space", id: room.id }]);
    open();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(state().selection).toHaveLength(1);
    act(() => pickStore.getState().open({ x: 0, y: 0, picks: [device] }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
