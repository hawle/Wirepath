import { createMemoryFolder, createProjectFromSample, Plan } from "@wirepath/engine";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { strFromU8, unzipSync } from "fflate";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import sampleM5 from "../../../engine/test/fixtures/m5/sample-plan.json?raw";
import { sessionStore } from "../session/store.ts";
import { resetLayout } from "../workbench/layoutStore.ts";
import { BomPage } from "./BomPage.tsx";

/* The Export CSV dialog on the BOM page (#275). */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const blobs: Blob[] = [];
const clicked: string[] = [];
beforeEach(() => {
  resetLayout();
  sessionStore.getState().closeProject();
  sessionStore.getState().openProject(sample);
  sessionStore.getState().commitPlan(Plan.parse(JSON.parse(sampleM5)));
  blobs.length = 0;
  clicked.length = 0;
  URL.createObjectURL = (b: Blob | MediaSource) => {
    blobs.push(b as Blob);
    return "blob:csv";
  };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this.download);
  });
});
afterEach(() => vi.restoreAllMocks());

async function open() {
  const user = userEvent.setup();
  render(<BomPage />);
  await user.click(screen.getByRole("button", { name: "Export CSV" }));
  return { user, dialog: await screen.findByRole("dialog", { name: "Export CSV" }) };
}

describe("Export CSV dialog", () => {
  it("previews bom.csv with commas, then four files with semicolons", async () => {
    const { user, dialog } = await open();
    const one = within(dialog).getByRole("figure", { name: "Preview of bom.csv" });
    expect(one).toHaveTextContent("Section,Item,Spec,Qty,Unit,Note");
    expect(within(dialog).queryByRole("figure", { name: "Preview of pieces.csv" })).toBeNull();

    await user.click(within(dialog).getByRole("radio", { name: /Zip with 4 files/ }));
    for (const name of ["bom.csv", "pieces.csv", "segments.csv", "joints.csv"])
      expect(within(dialog).getByRole("figure", { name: `Preview of ${name}` })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("radio", { name: /Semicolon/ }));
    expect(within(dialog).getByRole("figure", { name: "Preview of bom.csv" })).toHaveTextContent(
      "Section;Item;Spec;Qty;Unit;Note",
    );
  });

  it("downloads the one file with a byte order mark", async () => {
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: "Download" }));
    expect(clicked).toEqual([
      `${sessionStore
        .getState()
        .plan!.name.replace(/[^\w\- ]+/g, "")
        .trim()} – BOM.csv`,
    ]);
    const bytes = new Uint8Array(await blobs[0]!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(strFromU8(bytes.slice(3)).startsWith("Section,Item,Spec,Qty,Unit,Note\r\n")).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("downloads the zip with the semicolon dialect", async () => {
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("radio", { name: /Zip with 4 files/ }));
    await user.click(within(dialog).getByRole("radio", { name: /Semicolon/ }));
    await user.click(within(dialog).getByRole("button", { name: "Download" }));
    expect(clicked[0]).toMatch(/ – BOM\.zip$/);
    const entries = unzipSync(new Uint8Array(await blobs[0]!.arrayBuffer()));
    expect(Object.keys(entries)).toEqual(["bom.csv", "pieces.csv", "segments.csv", "joints.csv"]);
    expect(strFromU8(entries["pieces.csv"]!.slice(3)).split("\r\n")[0]).toContain(";");
  });
});
