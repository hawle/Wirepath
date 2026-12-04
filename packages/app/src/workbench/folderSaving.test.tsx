import { applyEdit, createProjectFromSample } from "@wirepath/engine";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../session/store.ts";
import { createDirectoryFolder } from "../storage/directoryFolder.ts";
import { folderStorage } from "../storage/folderStorage.ts";
import { fakeDirectory, type FakeDirectory } from "../test/fakeDirectory.ts";
import { DiskChangedDialog } from "./DiskChangedDialog.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { TopBar } from "./TopBar.tsx";
import { useAutosave } from "./useAutosave.ts";
import { useLeaveWarning } from "./useLeaveWarning.ts";

const state = () => sessionStore.getState();
let dir: FakeDirectory;
let downloads: string[];

function Harness() {
  useAutosave();
  useLeaveWarning();
  return (
    <>
      <TopBar />
      <StatusBar />
      <DiskChangedDialog />
    </>
  );
}

beforeEach(async () => {
  state().closeProject();
  dir = fakeDirectory("my-house");
  downloads = [];
  const folder = createDirectoryFolder(dir);
  const project = await createProjectFromSample(folder);
  const storage = await folderStorage(dir, folder, (_, name) => downloads.push(name));
  state().openProject(project, { storage });
});
afterEach(() => vi.restoreAllMocks());

const edit = () =>
  act(() =>
    state().commitPlan(
      applyEdit(state().plan!, { type: "setPreferences", preferences: { lengthUnit: "cm" } }),
    ),
  );
const footer = () => screen.getByRole("contentinfo", { hidden: true });
const leave = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("a folder project in the Workbench", () => {
  it("says Saved, then Saving… after an edit, then Saved again once autosave has written it", async () => {
    render(<Harness />);
    expect(footer()).toHaveTextContent("Saved");
    edit();
    expect(footer()).toHaveTextContent("Saving…");
    await waitFor(() => expect(footer()).toHaveTextContent("Saved"), { timeout: 3000 });
    expect(dir.text("plan.json")).toContain('"lengthUnit": "cm"');
  });

  it("shows its folder in the project menu, with no unsaved dot, and Download .zip without a shortcut", async () => {
    render(<Harness />);
    edit();
    expect(screen.queryByRole("img", { name: "Unsaved changes" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    expect(await screen.findByRole("menu", { name: "Project menu" })).toHaveTextContent(
      "Folder project “my-house”, saved as you work",
    );
    expect(await screen.findByRole("menuitem", { name: "Download .zip" })).toBeInTheDocument();
    expect(await screen.findByRole("menuitem", { name: "Close project" })).toBeInTheDocument();
  });

  it("downloads the .zip from the menu", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Download .zip" }));
    await waitFor(() => expect(downloads).toEqual(["sample-house.zip"]));
  });

  it("warns on leaving only while a change is not yet on disk", async () => {
    render(<Harness />);
    expect(leave()).toBe(false);
    edit();
    expect(leave()).toBe(true);
    await waitFor(() => expect(leave()).toBe(false), { timeout: 3000 });
  });

  it("saves before closing, and closes without asking when that worked", async () => {
    const confirm = vi.spyOn(window, "confirm");
    render(<Harness />);
    edit();
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Close project" }));
    await waitFor(() => expect(state().plan).toBeNull());
    expect(confirm).not.toHaveBeenCalled();
    expect(dir.text("plan.json")).toContain('"lengthUnit": "cm"');
  });

  it("asks before closing when the save failed, and keeps the project on No", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<Harness />);
    dir.failWrites = new DOMException("denied", "NotAllowedError");
    edit();
    await userEvent.click(screen.getByRole("button", { name: /Sample house/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Close project" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringContaining("not saved")));
    expect(state().plan).not.toBeNull();
  });
});

describe("when a save fails", () => {
  it("shows Not saved with the reason, Retry and Download .zip; Retry saves", async () => {
    render(<Harness />);
    dir.permission = "prompt";
    dir.failWrites = new DOMException("denied", "NotAllowedError");
    edit();
    await waitFor(() => expect(footer()).toHaveTextContent("Not saved: Wirepath no longer has access"), {
      timeout: 3000,
    });
    dir.failWrites = null;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(footer()).toHaveTextContent("Saved"));
    expect(dir.requests).toBe(1);
    expect(dir.text("plan.json")).toContain('"lengthUnit": "cm"');
  });

  it("offers Download .zip, which carries the unsaved Plan", async () => {
    render(<Harness />);
    dir.failWrites = new DOMException("denied", "NotAllowedError");
    edit();
    await waitFor(() => expect(footer()).toHaveTextContent("Not saved"), { timeout: 3000 });
    await userEvent.click(within(footer()).getByRole("button", { name: "Download .zip" }));
    await waitFor(() => expect(downloads).toEqual(["sample-house.zip"]));
    expect(state().plan!.preferences.lengthUnit).toBe("cm");
  });
});

describe("when plan.json changed on disk", () => {
  it("asks Reload from disk or Keep mine, and Keep mine saves over it", async () => {
    render(<Harness />);
    dir.edit("plan.json", dir.text("plan.json")!.replace('"lengthUnit": "mm"', '"lengthUnit": "m"'));
    edit();
    const dialog = await screen.findByRole(
      "alertdialog",
      { name: "plan.json changed on disk" },
      { timeout: 3000 },
    );
    expect(footer()).toHaveTextContent("Not saved: plan.json changed on disk");
    expect(within(dialog).getByRole("button", { name: "Reload from disk" })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Keep mine (overwrite)" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(dir.text("plan.json")).toContain('"lengthUnit": "cm"');
  });

  it("Reload from disk takes the disk's Plan", async () => {
    render(<Harness />);
    dir.edit("plan.json", dir.text("plan.json")!.replace('"lengthUnit": "mm"', '"lengthUnit": "m"'));
    edit();
    await userEvent.click(await screen.findByRole("button", { name: "Reload from disk" }, { timeout: 3000 }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(state().plan!.preferences.lengthUnit).toBe("m");
  });
});
