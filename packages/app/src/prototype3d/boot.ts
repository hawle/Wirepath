// PROTOTYPE (throwaway): ?house=sample|fp01|fp02|fp03 opens that house straight into the Workbench (zip mode, in memory).
import { createProjectFromSample, openProject } from "@wirepath/engine";
import { sessionStore } from "../session/store.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { zipStorage } from "../storage/mode.ts";

const fixtures = import.meta.glob("../../../../prototypes/3d-view/fp0*/**/*", { query: "?url", import: "default" });

export async function bootPrototypeHouse(): Promise<void> {
  const house = new URLSearchParams(location.search).get("house");
  if (house === null) return;
  const folder = createZipFolder();
  if (/^fp0[123]$/.test(house)) {
    const dir = `/${house}/`;
    for (const [path, load] of Object.entries(fixtures)) {
      if (!path.includes(dir)) continue;
      const url = (await load()) as string;
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      await folder.write(path.slice(path.indexOf(dir) + dir.length), bytes);
    }
    sessionStore.getState().openProject(await openProject(folder), { storage: zipStorage(folder) });
  } else {
    sessionStore.getState().openProject(await createProjectFromSample(folder), { storage: zipStorage(folder) });
  }
}
