import { route, type RoutingCache } from "@wirepath/engine";
import type { UnlockedJob, UnlockedWorker } from "./protocol.ts";

type P3 = { readonly x: number; readonly y: number; readonly z: number };

/** Runs an unlocked job (in the Worker): each cable's path in the routes of the Plan without the Waypoint. */
export function unlockedPaths(job: UnlockedJob, cache?: RoutingCache): P3[][] {
  const result = route(job.input, job.previous, job.cableIds, cache);
  const routeLegs = new Map(result.routeLegs.map((s) => [s.id, s]));
  return job.cableIds.map((id) =>
    (result.routes.find((r) => r.cableId === id)?.legIds ?? []).flatMap((s) => routeLegs.get(s)?.path ?? []),
  );
}

/**
 * The app's side of the unlocked-routes Worker (#190). Each ask gets a new id; only the reply to
 * the latest ask resolves with paths, an older one resolves to null (its drag is over). The Worker
 * is kept between drags (its routing cache with it).
 */
export function createUnlockedClient(
  spawn: () => UnlockedWorker,
): (job: UnlockedJob) => Promise<P3[][] | null> {
  let worker: UnlockedWorker | null = null;
  let id = 0;
  let pending: { id: number; resolve: (paths: P3[][] | null) => void } | null = null;
  const settle = (paths: P3[][] | null) => {
    const p = pending;
    pending = null;
    p?.resolve(paths);
  };
  return (job) => {
    settle(null);
    if (worker === null) {
      const w = spawn();
      w.onmessage = (e) => {
        if (pending !== null && e.data.id === pending.id) settle(e.data.paths);
      };
      w.onerror = (e) => {
        console.error("unlocked-routes worker failed:", e.message);
        w.terminate();
        if (worker === w) worker = null;
        settle(null);
      };
      worker = w;
    }
    id += 1;
    const answer = new Promise<P3[][] | null>((resolve) => {
      pending = { id, resolve };
    });
    worker.postMessage({ kind: "unlocked", id, job });
    return answer;
  };
}
