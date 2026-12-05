/// <reference lib="webworker" />
import { createRoutingCache, route } from "@wirepath/engine";
import type { WorkerReply, WorkerRequest } from "./protocol.ts";

/** What one run leaves for the next (the attic lattice, the graph and its search tables); it never changes a result. */
const cache = createRoutingCache();

/** The routing Worker: runs the engine's pure `route()` off the main thread, one job per message. */
self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { generation, job } = e.data;
  const result = route(job.input, job.previous, job.affected, cache);
  const reply: WorkerReply = { generation, result };
  self.postMessage(reply);
};
