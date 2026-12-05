import { sessionStore } from "../session/store.ts";
import { createRoutingClient } from "./client.ts";
import { connectRouting } from "./connect.ts";
import { setUnpinnedSource } from "./pinDrag.ts";
import type { RoutingWorker, UnpinnedWorker } from "./protocol.ts";
import { createUnpinnedClient } from "./unpinned.ts";
import { routingStore } from "./routingStore.ts";

const spawnWorker = (name: string) => () =>
  new Worker(new URL("./routing.worker.ts", import.meta.url), { type: "module", name });

/**
 * Route the running app's Plans in a Web Worker, for as long as the page lives; drag and pin asks
 * its unpinned routes (#190) in a second one.
 */
export function startRouting(): () => void {
  setUnpinnedSource(createUnpinnedClient(spawnWorker("routing-unpinned") as () => UnpinnedWorker));
  const stop = connectRouting(
    sessionStore,
    createRoutingClient(spawnWorker("routing") as () => RoutingWorker),
    routingStore,
  );
  return () => {
    setUnpinnedSource(null);
    stop();
  };
}
