import type { Plan } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import { createRoutingStore, whenRouted } from "./routingStore.ts";
import { onlyRoutesChanged } from "./sameUnlessRoutes.ts";

const plan = { name: "House", devices: [], routes: [], routeLegs: [] } as unknown as Plan;

describe("a routing result folded into the Plan", () => {
  it("changes only the Routes and Route legs, which views that never draw Routes can ignore", () => {
    expect(onlyRoutesChanged(plan, { ...plan, routes: [], routeLegs: [] })).toBe(true);
    expect(onlyRoutesChanged(plan, { ...plan, name: "Renamed" })).toBe(false);
    expect(onlyRoutesChanged(plan, { ...plan, devices: [] })).toBe(false);
  });

  it("is waited for by whenRouted, which resolves at once when no run is under way", async () => {
    const store = createRoutingStore();
    await whenRouted(store);
    store.setState({ running: true });
    let done = false;
    const waiting = whenRouted(store).then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    store.setState({ running: false });
    await waiting;
    expect(done).toBe(true);
  });
});
