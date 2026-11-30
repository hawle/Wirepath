import { createProjectFromSample, openProject } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import { fakeDirectory } from "../test/fakeDirectory.ts";
import { createDirectoryFolder, ensureReadWrite } from "./directoryFolder.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const text = (data: Uint8Array | undefined) =>
  data === undefined ? undefined : new TextDecoder().decode(data);

describe("the directory Folder", () => {
  it("writes and reads a file, creating folders on the way", async () => {
    const dir = fakeDirectory();
    const folder = createDirectoryFolder(dir);
    await folder.write("plan.json", bytes("{}"));
    await folder.write("snapshots/s1-v1.json", bytes("one"));
    expect(text(await folder.read("plan.json"))).toBe("{}");
    expect(text(await folder.read("snapshots/s1-v1.json"))).toBe("one");
    expect(dir.paths()).toEqual(["plan.json", "snapshots/s1-v1.json"]);
  });

  it("reads a missing file, or one under a missing folder, as undefined", async () => {
    const folder = createDirectoryFolder(fakeDirectory());
    expect(await folder.read("plan.json")).toBeUndefined();
    expect(await folder.read("snapshots/s1.json")).toBeUndefined();
    expect(await folder.lastModified("plan.json")).toBeUndefined();
  });

  it("replaces a file's content", async () => {
    const folder = createDirectoryFolder(fakeDirectory());
    await folder.write("plan.json", bytes("old, longer content"));
    await folder.write("plan.json", bytes("new"));
    expect(text(await folder.read("plan.json"))).toBe("new");
  });

  it("lists the files under a prefix, sorted, including nested ones", async () => {
    const folder = createDirectoryFolder(fakeDirectory());
    for (const path of ["plan.json", "snapshots/s2-b.json", "snapshots/s1-a.json", "floor.png"]) {
      await folder.write(path, bytes(path));
    }
    expect(await folder.list("snapshots/")).toEqual(["snapshots/s1-a.json", "snapshots/s2-b.json"]);
    expect(await folder.list("snapshots/s2-")).toEqual(["snapshots/s2-b.json"]);
    expect(await folder.list("")).toEqual([
      "floor.png",
      "plan.json",
      "snapshots/s1-a.json",
      "snapshots/s2-b.json",
    ]);
    expect(await folder.list("nothing/")).toEqual([]);
  });

  it("reports a later last-modified time after the file is written again", async () => {
    const dir = fakeDirectory();
    const folder = createDirectoryFolder(dir);
    await folder.write("plan.json", bytes("1"));
    const first = await folder.lastModified("plan.json");
    dir.edit("plan.json", "2");
    expect(await folder.lastModified("plan.json")).toBeGreaterThan(first!);
  });

  it("holds a whole project: create, save, open", async () => {
    const dir = fakeDirectory();
    const project = await createProjectFromSample(createDirectoryFolder(dir));
    await project.createSnapshot("v1");
    const reopened = await openProject(createDirectoryFolder(dir));
    expect(reopened.plan.name).toBe("Sample house");
    expect(await reopened.listSnapshots()).toHaveLength(1);
  });

  it("passes on a write that fails", async () => {
    const dir = fakeDirectory();
    const folder = createDirectoryFolder(dir);
    await folder.write("plan.json", bytes("kept"));
    dir.failWrites = new DOMException("no access", "NotAllowedError");
    await expect(folder.write("plan.json", bytes("lost"))).rejects.toThrow("no access");
    expect(dir.text("plan.json")).toBe("kept");
  });
});

describe("folder permission", () => {
  it("does not ask when it is already granted", async () => {
    const dir = fakeDirectory();
    await ensureReadWrite(dir);
    expect(dir.requests).toBe(0);
  });

  it("asks again when it has lapsed, and is satisfied by a yes", async () => {
    const dir = fakeDirectory();
    dir.permission = "prompt";
    await ensureReadWrite(dir);
    expect(dir.requests).toBe(1);
  });

  it("refuses when the user says no", async () => {
    const dir = fakeDirectory();
    dir.permission = "denied";
    await expect(ensureReadWrite(dir)).rejects.toMatchObject({ name: "NotAllowedError" });
  });
});
