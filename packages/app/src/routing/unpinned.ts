import { route, type RoutingCache } from "@wirepath/engine";
import type { UnpinnedJob, UnpinnedWorker } from "./protocol.ts";

type P3 = { readonly x: number; readonly y: number; readonly z: number };

/** Runs an unpinned job (in the Worker): each cable's path in the routes of the Plan without the Waypoint. */
export function unpinnedPaths(job: UnpinnedJob, cache?: RoutingCache): P3[][] {
  const result = route(job.input, job.previous, job.cableIds, cache);
  const segments = new Map(result.segments.map((s) => [s.id, s]));
  return job.cableIds.map((id) =>
    (result.routes.find((r) => r.cableId === id)?.segmentIds ?? []).flatMap(
      (s) => segments.get(s)?.path ?? [],
    ),
  );
}

/**
 * The app's side of the unpinned-routes Worker (#190). Each ask gets a new id; only the reply to
 * the latest ask resolves with paths, an older one resolves to null (its drag is over). The Worker
 * is kept between drags (its routing cache with it).
 */
export function createUnpinnedClient(
  spawn: () => UnpinnedWorker,
): (job: UnpinnedJob) => Promise<P3[][] | null> {
  let worker: UnpinnedWorker | null = null;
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
        console.error("unpinned-routes worker failed:", e.message);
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
    worker.postMessage({ kind: "unpinned", id, job });
    return answer;
  };
}
