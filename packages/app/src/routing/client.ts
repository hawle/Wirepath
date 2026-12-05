import type { RoutingResult } from "@wirepath/engine";
import type { RoutingJob, RoutingWorker } from "./protocol.ts";

/**
 * The app's side of the routing Worker (PRD #172 "Worker"). One run at a time:
 *
 * - every run carries a generation number, and a reply for any other generation is dropped;
 * - a run started while another is under way supersedes it: the busy worker is stopped with
 *   `terminate()` and a fresh one is spawned, and the superseded run resolves to null;
 * - `cancel()` stops the run under way the same way (Undo before the result arrives);
 * - an idle worker is reused.
 */
export interface RoutingClient {
  /** Route in the Worker. Resolves to the result, or null when the run was superseded, cancelled or failed. */
  run(job: RoutingJob): Promise<RoutingResult | null>;
  cancel(): void;
  /** A run is under way. */
  readonly busy: boolean;
  /** Stop the worker for good. */
  dispose(): void;
}

export function createRoutingClient(spawn: () => RoutingWorker): RoutingClient {
  let worker: RoutingWorker | null = null;
  let generation = 0;
  let pending: { generation: number; resolve: (r: RoutingResult | null) => void } | null = null;

  const settle = (result: RoutingResult | null) => {
    const p = pending;
    pending = null;
    p?.resolve(result);
  };
  const stop = () => {
    worker?.terminate();
    worker = null;
  };
  const ensureWorker = (): RoutingWorker => {
    if (worker !== null) return worker;
    const w = spawn();
    w.onmessage = (e) => {
      if (w !== worker || pending === null || e.data.generation !== pending.generation) return;
      settle(e.data.result);
    };
    w.onerror = (e) => {
      if (w !== worker) return;
      console.error("routing worker failed:", e.message);
      stop();
      settle(null);
    };
    worker = w;
    return w;
  };

  return {
    run(job) {
      if (pending !== null) {
        stop();
        settle(null);
      }
      generation += 1;
      const w = ensureWorker();
      const result = new Promise<RoutingResult | null>((resolve) => {
        pending = { generation, resolve };
      });
      w.postMessage({ generation, job });
      return result;
    },
    cancel() {
      if (pending === null) return;
      stop();
      settle(null);
    },
    get busy() {
      return pending !== null;
    },
    dispose() {
      stop();
      settle(null);
    },
  };
}
