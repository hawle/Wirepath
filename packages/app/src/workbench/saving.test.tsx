import { applyEdit, createProjectFromSample } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { sessionStore } from "../session/store.ts";
import { zipStorage } from "../storage/mode.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { Notice } from "./Notice.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { TopBar } from "./TopBar.tsx";
import { useLeaveWarning } from "./useLeaveWarning.ts";

const state = () => sessionStore.getState();
let downloads: string[];

function Harness() {
  useGlobalKeys();
  useLeaveWarning();
  return (
    <>
      <TopBar />
      <Notice />
      <StatusBar />
      <input aria-label="field" />
    </>
  );
}

beforeEach(async () => {
  state().closeProject();
  downloads = [];
  const folder = createZipFolder();
  const project = await createProjectFromSample(folder);
  state().openProject(project, { storage: zipStorage(folder, (_, name) => downloads.push(name)) });
});
afterEach(() => vi.restoreAllMocks());

const edit = () =>
  act(() =>
    state().commitPlan(
      applyEdit(state().plan!, { type: "setPreferences", preferences: { lengthUnit: "cm" } }),
    ),
  );
const unsavedDot = () => screen.queryByRole("img", { name: "Unsaved changes" });
const leave = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("the project menu in zip mode", () => {
  it("names the project, its zip mode, and has no unsaved dot until the plan changes", async () => {
    render(<Harness />);
    expect(unsavedDot()).toBeNull();
    edit();
    expect(unsavedDot()).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    expect(await screen.findByRole("menu", { name: "Project menu" })).toHaveTextContent(
      "Zip project, kept in this tab",
    );
  });

  it("downloads the .zip from the menu, and the dot clears", async () => {
    render(<Harness />);
    edit();
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /^Download \.zip/ }));
    expect(downloads).toEqual(["sample-house.zip"]);
    await vi.waitFor(() => expect(unsavedDot()).toBeNull());
  });

  it("downloads with Ctrl+S, even while typing in a field, and keeps the browser's own save away", async () => {
    render(<Harness />);
    edit();
    const field = screen.getByLabelText("field");
    field.focus();
    const notPrevented = fireEvent.keyDown(field, { key: "s", ctrlKey: true });
    expect(notPrevented).toBe(false);
    await vi.waitFor(() => expect(downloads).toEqual(["sample-house.zip"]));
  });

  it("closes a saved project without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Close project" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(state().plan).toBeNull();
  });

  it("asks before closing a project with unsaved changes, and keeps it on No", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<Harness />);
    edit();
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Close project" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("have not downloaded"));
    expect(state().plan).not.toBeNull();

    confirm.mockReturnValue(true);
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Close project" }));
    expect(state().plan).toBeNull();
  });
});

describe("the leave warning", () => {
  it("fires only while there are unsaved changes", async () => {
    render(<Harness />);
    expect(leave()).toBe(false);
    edit();
    expect(leave()).toBe(true);
    await act(() => state().saveProject());
    expect(leave()).toBe(false);
  });
});

describe("notices and save errors", () => {
  it("shows the upgrade notice until it is dismissed", async () => {
    const folder = createZipFolder();
    const project = await createProjectFromSample(folder);
    act(() => state().openProject(project, { storage: zipStorage(folder), notice: "notice.upgraded" }));
    render(<Harness />);
    expect(screen.getByRole("status")).toHaveTextContent("Upgraded. The original is kept as a Snapshot.");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("says in the status bar why a save failed", async () => {
    const folder = createZipFolder();
    const project = await createProjectFromSample(folder);
    act(() =>
      state().openProject(project, {
        storage: {
          kind: "zip",
          flush: async () => {
            throw new Error("disk full");
          },
        },
      }),
    );
    render(<Harness />);
    await act(() => state().saveProject());
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Not saved: disk full");
  });
});
