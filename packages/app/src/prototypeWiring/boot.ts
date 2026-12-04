// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn): ?house=sample opens the sample house straight
// into the Workbench (zip mode, in memory) with a few extra devices, so chains, two-way switching and a
// 2-gang switch have something to show.
import { createProjectFromSample } from "@wirepath/engine";
import { sessionStore } from "../session/store.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { zipStorage } from "../storage/mode.ts";

const EXTRA = [
  // Living: two more sockets on the socket's face, a second switch (two-way with the first).
  { type: "addDevice", deviceType: "socket", mount: "wall", wallFaceId: "wall-face-15", offsetMm: 600 },
  { type: "addDevice", deviceType: "socket", mount: "wall", wallFaceId: "wall-face-15", offsetMm: 3400 },
  { type: "addDevice", deviceType: "switch", mount: "wall", wallFaceId: "wall-face-6", offsetMm: 9500 },
  // Bedroom 1: a second socket.
  { type: "addDevice", deviceType: "socket", mount: "wall", wallFaceId: "wall-face-3", offsetMm: 6400 },
  // Kitchen: two more sockets and a switch that becomes 2-gang.
  { type: "addDevice", deviceType: "socket", mount: "wall", wallFaceId: "wall-face-9", offsetMm: 4100 },
  { type: "addDevice", deviceType: "socket", mount: "wall", wallFaceId: "wall-face-29", offsetMm: 1200 },
  { type: "addDevice", deviceType: "switch", mount: "wall", wallFaceId: "wall-face-29", offsetMm: 600 },
] as const;

export async function bootPrototypeHouse(): Promise<void> {
  const house = new URLSearchParams(location.search).get("house");
  if (house === null) return;
  (window as unknown as { __session: unknown }).__session = sessionStore;
  const folder = createZipFolder();
  const s = sessionStore.getState();
  s.openProject(await createProjectFromSample(folder), { storage: zipStorage(folder) });
  for (const edit of EXTRA) {
    const before = sessionStore.getState().plan!.devices.length;
    const err = sessionStore.getState().applyEdit({ ...edit, heightMm: edit.deviceType === "switch" ? 1050 : 300 } as never);
    if (err !== null) console.warn("prototype extra device refused", edit, err);
    else if (edit.deviceType === "switch" && edit.wallFaceId === "wall-face-29") {
      const plan = sessionStore.getState().plan!;
      const added = plan.devices[before]!;
      sessionStore.getState().commitPlan({
        ...plan,
        devices: plan.devices.map((d) => (d.id === added.id ? { ...d, gangs: 2 } : d)),
      });
    }
  }
}
