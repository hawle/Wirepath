import { readFileSync } from "node:fs";
import { expect } from "vitest";
import { PlanInvalidError, createMemoryFolder, openProject, type Folder } from "../src/index.ts";

export const enc = new TextEncoder();
export const dec = new TextDecoder();

/** A file of the folder as text (the file must exist). */
export const text = async (folder: Folder, path: string): Promise<string> =>
  dec.decode((await folder.read(path))!);

/** Read a JSON file, let `edit` change it in place, write it back. */
export async function editJson(folder: Folder, path: string, edit: (json: any) => void): Promise<void> {
  const json = JSON.parse(await text(folder, path));
  edit(json);
  await folder.write(path, enc.encode(JSON.stringify(json)));
}

/** A deterministic clock: one second later on every call. */
export const clock = () => {
  let n = 0;
  return () => new Date(Date.UTC(2026, 10, 29, 12, 0, n++));
};

/** Freeze a value and everything inside it, so any later mutation throws. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/** A square polygon in mm. */
export const square = (x: number, y: number, size: number) => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];

/** A Space polygon: a square outline with no holes. */
export const region = (x: number, y: number, size: number) => ({ outline: square(x, y, size), holes: [] });

/** The errors of the PlanInvalidError that `operation` must reject with. */
export async function planErrors(operation: Promise<unknown>): Promise<string[]> {
  const error = await operation.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(PlanInvalidError);
  return (error as PlanInvalidError).errors;
}

/**
 * The Milestone 1 sample project, upgraded on open: the frozen v1 file (test/fixtures/sample-v1.json)
 * with its Boxes, Circuits, Cables, Routes and Route legs, which the shipped sample no longer has.
 * For tests that need a plan with every kind of object on it.
 */
export async function openMilestone1Sample(folder: Folder = createMemoryFolder()) {
  const bytes = readFileSync(new URL("./fixtures/sample-v1.json", import.meta.url));
  await folder.write("plan.json", new Uint8Array(bytes));
  return openProject(folder);
}
