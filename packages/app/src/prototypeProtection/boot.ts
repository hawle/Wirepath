// PROTOTYPE (throwaway, branch prototype/circuits-protection, ticket #233): ?house=sample opens the
// sample house straight into the Workbench (zip mode, in memory) and adds a water heater in the
// Bathroom, so the night meter (H-tariff) has a Circuit to show. &tab=circuits|diagram opens there.
import { createProjectFromSample } from "@wirepath/engine";
import { sessionStore } from "../session/store.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { zipStorage } from "../storage/mode.ts";
import { layoutStore } from "../workbench/layoutStore.ts";

export async function bootPrototypeHouse(): Promise<void> {
  const params = new URLSearchParams(location.search);
  if (params.get("house") === null) return;
  (window as unknown as { __session: unknown }).__session = sessionStore;
  const folder = createZipFolder();
  const s = sessionStore.getState();
  s.openProject(await createProjectFromSample(folder), { storage: zipStorage(folder) });
  const plan = sessionStore.getState().plan!;
  const oven = plan.catalog.deviceTypes.find((t) => t.id === "oven")!;
  sessionStore.getState().commitPlan({
    ...plan,
    catalog: {
      ...plan.catalog,
      deviceTypes: [
        ...plan.catalog.deviceTypes,
        { ...oven, id: "water-heater", name: "Water heater", designLoadW: 2000, ipRating: 44, wallHeightMm: 1800 },
      ],
    },
  });
  const err = sessionStore.getState().applyEdit({
    type: "addDevice",
    deviceType: "water-heater",
    mount: "wall",
    wallFaceId: "wall-face-25",
    offsetMm: 600,
    heightMm: 1800,
  } as never);
  if (err !== null) console.warn("PROTOTYPE: water heater refused", err);
  const tab = params.get("tab");
  // The Workbench resets the layout when it mounts: set the tab after that.
  if (tab === "circuits" || tab === "diagram" || tab === "bom") setTimeout(() => layoutStore.getState().setTab(tab), 300);
}
