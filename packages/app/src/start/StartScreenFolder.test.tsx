import { createProjectFromSample } from "@wirepath/engine";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../session/store.ts";
import { createDirectoryFolder } from "../storage/directoryFolder.ts";
import type { RecentProject, RecentStore } from "../storage/recentProject.ts";
import { fakeDirectory, type FakeDirectory } from "../test/fakeDirectory.ts";
import { resetView3d, view3dStore } from "../view3d/view3dStore.ts";
import { StartScreen } from "./StartScreen.tsx";

const state = () => sessionStore.getState();
const win = window as unknown as { showDirectoryPicker?: unknown };

function memoryRecent(initial?: RecentProject): RecentStore & { saved: RecentProject | undefined } {
  const store = {
    saved: initial,
    load: async () => store.saved,
    save: async (r: RecentProject) => void (store.saved = r),
    clear: async () => void (store.saved = undefined),
  };
  return store;
}

/** The picker answers with this directory. */
const picks = (dir: FakeDirectory | "cancel") =>
  (win.showDirectoryPicker = vi.fn(async () => {
    if (dir === "cancel") throw new DOMException("cancelled", "AbortError");
    return dir;
  }));

beforeEach(() => {
  resetView3d();
  state().closeProject();
});
afterEach(() => delete win.showDirectoryPicker);

describe("the start screen without File System Access", () => {
  it("offers no folder buttons and no recent project", async () => {
    render(<StartScreen recent={memoryRecent({ handle: fakeDirectory(), projectName: "x" })} />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    expect(await screen.findByRole("menuitem", { name: "Empty" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /in a folder/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Open project" }));
    expect(await screen.findByRole("menuitem", { name: "Open .zip" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Open folder/ })).toBeNull();
    expect(screen.queryByText("Recent project")).toBeNull();
  });
});

describe("the start screen with File System Access", () => {
  it("opens a picked folder as a folder project and remembers it as the recent project", async () => {
    const dir = fakeDirectory("my-house");
    await createProjectFromSample(createDirectoryFolder(dir));
    picks(dir);
    const recent = memoryRecent();
    render(<StartScreen recent={recent} />);
    await userEvent.click(screen.getByRole("button", { name: "Open project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Open folder" }));
    await waitFor(() => expect(state().plan).not.toBeNull());
    expect(state().plan!.name).toBe("Sample house");
    expect(state().storage?.kind).toBe("folder");
    expect(recent.saved).toMatchObject({ projectName: "Sample house", handle: dir });
  });

  it("does nothing when the picker is cancelled", async () => {
    picks("cancel");
    render(<StartScreen recent={memoryRecent()} />);
    await userEvent.click(screen.getByRole("button", { name: "Open project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Open folder" }));
    expect(state().plan).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the error page for a folder whose plan.json is invalid", async () => {
    const dir = fakeDirectory("broken");
    dir.edit("plan.json", JSON.stringify({ schemaVersion: 99 }));
    picks(dir);
    render(<StartScreen recent={memoryRecent()} />);
    await userEvent.click(screen.getByRole("button", { name: "Open project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Open folder" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("newer Wirepath");
    await userEvent.click(screen.getByRole("button", { name: "Back to start" }));
    expect(screen.getByRole("button", { name: "New project" })).toBeInTheDocument();
  });

  it("says so when the folder holds no project", async () => {
    picks(fakeDirectory("empty"));
    render(<StartScreen recent={memoryRecent()} />);
    await userEvent.click(screen.getByRole("button", { name: "Open project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Open folder" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("plan.json not found");
  });

  it("creates a new project in an empty folder, written to disk at once", async () => {
    const dir = fakeDirectory("new-house");
    picks(dir);
    const recent = memoryRecent();
    render(<StartScreen recent={recent} />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /New project in a folder/ }));
    await waitFor(() => expect(state().plan).not.toBeNull());
    expect(state().storage?.kind).toBe("folder");
    expect(dir.text("plan.json")).toContain("Untitled project");
    expect(recent.saved?.handle).toBe(dir);
    expect(view3dStore.getState()).toMatchObject({ show2d: true, show3d: false });
  });

  it("creates the sample house in a folder", async () => {
    const dir = fakeDirectory("sample");
    picks(dir);
    render(<StartScreen recent={memoryRecent()} />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Sample house in a folder/ }));
    await waitFor(() => expect(state().plan?.name).toBe("Sample house"));
    expect(dir.paths()).toContain("plan.json");
  });

  it("refuses a folder that already has files, and writes nothing", async () => {
    const dir = fakeDirectory("busy");
    dir.edit("notes.txt", "mine");
    picks(dir);
    render(<StartScreen recent={memoryRecent()} />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /New project in a folder/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already has files");
    expect(state().plan).toBeNull();
    expect(dir.paths()).toEqual(["notes.txt"]);
  });

  it("ignores hidden files such as .DS_Store when checking the folder is empty", async () => {
    const dir = fakeDirectory("mac");
    dir.edit(".DS_Store", "x");
    picks(dir);
    render(<StartScreen recent={memoryRecent()} />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /New project in a folder/ }));
    await waitFor(() => expect(state().plan).not.toBeNull());
  });
});

describe("the recent project", () => {
  it("reopens in one click, asking for folder access again", async () => {
    const dir = fakeDirectory("my-house");
    await createProjectFromSample(createDirectoryFolder(dir));
    dir.permission = "prompt";
    picks(dir);
    render(<StartScreen recent={memoryRecent({ handle: dir, projectName: "Sample house" })} />);
    await userEvent.click(await screen.findByRole("button", { name: "Reopen Sample house" }));
    await waitFor(() => expect(state().plan).not.toBeNull());
    expect(dir.requests).toBe(1);
    expect(state().storage?.kind).toBe("folder");
  });

  it("stays on the start screen with the reason when access is refused", async () => {
    const dir = fakeDirectory("my-house");
    await createProjectFromSample(createDirectoryFolder(dir));
    dir.permission = "denied";
    picks(dir);
    render(<StartScreen recent={memoryRecent({ handle: dir, projectName: "Sample house" })} />);
    await userEvent.click(await screen.findByRole("button", { name: "Reopen Sample house" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be opened");
    expect(state().plan).toBeNull();
  });

  it("can be forgotten", async () => {
    const recent = memoryRecent({ handle: fakeDirectory(), projectName: "Sample house" });
    picks(fakeDirectory());
    render(<StartScreen recent={recent} />);
    await userEvent.click(await screen.findByRole("button", { name: "Forget" }));
    expect(screen.queryByText("Recent project")).toBeNull();
    expect(recent.saved).toBeUndefined();
  });
});
