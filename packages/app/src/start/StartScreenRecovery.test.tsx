import { applyEdit, createProjectFromSample, serializePlan } from "@wirepath/engine";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../session/store.ts";
import { createDirectoryFolder } from "../storage/directoryFolder.ts";
import type { Recovery, RecoveryStore } from "../storage/recovery.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { fakeDirectory } from "../test/fakeDirectory.ts";
import { resetView3d } from "../view3d/view3dStore.ts";
import { StartScreen } from "./StartScreen.tsx";

const state = () => sessionStore.getState();
const win = window as unknown as { showDirectoryPicker?: unknown };

function memory(initial?: Recovery): RecoveryStore & { copy: Recovery | undefined } {
  const m = {
    copy: initial,
    load: async () => m.copy,
    save: async (r: Recovery) => void (m.copy = r),
    clear: async () => void (m.copy = undefined),
  };
  return m;
}
const noRecent = { load: async () => undefined, save: async () => {}, clear: async () => {} };

/** An edited zip project's recovery copy: its unit is cm. */
async function zipCopy(): Promise<Recovery> {
  const folder = createZipFolder();
  const project = await createProjectFromSample(folder);
  project.setPlan(applyEdit(project.plan, { type: "setPreferences", preferences: { lengthUnit: "cm" } }));
  await project.save();
  return { projectName: "Sample house", savedAt: Date.now(), source: { kind: "zip", zip: folder.toZip() } };
}

beforeEach(() => {
  resetView3d();
  state().closeProject();
});
afterEach(() => delete win.showDirectoryPicker);

describe("the offer to recover unsaved work", () => {
  it("shows nothing without a copy", async () => {
    render(<StartScreen recent={noRecent} recovery={memory()} />);
    expect(screen.getByRole("button", { name: "New project" })).toBeInTheDocument();
    expect(screen.queryByText("Unsaved changes")).toBeNull();
  });

  it("names the project, and Restore reopens it with the edit, still unsaved", async () => {
    const recovery = memory(await zipCopy());
    render(<StartScreen recent={noRecent} recovery={recovery} />);
    expect(await screen.findByText(/Unsaved changes in Sample house/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(state().plan).not.toBeNull());
    expect(state().plan!.preferences.lengthUnit).toBe("cm");
    expect(state().storage?.kind).toBe("zip");
    expect(state().savedPlan).toBeNull();
    expect(recovery.copy).toBeUndefined();
  });

  it("Discard deletes the copy", async () => {
    const recovery = memory(await zipCopy());
    render(<StartScreen recent={noRecent} recovery={recovery} />);
    await userEvent.click(await screen.findByRole("button", { name: "Discard" }));
    expect(screen.queryByText(/Unsaved changes in/)).toBeNull();
    expect(recovery.copy).toBeUndefined();
  });

  it("Download .zip hands over the project and removes the copy", async () => {
    const recovery = memory(await zipCopy());
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    render(<StartScreen recent={noRecent} recovery={recovery} />);
    await userEvent.click(await screen.findByRole("button", { name: "Download .zip" }));
    expect(click).toHaveBeenCalled();
    expect(recovery.copy).toBeUndefined();
    click.mockRestore();
  });

  it("offers Save to folder… only where folders are supported, and ends as a folder project with the edit", async () => {
    const recovery = memory(await zipCopy());
    const { unmount } = render(<StartScreen recent={noRecent} recovery={recovery} />);
    await screen.findByRole("button", { name: "Restore" });
    expect(screen.queryByRole("button", { name: "Save to folder…" })).toBeNull();
    unmount();

    const dir = fakeDirectory("target");
    win.showDirectoryPicker = vi.fn(async () => dir);
    render(<StartScreen recent={noRecent} recovery={recovery} />);
    await userEvent.click(await screen.findByRole("button", { name: "Save to folder…" }));
    await waitFor(() => expect(state().storage?.kind).toBe("folder"));
    expect(state().plan!.preferences.lengthUnit).toBe("cm");
    expect(dir.text("plan.json")).toContain('"lengthUnit": "cm"');
    expect(recovery.copy).toBeUndefined();
  });

  it("keeps the copy and says so when the picked folder is not empty", async () => {
    const recovery = memory(await zipCopy());
    const dir = fakeDirectory("busy");
    dir.edit("notes.txt", "mine");
    win.showDirectoryPicker = vi.fn(async () => dir);
    render(<StartScreen recent={noRecent} recovery={recovery} />);
    await userEvent.click(await screen.findByRole("button", { name: "Save to folder…" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already has files");
    expect(recovery.copy).toBeDefined();
    expect(state().plan).toBeNull();
  });

  it("restores a folder project into its folder, unsaved until autosave writes", async () => {
    const dir = fakeDirectory("house");
    const project = await createProjectFromSample(createDirectoryFolder(dir));
    const edited = applyEdit(project.plan, { type: "setPreferences", preferences: { lengthUnit: "m" } });
    const recovery = memory({
      projectName: "Sample house",
      savedAt: Date.now(),
      source: { kind: "folder", handle: dir, plan: serializePlan(edited) },
    });
    render(<StartScreen recent={noRecent} recovery={recovery} />);
    expect(screen.queryByRole("button", { name: "Download .zip" })).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "Restore" }));
    await waitFor(() => expect(state().plan).not.toBeNull());
    expect(state().storage?.kind).toBe("folder");
    expect(state().plan!.preferences.lengthUnit).toBe("m");
    expect(state().savedPlan).toBeNull();
    // Not yet written to the folder: autosave does that once the workbench is open.
    expect(dir.text("plan.json")).toContain('"lengthUnit": "mm"');
  });
});
