import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  EditError,
  route,
  type Plan,
  type RoutingResult,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

let sample: Plan;
let result: RoutingResult;

beforeAll(async () => {
  sample = deepFreeze((await createProjectFromSample(createMemoryFolder())).plan);
  result = route(buildRoutingInput(sample));
}, 20_000);

describe("setRoutes: a routing result saved into the Plan", () => {
  it("replaces the Plan's Routes and Route legs and leaves the rest alone", () => {
    const routed = applyEdit(sample, {
      type: "setRoutes",
      routes: result.routes,
      routeLegs: result.routeLegs,
    });
    expect(routed.routes).toEqual(result.routes);
    expect(routed.routeLegs).toEqual(result.routeLegs);
    expect(routed.cables).toBe(sample.cables);
    expect(routed.circuits).toBe(sample.circuits);
    expect(routed.devices).toBe(sample.devices);
  });

  it("returns the same Plan when the routes did not change", () => {
    const routed = applyEdit(sample, {
      type: "setRoutes",
      routes: result.routes,
      routeLegs: result.routeLegs,
    });
    const again = applyEdit(routed, {
      type: "setRoutes",
      routes: structuredClone(result.routes),
      routeLegs: structuredClone(result.routeLegs),
    });
    expect(again).toBe(routed);
  });

  it("drops the old Route of a cable the new result has none for (No route found)", () => {
    const routed = applyEdit(sample, {
      type: "setRoutes",
      routes: result.routes,
      routeLegs: result.routeLegs,
    });
    const [dropped, ...rest] = result.routes;
    const next = applyEdit(routed, {
      type: "setRoutes",
      routes: rest,
      routeLegs: result.routeLegs.filter((s) => s.routeId !== dropped!.id),
    });
    expect(next.routes.map((r) => r.cableId)).not.toContain(dropped!.cableId);
    expect(next.routeLegs.some((s) => s.routeId === dropped!.id)).toBe(false);
  });

  it("refuses a Route for a cable the Plan does not have, and a Route leg of no Route", () => {
    const stray = { ...result.routes[0]!, id: "route:nothing", cableId: "cable:nothing" };
    expect(() => applyEdit(sample, { type: "setRoutes", routes: [stray], routeLegs: [] })).toThrow(EditError);
    const orphan = { ...result.routeLegs[0]!, routeId: "route:nothing" };
    expect(() => applyEdit(sample, { type: "setRoutes", routes: [], routeLegs: [orphan] })).toThrow(
      EditError,
    );
  });
});
