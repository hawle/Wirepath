import { sessionStore } from "../session/store.ts";
import { createRoutingClient } from "./client.ts";
import { connectRouting } from "./connect.ts";
import { setUnlockedSource } from "./pinDrag.ts";
import type { RoutingWorker, UnlockedWorker } from "./protocol.ts";
import { createUnlockedClient } from "./unlocked.ts";
import { routingStore } from "./routingStore.ts";

const spawnWorker = (name: string) => () =>
  new Worker(new URL("./routing.worker.ts", import.meta.url), { type: "module", name });

/**
 * Route the running app's Plans in a Web Worker, for as long as the page lives; drag and pin asks
 * its unlocked routes (#190) in a second one.
 */
export function startRouting(): () => void {
  setUnlockedSource(createUnlockedClient(spawnWorker("routing-unlocked") as () => UnlockedWorker));
  const stop = connectRouting(
    sessionStore,
    createRoutingClient(spawnWorker("routing") as () => RoutingWorker),
    routingStore,
  );
  return () => {
    setUnlockedSource(null);
    stop();
  };
}
