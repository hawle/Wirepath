/// <reference lib="webworker" />
import { route } from "@wirepath/engine";
import type { WorkerReply, WorkerRequest } from "./protocol.ts";

/** The routing Worker: runs the engine's pure `route()` off the main thread, one job per message. */
self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { generation, job } = e.data;
  const result = route(job.input, job.previous, job.affected);
  const reply: WorkerReply = { generation, result };
  self.postMessage(reply);
};
