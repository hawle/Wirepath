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
  it("replaces the Plan's Routes and Segments and leaves the rest alone", () => {
    const routed = applyEdit(sample, { type: "setRoutes", routes: result.routes, segments: result.segments });
    expect(routed.routes).toEqual(result.routes);
    expect(routed.segments).toEqual(result.segments);
    expect(routed.cables).toBe(sample.cables);
    expect(routed.circuits).toBe(sample.circuits);
    expect(routed.devices).toBe(sample.devices);
  });

  it("returns the same Plan when the routes did not change", () => {
    const routed = applyEdit(sample, { type: "setRoutes", routes: result.routes, segments: result.segments });
    const again = applyEdit(routed, {
      type: "setRoutes",
      routes: structuredClone(result.routes),
      segments: structuredClone(result.segments),
    });
    expect(again).toBe(routed);
  });

  it("drops the old Route of a cable the new result has none for (No route found)", () => {
    const routed = applyEdit(sample, { type: "setRoutes", routes: result.routes, segments: result.segments });
    const [dropped, ...rest] = result.routes;
    const next = applyEdit(routed, {
      type: "setRoutes",
      routes: rest,
      segments: result.segments.filter((s) => s.routeId !== dropped!.id),
    });
    expect(next.routes.map((r) => r.cableId)).not.toContain(dropped!.cableId);
    expect(next.segments.some((s) => s.routeId === dropped!.id)).toBe(false);
  });

  it("refuses a Route for a cable the Plan does not have, and a Segment of no Route", () => {
    const stray = { ...result.routes[0]!, id: "route:nothing", cableId: "cable:nothing" };
    expect(() => applyEdit(sample, { type: "setRoutes", routes: [stray], segments: [] })).toThrow(EditError);
    const orphan = { ...result.segments[0]!, routeId: "route:nothing" };
    expect(() => applyEdit(sample, { type: "setRoutes", routes: [], segments: [orphan] })).toThrow(EditError);
  });
});
