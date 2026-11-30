import { createProject, createProjectFromSample, openProject } from "@wirepath/engine";
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { createZipFolder } from "./zipFolder.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
/** Bytes as plain numbers: jsdom and Node have different Uint8Array classes. */
const list = (data: Uint8Array | undefined) => (data === undefined ? undefined : Array.from(data));
const text = (data: Uint8Array | undefined) => new TextDecoder().decode(data);

describe("zip folder", () => {
  it("reads back what was written and lists files under a prefix, sorted", async () => {
    const folder = createZipFolder();
    await folder.write("plan.json", bytes("{}"));
    await folder.write("snapshots/s2-b.json", bytes("b"));
    await folder.write("snapshots/s1-a.json", bytes("a"));
    expect(text(await folder.read("plan.json"))).toBe("{}");
    expect(await folder.read("missing.png")).toBeUndefined();
    expect(await folder.list("snapshots/")).toEqual(["snapshots/s1-a.json", "snapshots/s2-b.json"]);
  });

  it("round-trips every file through toZip, byte for byte", async () => {
    const folder = createZipFolder();
    const image = Uint8Array.from({ length: 5000 }, (_, i) => (i * 31) % 251);
    await folder.write("plan.json", bytes('{"a":1}\n'));
    await folder.write("level-1.png", image);
    await folder.write("snapshots/s1-first.json", bytes("snap"));
    const copy = createZipFolder(folder.toZip());
    expect(list(await copy.read("plan.json"))).toEqual(list(bytes('{"a":1}\n')));
    expect(list(await copy.read("level-1.png"))).toEqual(list(image));
    expect(await copy.list("")).toEqual(["level-1.png", "plan.json", "snapshots/s1-first.json"]);
  });

  it("keeps plan.json, Snapshots and the Underlay image of a real project byte-identical", async () => {
    const folder = createZipFolder();
    const project = await createProjectFromSample(folder);
    await project.createSnapshot("v1");
    const before = new Map<string, Uint8Array>();
    for (const path of await folder.list("")) before.set(path, (await folder.read(path))!);
    expect([...before.keys()].some((p) => p.endsWith(".jpg"))).toBe(true);
    expect([...before.keys()].some((p) => p.startsWith("snapshots/"))).toBe(true);

    const reopened = createZipFolder(folder.toZip());
    expect(await reopened.list("")).toEqual([...before.keys()].sort());
    for (const [path, content] of before) expect(list(await reopened.read(path))).toEqual(list(content));
    const project2 = await openProject(reopened);
    expect(project2.plan).toEqual(project.plan);
  });

  it("makes the same zip for the same files", async () => {
    const make = async () => {
      const folder = createZipFolder();
      await folder.write("plan.json", bytes("{}"));
      return folder.toZip();
    };
    expect(list(await make())).toEqual(list(await make()));
  });

  it("opens a zip whose files sit in one wrapping folder, as a file manager makes them", async () => {
    const wrapped = zipSync({
      "house/plan.json": bytes("{}"),
      "house/snapshots/s1-a.json": bytes("a"),
      "__MACOSX/house/._plan.json": bytes("junk"),
    });
    const folder = createZipFolder(wrapped);
    expect(text(await folder.read("plan.json"))).toBe("{}");
    expect(await folder.list("snapshots/")).toEqual(["snapshots/s1-a.json"]);
    expect(await folder.list("")).toHaveLength(2);
  });

  it("refuses bytes that are not a zip", () => {
    expect(() => createZipFolder(bytes("not a zip"))).toThrow(/zip/i);
  });

  it("is a Folder like any other: a new project can live in it", async () => {
    const folder = createZipFolder();
    await createProject(folder, { name: "Mine" });
    expect((await openProject(createZipFolder(folder.toZip()))).plan.name).toBe("Mine");
  });
});
