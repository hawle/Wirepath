import { serializePlan, type Plan } from "@wirepath/engine";
import type { StoreApi } from "zustand";
import type { StorageMode } from "../storage/mode.ts";
import type { Recovery, RecoveryStore } from "../storage/recovery.ts";
import { zipFiles } from "../storage/zipFolder.ts";
import type { Session } from "./store.ts";

/** How long after the last finished change the recovery copy is written. */
export const RECOVERY_DELAY_MS = 500;

/** The copy of a project as it is now, or undefined when its storage can't be copied (a test double). */
async function copyOf(
  name: string,
  plan: Plan,
  storage: StorageMode,
  now: number,
): Promise<Recovery | undefined> {
  const planText = serializePlan(plan);
  if (storage.kind === "folder") {
    return {
      projectName: name,
      savedAt: now,
      source: { kind: "folder", handle: storage.handle, plan: planText },
    };
  }
  if (storage.folder === undefined) return undefined;
  const files = new Map<string, Uint8Array>();
  for (const path of await storage.folder.list("")) {
    const bytes = await storage.folder.read(path);
    if (bytes !== undefined) files.set(path, bytes);
  }
  files.set("plan.json", new TextEncoder().encode(planText));
  return { projectName: name, savedAt: now, source: { kind: "zip", zip: zipFiles(files) } };
}

/**
 * Keeps a background copy of a project with unsaved changes (a zip project not yet downloaded, a
 * folder project whose autosave hasn't finished or has failed): written `delayMs` after each
 * finished change, removed once the project is saved. A copy of another project that was never
 * touched is left alone. Returns a function that stops it.
 */
export function startRecovery(
  store: StoreApi<Session>,
  recovery: RecoveryStore,
  delayMs = RECOVERY_DELAY_MS,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitingFor: Plan | null = null;
  /** This project has a copy in the store, which must go when it is saved. */
  let wrote = false;
  /** Writes and clears run one after the other. */
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = (job: () => Promise<void>) => {
    queue = queue.then(job).catch(() => {});
  };

  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    waitingFor = null;
  };

  const sync = (s: Session) => {
    const h = s.history;
    if (s.project === null || h === null || s.storage === null) {
      cancel();
      wrote = false;
      return;
    }
    if (h.present === s.savedPlan) {
      cancel();
      if (wrote) {
        wrote = false;
        enqueue(() => recovery.clear());
      }
      return;
    }
    if (h.gestureBase !== null) return cancel();
    if (waitingFor === h.present) return;
    cancel();
    waitingFor = h.present;
    timer = setTimeout(() => {
      timer = undefined;
      waitingFor = null;
      const { history, storage } = store.getState();
      if (history === null || storage === null) return;
      const plan = history.present;
      wrote = true;
      enqueue(async () => {
        const copy = await copyOf(plan.name, plan, storage, Date.now());
        if (copy !== undefined) await recovery.save(copy);
      });
    }, delayMs);
  };

  const unsubscribe = store.subscribe(sync);
  sync(store.getState());
  return () => {
    unsubscribe();
    cancel();
  };
}
