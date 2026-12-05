import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { RoomSection } from "./RoomSection.tsx";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
const roomId = () => state().plan!.spaces.find((s) => s.kind === "room")!.id;
const room = () => state().plan!.spaces.find((s) => s.id === roomId())!;
beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
});

describe("a room's Wall zones", () => {
  it("follows the project default until the room overrides it, and goes back", async () => {
    render(<RoomSection spaceId={roomId()} />);
    const select = screen.getByRole("combobox", { name: "Wall zones" });
    expect(select).toHaveValue("");
    expect(
      screen.getByRole("option", { name: "Project default (Vertical and upper zone)" }),
    ).toBeInTheDocument();

    await userEvent.selectOptions(select, "vertical");
    expect(room()).toMatchObject({ wallZoneMode: "vertical" });
    expect(select).toHaveValue("vertical");

    await userEvent.selectOptions(select, "");
    expect(room()).not.toHaveProperty("wallZoneMode");
  });

  it("is one undo step", async () => {
    render(<RoomSection spaceId={roomId()} />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Wall zones" }), "vertical+lower");
    state().undo();
    expect(room()).not.toHaveProperty("wallZoneMode");
  });
});
