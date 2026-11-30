import { describe, expect, it } from "vitest";
import { snapJamb, snapJambs, type JambSnapContext } from "./snapping.ts";

const context = (over: Partial<JambSnapContext> = {}): JambSnapContext => ({
  faceLengthMm: 4000,
  radiusMm: 30,
  ...over,
});

describe("snapJamb", () => {
  it("snaps to the start and the end of the face", () => {
    expect(snapJamb(12, context())).toEqual({ mm: 0, kind: "endpoint" });
    expect(snapJamb(3980, context())).toEqual({ mm: 4000, kind: "endpoint" });
  });

  it("snaps to another Opening's jamb", () => {
    expect(snapJamb(1530, context({ jambsMm: [1500, 2400] }))).toEqual({ mm: 1500, kind: "jamb" });
  });

  it("snaps to the edge of a wall gap in the image", () => {
    expect(snapJamb(2010, context({ gapsMm: [1200, 2020] }))).toEqual({ mm: 2020, kind: "gap" });
  });

  it("snaps to 5 cm steps from the face start", () => {
    expect(snapJamb(1473, context())).toEqual({ mm: 1450, kind: "step" });
    expect(snapJamb(1480, context())).toEqual({ mm: 1500, kind: "step" });
  });

  it("only takes a step within the radius, else the whole millimetre", () => {
    expect(snapJamb(1475.4, context({ radiusMm: 10 }))).toEqual({ mm: 1475, kind: null });
  });

  it("ranks face end over jamb over gap over step, not by nearness", () => {
    // 20 mm from the face start, 5 mm from a jamb at 25, a gap edge at 28 and the 0 / 50 steps.
    expect(snapJamb(20, context({ jambsMm: [25], gapsMm: [28] })).kind).toBe("endpoint");
    expect(snapJamb(1020, context({ jambsMm: [1025], gapsMm: [1028] })).kind).toBe("jamb");
    expect(snapJamb(1020, context({ gapsMm: [1028] })).kind).toBe("gap");
  });

  it("picks the nearer of two of the same kind", () => {
    expect(snapJamb(1510, context({ jambsMm: [1500, 1525] }))).toEqual({ mm: 1500, kind: "jamb" });
  });

  it("does nothing while Alt is held, beyond whole millimetres", () => {
    expect(snapJamb(12.4, context({ off: true }))).toEqual({ mm: 12, kind: null });
  });

  it("leaves out the kinds a tool does not use", () => {
    expect(snapJamb(1473, context({ snaps: ["endpoint"] }))).toEqual({ mm: 1473, kind: null });
  });
});

describe("snapJambs (an Opening's two jambs move together)", () => {
  it("shifts the whole stretch so the nearer jamb lands on its target", () => {
    // 900 wide from 1010: the start is 10 from the jamb at 1000, the end 1910 is 10 from 1900.
    const result = snapJambs([1012, 1912], context({ jambsMm: [1000] }));
    expect(result).toEqual({ shiftMm: -12, mm: 1000, kind: "jamb", jamb: 0 });
  });

  it("snaps the end when only the end has a target", () => {
    const result = snapJambs([1012, 1912], context({ jambsMm: [1925] }));
    expect(result).toMatchObject({ shiftMm: 13, mm: 1925, kind: "jamb", jamb: 1 });
  });

  it("prefers the better kind across the two jambs", () => {
    // The start is near a step, the end near the face end.
    const result = snapJambs([3070, 3980], context());
    expect(result).toMatchObject({ kind: "endpoint", shiftMm: 20, jamb: 1 });
  });

  it("does not shift when nothing is in reach", () => {
    const result = snapJambs([1012, 1912], context({ radiusMm: 5 }));
    expect(result).toEqual({ shiftMm: 0, mm: 1012, kind: null, jamb: 0 });
  });
});
