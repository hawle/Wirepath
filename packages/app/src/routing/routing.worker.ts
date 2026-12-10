/// <reference lib="webworker" />
import { createRoutingCache, route } from "@wirepath/engine";
import type { UnlockedReply, UnlockedRequest, WorkerReply, WorkerRequest } from "./protocol.ts";
import { unlockedPaths } from "./unlocked.ts";

/** What one run leaves for the next (the attic lattice, the graph and its search tables); it never changes a result. */
const cache = createRoutingCache();

/**
 * The routing Worker: runs the engine's pure `route()` off the main thread, one job per message.
 * The same script also answers drag and pin's unlocked-routes asks (#190), in a Worker of their own.
 */
self.onmessage = (e: MessageEvent<WorkerRequest | UnlockedRequest>) => {
  if ("kind" in e.data && e.data.kind === "unlocked") {
    const reply: UnlockedReply = { kind: "unlocked", id: e.data.id, paths: unlockedPaths(e.data.job, cache) };
    self.postMessage(reply);
    return;
  }
  const { generation, job } = e.data as WorkerRequest;
  const result = route(job.input, job.previous, job.affected, cache);
  const reply: WorkerReply = { generation, result };
  self.postMessage(reply);
};
