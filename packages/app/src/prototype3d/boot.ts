// PROTOTYPE (throwaway): ?house=sample|fp03 opens that house straight into the Workbench (zip mode, in memory).
import { createProjectFromSample, openProject } from "@wirepath/engine";
import { sessionStore } from "../session/store.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { zipStorage } from "../storage/mode.ts";

const fp03 = import.meta.glob("../../../../prototypes/3d-view/fp03/**/*", { query: "?url", import: "default" });

export async function bootPrototypeHouse(): Promise<void> {
  const house = new URLSearchParams(location.search).get("house");
  if (house === null) return;
  const folder = createZipFolder();
  if (house === "fp03") {
    for (const [path, load] of Object.entries(fp03)) {
      const url = (await load()) as string;
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      await folder.write(path.slice(path.indexOf("/fp03/") + 6), bytes);
    }
    sessionStore.getState().openProject(await openProject(folder), { storage: zipStorage(folder) });
  } else {
    sessionStore.getState().openProject(await createProjectFromSample(folder), { storage: zipStorage(folder) });
  }
}
