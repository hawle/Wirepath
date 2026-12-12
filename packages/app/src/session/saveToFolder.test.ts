import { createProjectFromSample } from "@wirepath/engine";
import { afterEach, describe, expect, it, vi } from "vitest";
import { zipStorage } from "../storage/mode.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { fakeDirectory } from "../test/fakeDirectory.ts";
import { createSessionStore } from "./store.ts";

const win = window as unknown as { showDirectoryPicker?: unknown };
afterEach(() => delete win.showDirectoryPicker);

describe("saveToFolder", () => {
  it("opens the folder picker before waiting for the Routes (the click's user activation is short)", async () => {
    const store = createSessionStore();
    const folder = createZipFolder();
    store.getState().openProject(await createProjectFromSample(folder), { storage: zipStorage(folder) });
    const order: string[] = [];
    let routed!: () => void;
    store.getState().setUntilRouted(
      () =>
        new Promise<void>((resolve) => {
          order.push("waiting for routes");
          routed = resolve;
        }),
    );
    win.showDirectoryPicker = vi.fn(async () => {
      order.push("picker");
      return fakeDirectory("target");
    });
    const result = store.getState().saveToFolder();
    await vi.waitFor(() => expect(order).toEqual(["picker", "waiting for routes"]));
    routed();
    expect(await result).toEqual({ kind: "saved" });
    expect(store.getState().storage?.kind).toBe("folder");
  });

  it("says so, from the message catalog, when the project is not a zip project", async () => {
    const result = await createSessionStore().getState().saveToFolder();
    expect(result).toEqual({ kind: "error", reason: "This project is not a zip project" });
  });
});
