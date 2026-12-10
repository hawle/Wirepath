import { describe, expect, it } from "vitest";
import { bom, type Plan, type Segment } from "../src/index.ts";
import { ATTIC, at, attic, drop, FEEDER, HUB, load, onlyRoutes, SWITCH } from "./bom-routes.ts";

/*
 * Segments (PRD #256 stories 24–26; spec "Bill of materials" → Segments): every stretch where the
 * same cables lie together, from where the saved Route legs coincide, numbered #1, #2… lowest Level
 * first, the attic first, then from the board outwards; each with a place name.
 */

const sample = load("sample");

describe("Segments: where cables join and leave", () => {
  // Two cables share 2 m of attic above Living, then part; the Feeder has no bend where they part.
  const plan = onlyRoutes(sample, {
    [FEEDER]: [attic(at(-5000, -5000), at(-1000, -5000))],
    [HUB]: [attic(at(-5000, -5000), at(-3000, -5000), at(-3000, -4000))],
  });

  it("splits where a cable leaves, one-cable stretches included", () => {
    const segments = bom(plan).segments.segments;
    expect(segments.map((s) => [s.kind, s.lengthMm, [...s.cableIds].sort()])).toEqual([
      ["attic", 2000, [FEEDER, HUB].sort()],
      ["attic", 2000, [FEEDER]],
      ["attic", 1000, [HUB]],
    ]);
  });

  it("splits where a cable joins, and lists each cable's Segments in route order", () => {
    const joined = onlyRoutes(sample, {
      [FEEDER]: [attic(at(-5000, -5000), at(-1000, -5000))],
      [HUB]: [attic(at(-3000, -4000), at(-3000, -5000), at(-1000, -5000))],
    });
    const { segments, ofCable } = bom(joined).segments;
    expect(segments.map((s) => [s.number, s.lengthMm, s.cableIds.length])).toEqual([
      [1, 2000, 1],
      [2, 2000, 2],
      [3, 1000, 1],
    ]);
    expect(ofCable.get(FEEDER)).toEqual([1, 2]);
    expect(ofCable.get(HUB)).toEqual([3, 2]);
  });
});

describe("Segments: kinds", () => {
  it("a Drop, its attic run and the stretch in an Avoid area are Segments of their own", () => {
    // Up the Living west wall, then east across the Bathroom's Avoid area (x −3634…−400).
    const plan = onlyRoutes(sample, {
      [FEEDER]: [drop(-5753, -839, 2400), attic(at(-5753, -839), at(-1000, -839))],
    });
    const segments = bom(plan).segments.segments;
    expect(segments.map((s) => [s.kind, Math.round(s.lengthMm)])).toEqual([
      ["attic", 2119],
      ["crossing", 2634],
      ["drop", 550],
    ]);
  });

  it("numbers the attic first, then the board outwards in Feeder / Hub link order", () => {
    const plan = onlyRoutes(sample, {
      // The switch cable and the Hub link are listed first; the Feeder still comes first.
      [SWITCH]: [attic(at(-1000, -6000), at(-1000, -5500))],
      [HUB]: [drop(-3000, -5000, 2400), attic(at(-3000, -5000), at(-1000, -5000))],
      [FEEDER]: [drop(-5000, -5000, 2400), attic(at(-5000, -5000), at(-3000, -5000))],
    });
    const { segments, ofCable } = bom(plan).segments;
    expect(segments.map((s) => [s.number, s.kind, s.cableIds])).toEqual([
      [1, "attic", [FEEDER]],
      [2, "attic", [HUB]],
      [3, "attic", [SWITCH]],
      [4, "drop", [FEEDER]],
      [5, "drop", [HUB]],
    ]);
    expect(ofCable.get(HUB)).toEqual([5, 2]);
  });
});

describe("Segments: place names", () => {
  it("names the room below an attic run and the Wall face, plan north up, of a Drop", () => {
    const plan = onlyRoutes(sample, {
      // Living's west face is x = −5753; Bedroom 3's north face y = −7249.
      [FEEDER]: [
        drop(-5753, -839, 2400),
        attic(at(-5753, -839), at(-5753, -5000), at(1000, -5000), at(1000, -7249)),
        drop(1000, -7249, ATTIC, 2400),
      ],
    });
    const places = bom(plan).segments.segments.map((s) => [s.kind, s.place]);
    expect(places).toEqual([
      ["attic", { spaceId: "space-2", room: "Living" }],
      ["drop", { spaceId: "space-2", room: "Living", side: "west" }],
      ["drop", { spaceId: "space-7", room: "Bedroom 3", side: "north" }],
    ]);
  });

  it("a Drop to a ceiling light names only its room", () => {
    const plan = onlyRoutes(sample, {
      [FEEDER]: [attic(at(-3000, -5000), at(-2000, -5000)), drop(-2000, -5000, ATTIC, 2700)],
    });
    expect(bom(plan).segments.segments[1]!.place).toEqual({ spaceId: "space-2", room: "Living" });
  });
});

describe("Segments: whole houses", () => {
  const fp03 = load("fp03");

  it("numbers #1… across two Levels: the ground floor first, the attic first on the top Level", () => {
    const { segments } = bom(fp03).segments;
    expect(segments.map((s) => s.number)).toEqual(segments.map((_, i) => i + 1));
    const order = segments.map((s) => `${s.levelId}:${s.kind === "attic" || s.kind === "crossing" ? 0 : 1}`);
    expect(order).toEqual([...order].sort());
    expect(new Set(segments.map((s) => s.levelId))).toEqual(new Set(["level-1", "level-2"]));
    // The ground floor's ceiling lights are reached by Ceiling runs (no attic above them).
    const ceilingRuns = segments.filter((s) => s.kind === "ceiling-run");
    expect(ceilingRuns.length).toBeGreaterThan(0);
    expect(ceilingRuns.every((s) => s.levelId === "level-1" && s.place.room !== null)).toBe(true);
  });

  it("lays every routed metre in a Segment, a route that doubles back to a Waypoint twice", () => {
    for (const plan of [sample, fp03]) {
      const result = bom(plan);
      const routed = result.cable.pieces.reduce((s, p) => s + p.routedMm, 0);
      const passes = (seg: Segment) => seg.cables.reduce((s, c) => s + c.cables, 0);
      const laid = result.segments.segments.reduce((s, seg) => s + seg.lengthMm * passes(seg), 0);
      // Within a few mm: an Avoid area edge splits a piece at a point rounded to whole mm.
      expect(Math.abs(laid - routed)).toBeLessThan(10);
      for (const piece of result.cable.pieces)
        expect(result.segments.ofCable.get(piece.cableId)!.length).toBeGreaterThan(0);
    }
  });

  it("is the same computed twice and from shuffled input", () => {
    const shuffled: Plan = {
      ...fp03,
      cables: [...fp03.cables].reverse(),
      routes: [...fp03.routes].reverse(),
      routeLegs: [...fp03.routeLegs].reverse(),
      spaces: [...fp03.spaces].reverse(),
      wallFaces: [...fp03.wallFaces].reverse(),
      atticAreas: [...fp03.atticAreas].reverse(),
      circuits: [...fp03.circuits].reverse(),
    };
    const once = bom(fp03).segments;
    expect(bom(structuredClone(fp03)).segments).toEqual(once);
    expect(bom(shuffled).segments).toEqual(once);
  });
});
