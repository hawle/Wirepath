/// <reference lib="webworker" />
import { createRoutingCache, route } from "@wirepath/engine";
import type { UnpinnedReply, UnpinnedRequest, WorkerReply, WorkerRequest } from "./protocol.ts";
import { unpinnedPaths } from "./unpinned.ts";

/** What one run leaves for the next (the attic lattice, the graph and its search tables); it never changes a result. */
const cache = createRoutingCache();

/**
 * The routing Worker: runs the engine's pure `route()` off the main thread, one job per message.
 * The same script also answers drag and pin's unpinned-routes asks (#190), in a Worker of their own.
 */
self.onmessage = (e: MessageEvent<WorkerRequest | UnpinnedRequest>) => {
  if ("kind" in e.data && e.data.kind === "unpinned") {
    const reply: UnpinnedReply = { kind: "unpinned", id: e.data.id, paths: unpinnedPaths(e.data.job, cache) };
    self.postMessage(reply);
    return;
  }
  const { generation, job } = e.data as WorkerRequest;
  const result = route(job.input, job.previous, job.affected, cache);
  const reply: WorkerReply = { generation, result };
  self.postMessage(reply);
};
