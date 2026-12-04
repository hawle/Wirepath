import { SCHEMA_VERSION, createProjectFromSample } from "@wirepath/engine";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import sampleV1 from "../../../engine/test/fixtures/sample-v1.json?raw";
import { isDirty, sessionStore } from "../session/store.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { resetView3d, view3dStore } from "../view3d/view3dStore.ts";
import { StartScreen } from "./StartScreen.tsx";

beforeEach(() => {
  resetView3d();
  sessionStore.getState().closeProject();
});

describe("start screen", () => {
  it("offers a new project, empty or from the sample house", async () => {
    render(<StartScreen />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    expect(await screen.findByRole("menuitem", { name: "Empty" })).toBeInTheDocument();
    expect(await screen.findByRole("menuitem", { name: "From the sample house" })).toBeInTheDocument();
  });

  it("opens the sample house with its Wall faces and rooms", async () => {
    render(<StartScreen />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "From the sample house" }));
    await waitFor(() => expect(sessionStore.getState().plan).not.toBeNull());
    const plan = sessionStore.getState().plan!;
    expect(plan.name).toBe("Sample house");
    expect(plan.wallFaces).toHaveLength(34);
    expect(plan.spaces.filter((s) => s.kind === "room")).toHaveLength(8);
    expect(sessionStore.getState().activeLevelId).toBe("level-1");
  });

  it("opens an empty project with one Level and nothing drawn", async () => {
    render(<StartScreen />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Empty" }));
    await waitFor(() => expect(sessionStore.getState().plan).not.toBeNull());
    const plan = sessionStore.getState().plan!;
    expect(plan.levels).toHaveLength(1);
    expect(plan.levels[0]).toMatchObject({ name: "Ground floor", elevationMm: 0 });
    expect(plan.wallFaces).toHaveLength(0);
    expect(plan.spaces.filter((s) => s.kind === "room")).toHaveLength(0);
    expect(sessionStore.getState().activeLevelId).toBe(plan.levels[0]!.id);
  });

  it("opens an empty project with only the 2D panel on", async () => {
    render(<StartScreen />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Empty" }));
    await waitFor(() => expect(sessionStore.getState().plan).not.toBeNull());
    expect(view3dStore.getState()).toMatchObject({ show2d: true, show3d: false });
  });

  it("opens the sample house with the panels as they were", async () => {
    render(<StartScreen />);
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "From the sample house" }));
    await waitFor(() => expect(sessionStore.getState().plan).not.toBeNull());
    expect(view3dStore.getState()).toMatchObject({ show2d: true, show3d: true });
  });
});

/** A .zip file holding these files, as the file picker would give it. */
async function zipFile(files: Record<string, string>, name = "house.zip"): Promise<File> {
  const folder = createZipFolder();
  for (const [path, text] of Object.entries(files)) await folder.write(path, new TextEncoder().encode(text));
  return new File([folder.toZip() as BlobPart], name, { type: "application/zip" });
}

const chooseZip = (file: File) => userEvent.upload(screen.getByLabelText("Choose a .zip file"), file);

describe("start screen: Open .zip", () => {
  it("opens a downloaded project, saved and without a notice", async () => {
    const folder = createZipFolder();
    await createProjectFromSample(folder);
    render(<StartScreen />);
    await chooseZip(new File([folder.toZip() as BlobPart], "house.zip"));
    await waitFor(() => expect(sessionStore.getState().plan).not.toBeNull());
    const state = sessionStore.getState();
    expect(state.plan!.name).toBe("Sample house");
    expect(state.storage?.kind).toBe("zip");
    expect(state.notice).toBeNull();
    expect(isDirty(state)).toBe(false);
  });

  it("opens an older project with the upgrade notice, unsaved until it is downloaded", async () => {
    render(<StartScreen />);
    await chooseZip(await zipFile({ "plan.json": sampleV1 }));
    await waitFor(() => expect(sessionStore.getState().plan).not.toBeNull());
    const state = sessionStore.getState();
    expect(state.plan!.schemaVersion).toBe(SCHEMA_VERSION);
    expect(state.notice).toBe("notice.upgraded");
    expect(isDirty(state)).toBe(true);
    expect(await state.project!.listSnapshots()).toHaveLength(1);
  });

  it("shows every error of an invalid plan.json with its JSON path, and Back returns to the start screen", async () => {
    const folder = createZipFolder();
    const plan = (await createProjectFromSample(folder)).plan;
    render(<StartScreen />);
    await chooseZip(
      await zipFile({ "plan.json": JSON.stringify({ ...plan, name: 7, levels: "none" }) }, "broken.zip"),
    );

    const page = await screen.findByRole("alert");
    expect(
      within(page).getByRole("heading", { name: "This project could not be opened" }),
    ).toBeInTheDocument();
    expect(within(page).getByText(/broken\.zip/)).toBeInTheDocument();
    const errors = within(page)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(errors.some((e) => e?.startsWith("name:"))).toBe(true);
    expect(errors.some((e) => e?.startsWith("levels:"))).toBe(true);
    expect(sessionStore.getState().plan).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Back to start" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New project" })).toBeInTheDocument();
  });

  it("says a project from a newer Wirepath needs a newer Wirepath", async () => {
    render(<StartScreen />);
    await chooseZip(await zipFile({ "plan.json": JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1 }) }));
    const page = await screen.findByRole("alert");
    expect(page).toHaveTextContent(/newer Wirepath/);
    expect(page).toHaveTextContent(`plan version ${SCHEMA_VERSION + 1}`);
    expect(screen.getByRole("button", { name: "Back to start" })).toBeInTheDocument();
  });

  it("explains a file that is not a project", async () => {
    render(<StartScreen />);
    await chooseZip(new File(["just text"], "notes.zip"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/not a valid \.zip/);
  });
});
