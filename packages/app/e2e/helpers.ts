import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { zipSync } from "fflate";
import { derive, ruleOf, type Plan } from "@wirepath/engine";

/** Steps shared by the specs. Add the ones a second spec needs here. */

/**
 * The rule checks on the wiring (#274): the IP rating of the devices as drawn, and the Circuits'
 * protection. The Milestone 4 and 5 house specs list them (RULE_WARNINGS); the building specs do not.
 */
const RULE_CHECKS = new Set([
  "ip-rating-by-room-type",
  "breaker-vs-cross-section",
  "voltage-drop",
  "assessed-load-vs-breaker",
  "outlets-per-circuit",
  "main-fuse-exceeded",
  "phase-imbalance",
  "rcd-30ma",
  "meter-without-rcd",
  "rcd-only-one",
  "rcd-too-many",
  "rcd-lights-sockets-share",
]);

/**
 * A Plan's Warnings about the building, leaving out "light no switch controls" (the traced houses
 * keep the lights they have no switch for; Add switch fixes those, #178) and the rule checks on the
 * wiring (#274).
 */
export const buildingWarnings = (plan: Plan) =>
  derive(plan).warnings.filter((w) => w.ruleId !== "light-not-switched" && !RULE_CHECKS.has(w.ruleId));

/** The devices in a room type that needs IP44, by the plan's own IP rule (`ip44RoomTypes`). */
export function ip44Devices(plan: Plan): Plan["devices"] {
  const types = ruleOf(plan, "ip-rating-by-room-type")?.params.ip44RoomTypes;
  const wet = new Set(Array.isArray(types) ? types : []);
  return plan.devices.filter((d) => wet.has(plan.spaces.find((s) => s.id === d.spaceId)?.roomType ?? ""));
}

/**
 * Give every device in a room type that needs IP44 an IP44 override (what each IP Warning's Set
 * IP44 does), for specs about other Warnings on the sample house.
 */
export async function setWetRoomsIp44(page: Page) {
  const plan = await page.evaluate(() => window.__wirepath!.plan()!);
  const ids = ip44Devices(plan).map((d) => d.id);
  await page.evaluate((ids) => {
    const hook = window.__wirepath!;
    hook.edit({
      type: "batch",
      edits: ids.map((deviceId) => ({
        type: "updateDevice",
        deviceId,
        changes: { overrides: { ipRating: 44 } },
      })),
    });
  }, ids);
}

/**
 * A Room divider across a room opens the split dialog (which part keeps the room's name and
 * type); Enter takes the preselected larger part.
 */
export async function acceptSplit(page: Page) {
  await expect(page.getByRole("alertdialog", { name: /^Which part is/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alertdialog")).toBeHidden();
}

/** The engine's v1 sample plan, to build a project from an older schema. */
export const SAMPLE_V1 = readFileSync(
  new URL("../../engine/test/fixtures/sample-v1.json", import.meta.url),
  "utf8",
);

/** A .zip as the file picker would give it, from `{ path: text }`. */
export function zipFile(name: string, files: Record<string, string>) {
  const entries = Object.fromEntries(Object.entries(files).map(([p, text]) => [p, Buffer.from(text)]));
  return { name, mimeType: "application/zip", buffer: Buffer.from(zipSync(entries)) };
}

/**
 * Wait for the routing Worker to finish: every committed edit routes the Plan, and the result
 * changes the Plan's Routes a moment later. Read a Plan to compare only once this resolves.
 */
export async function routed(page: Page) {
  await expect.poll(() => page.evaluate(() => window.__wirepath!.routing().running)).toBe(false);
}

/** The start screen, with the test hook ready. */
export async function openStartScreen(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
  await page.waitForFunction(() => window.__wirepath !== undefined);
}

/**
 * Turn the 3D panel off. The Workbench opens split, with a WebGL canvas (software-rendered in
 * headless Chromium) that rebuilds on every edit; with many specs in parallel that starves the
 * page's timers and 5 s waits (autosave, dialogs) run out. Specs that are not about the 3D view
 * switch it off; the 3D specs pass `with3d: true`.
 */
export async function hide3d(page: Page) {
  if (await page.getByTestId("panel-3d").isVisible()) await showLayout(page, "Plan");
  await expect(page.getByTestId("panel-3d")).toBeHidden();
}

/**
 * The Inspector drawer starts closed. Specs measured on the plan with the Inspector's column in
 * place (pixel distances, the idle Level / Underlay / Roof sections) open it right after the
 * project opens, through the top bar's Inspector button.
 */
export async function openInspector(page: Page) {
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  if (await inspector.isVisible()) return;
  await page.getByRole("button", { name: "Inspector", exact: true }).click();
  await expect(inspector).toBeVisible();
  // The drawer slides in; the plan is measured once it is in place.
  let x = -1;
  await expect
    .poll(async () => {
      const prev = x;
      x = (await inspector.boundingBox())?.x ?? -2;
      return x === prev;
    })
    .toBe(true);
  // The plan was fitted to the full stage when the project opened: fit it to what is left.
  await page.keyboard.press("0");
}

/** Plan | Both | 3D in the top bar. */
export async function showLayout(page: Page, layout: "Plan" | "Both" | "3D") {
  await page
    .getByRole("group", { name: "Plan or 3D" })
    .getByRole("button", { name: layout, exact: true })
    .click();
}

/** The bottom drawer's peek: Roof, Isolate, Show Levels up to … */
export const viewControls = (page: Page) => page.getByRole("toolbar", { name: "View controls" });

/** A new project from the sample house, open in the Workbench (3D panel off unless `with3d`). */
export async function newSampleProject(page: Page, { with3d = false }: { with3d?: boolean } = {}) {
  await openStartScreen(page);
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "From the sample house" }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);
  if (!with3d) await hide3d(page);
}

/**
 * Turn the 3D panel off and fit the plan to the whole stage, for specs whose pixel distances
 * assume the 2D plan has the stage to itself (the Workbench opens split, 2D beside 3D).
 */
export async function only2d(page: Page) {
  await openInspector(page);
  await hide3d(page);
  await page.keyboard.press("0");
}

/** The four houses the 3D view is measured on. */
export const HOUSE_NAMES = ["sample", "fp01", "fp02", "fp03"] as const;
export type House = (typeof HOUSE_NAMES)[number];
const HOUSE_IMAGES = { fp01: "fp-01.png", fp02: "fp-02.jpg", fp03: "fp-03.png" } as const;

/**
 * One of the four houses open in the Workbench, with its 3D scene up: the sample house, or an fp
 * house from `fixtures/houses/` (plans dumped from the fp-01/02/03 trace specs, at the current
 * schema with the full rule set) with its floor plan image from docs/.
 */
export async function openHouse(page: Page, house: House) {
  if (house === "sample") await newSampleProject(page, { with3d: true });
  else {
    await openStartScreen(page);
    const image = HOUSE_IMAGES[house];
    const zip = zipSync({
      "plan.json": readFileSync(new URL(`./fixtures/houses/${house}.plan.json`, import.meta.url)),
      [image]: readFileSync(new URL(`../../../docs/${image}`, import.meta.url)),
    });
    await openZip(page, { name: `${house}.zip`, mimeType: "application/zip", buffer: Buffer.from(zip) });
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
    await openInspector(page);
  }
  await page.waitForFunction(() => window.__wirepath?.view3d() != null);
}

/**
 * With the Eave face tool armed in Attic mode: unpick every Eave face the plan shows (the tool's
 * proposed ones), one click at the middle of each, so that the faces picked next are the only
 * Eave faces, Locked in the order picked (as the traced houses saved them).
 */
export async function unpickEaves(page: Page) {
  const shown = page.locator('line[data-face][data-eave="true"]');
  for (let left = await shown.count(); left > 0; left--) {
    const box = (await shown.first().boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(shown).toHaveCount(left - 1);
  }
}

/** Open a .zip from the start screen. */
export async function openZip(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.getByLabel("Choose a .zip file").setInputFiles(file);
}

/** The project menu's button, named after the project. */
export const projectMenu = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(name) });

/** The marker for changes not yet downloaded. */
export const unsavedDot = (page: Page) => page.getByRole("img", { name: "Unsaved changes" });

/*
 * Folder projects (File System Access) without the browser's folder picker.
 *
 * `installFolderStub` must run before the page loads. It replaces `showDirectoryPicker` with a
 * function that answers with a real directory handle from the browser's private file system
 * (OPFS): a real handle can be stored in IndexedDB (the recent project) and survives a reload,
 * which a hand-made in-memory object could not. The stub also lets a test make the disk misbehave:
 * lapsed permission and failing writes. Its switches live in sessionStorage, so they survive a
 * reload too. Folders are named: `pickFolder(page, "my-house")` chooses what the next pick returns.
 */
export async function installFolderStub(page: Page) {
  await page.addInitScript(() => {
    const key = (name: string) => `wp-folder-stub:${name}`;
    const read = (name: string, fallback: string) => sessionStorage.getItem(key(name)) ?? fallback;
    const write = (name: string, value: string) => sessionStorage.setItem(key(name), value);
    const w = window as unknown as Record<string, unknown>;

    w.showDirectoryPicker = async () => {
      const root = await navigator.storage.getDirectory();
      return root.getDirectoryHandle(read("pick", "project"), { create: true });
    };

    const handle = FileSystemHandle.prototype as unknown as Record<string, unknown>;
    handle.queryPermission = async () => read("permission", "granted");
    handle.requestPermission = async () => {
      write("requests", String(Number(read("requests", "0")) + 1));
      write("permission", "granted");
      return "granted";
    };

    // Writes are refused while permission has lapsed or a test asked for failures.
    const createWritable = FileSystemFileHandle.prototype.createWritable;
    w.__wpCreateWritable = createWritable;
    FileSystemFileHandle.prototype.createWritable = function (...args) {
      if (read("failWrites", "") === "1" || read("permission", "granted") !== "granted") {
        return Promise.reject(new DOMException("The request is not allowed.", "NotAllowedError"));
      }
      return createWritable.apply(this, args);
    };
  });
}

/** What the next folder pick returns: the folder with this name (created empty if it is new). */
export const pickFolder = (page: Page, name: string) =>
  page.evaluate((n) => sessionStorage.setItem("wp-folder-stub:pick", n), name);

/** The text of a file in a stubbed folder, or null when it does not exist. */
export const folderFile = (page: Page, folder: string, path: string) =>
  page.evaluate(
    async ([f, p]) => {
      try {
        let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(f!);
        const parts = p!.split("/");
        const name = parts.pop()!;
        for (const part of parts) dir = await dir.getDirectoryHandle(part);
        return await (await (await dir.getFileHandle(name)).getFile()).text();
      } catch {
        return null;
      }
    },
    [folder, path],
  );

/** Write a file in a stubbed folder the way another program would, behind the app's back. */
export const writeFolderFile = (page: Page, folder: string, path: string, text: string) =>
  page.evaluate(
    async ([f, p, content]) => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(f!, { create: true });
      const file = await dir.getFileHandle(p!, { create: true });
      const original = (window as unknown as { __wpCreateWritable: typeof file.createWritable })
        .__wpCreateWritable;
      const writable = await original.call(file);
      await writable.write(content!);
      await writable.close();
    },
    [folder, path, text],
  );

/** Make every write the app does fail (or work again). */
export const failFolderWrites = (page: Page, fail: boolean) =>
  page.evaluate((f) => sessionStorage.setItem("wp-folder-stub:failWrites", f ? "1" : ""), fail);

/** Make the stubbed folder ask for permission again, as a browser does after a restart. */
export const lapseFolderPermission = (page: Page) =>
  page.evaluate(() => sessionStorage.setItem("wp-folder-stub:permission", "prompt"));

/** How often the app asked for the folder permission again. */
export const folderPermissionRequests = (page: Page) =>
  page.evaluate(() => Number(sessionStorage.getItem("wp-folder-stub:requests") ?? "0"));

/** The status bar, which carries the save state ("Saved", "Saving…", "Not saved: ..."). */
// includeHidden: a modal dialog (e.g. plan.json changed on disk) hides the page from the a11y tree.
export const statusBar = (page: Page) => page.getByRole("contentinfo", { includeHidden: true });

/** A new sample-house project in the stubbed folder `folder`, open in the Workbench and saved. */
export async function newFolderProject(page: Page, folder: string) {
  await pickFolder(page, folder);
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: /Sample house in a folder/ }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);
  await hide3d(page);
  await expect(statusBar(page)).toContainText("Saved");
}
