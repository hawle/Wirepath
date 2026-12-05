import { sessionStore } from "../session/store.ts";
import { createRoutingClient } from "./client.ts";
import { connectRouting } from "./connect.ts";
import type { RoutingWorker } from "./protocol.ts";
import { routingStore } from "./routingStore.ts";

const spawnWorker = (): RoutingWorker =>
  new Worker(new URL("./routing.worker.ts", import.meta.url), { type: "module", name: "routing" });

/** Route the running app's Plans in a Web Worker, for as long as the page lives. */
export function startRouting(): () => void {
  return connectRouting(sessionStore, createRoutingClient(spawnWorker), routingStore);
}
