import { SCHEMA_VERSION, createProjectFromSample } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import sampleV1 from "../../../engine/test/fixtures/sample-v1.json?raw";
import { describeOpenFailure, openZipProject } from "./openZip.ts";
import { createZipFolder } from "./zipFolder.ts";

const encode = (text: string) => new TextEncoder().encode(text);

/** The bytes of a .zip holding these files. */
async function zipOf(files: Record<string, string>): Promise<Uint8Array> {
  const folder = createZipFolder();
  for (const [path, text] of Object.entries(files)) await folder.write(path, encode(text));
  return folder.toZip();
}

const failureOf = async (bytes: Uint8Array) => {
  try {
    await openZipProject(bytes);
  } catch (e) {
    return describeOpenFailure(e);
  }
  throw new Error("expected the zip not to open");
};

describe("opening a .zip", () => {
  it("opens a project that was downloaded", async () => {
    const folder = createZipFolder();
    await createProjectFromSample(folder);
    const opened = await openZipProject(folder.toZip());
    expect(opened.project.plan.name).toBe("Sample house");
    expect(opened.upgraded).toBe(false);
    expect(opened.storage.kind).toBe("zip");
  });

  it("opens an older schema as the current one, with the original kept as a Snapshot", async () => {
    const opened = await openZipProject(await zipOf({ "plan.json": sampleV1 }));
    expect(opened.upgraded).toBe(true);
    expect(opened.project.plan.schemaVersion).toBe(SCHEMA_VERSION);
    const snapshots = await opened.project.listSnapshots();
    expect(snapshots.map((s) => s.name)).toEqual([`Before upgrade to schema v${SCHEMA_VERSION}`]);
    expect(opened.project.plan.lastSnapshotId).toBe(snapshots[0]!.id);
  });

  it("lists every error of an invalid plan.json with its JSON path", async () => {
    const broken = { ...(await currentPlan()), name: 7, levels: "none" };
    const failure = await failureOf(await zipOf({ "plan.json": JSON.stringify(broken) }));
    expect(failure.kind).toBe("invalid");
    if (failure.kind !== "invalid") return;
    expect(failure.errors.length).toBeGreaterThanOrEqual(2);
    expect(failure.errors.some((e) => e.startsWith("name:"))).toBe(true);
    expect(failure.errors.some((e) => e.startsWith("levels:"))).toBe(true);
  });

  it("reports a plan.json that is not JSON as invalid", async () => {
    const failure = await failureOf(await zipOf({ "plan.json": "{ not json" }));
    expect(failure.kind).toBe("invalid");
  });

  it("says a project from a newer Wirepath needs a newer Wirepath", async () => {
    const failure = await failureOf(
      await zipOf({ "plan.json": JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1 }) }),
    );
    expect(failure).toEqual({
      kind: "newer",
      fileVersion: SCHEMA_VERSION + 1,
      supportedVersion: SCHEMA_VERSION,
    });
  });

  it("reports a zip without plan.json, and bytes that are not a zip", async () => {
    expect((await failureOf(await zipOf({ "notes.txt": "hi" }))).kind).toBe("other");
    expect((await failureOf(encode("not a zip"))).kind).toBe("other");
  });
});

async function currentPlan() {
  const folder = createZipFolder();
  const project = await createProjectFromSample(folder);
  return project.plan;
}
