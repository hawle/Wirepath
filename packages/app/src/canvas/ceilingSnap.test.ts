import { describe, expect, it } from "vitest";
import { snapCeiling } from "./ceilingSnap.ts";

const targets = { centre: { x: 2000, y: 1500 }, others: [{ x: 500, y: 400 }], radiusMm: 100, off: false };

describe("ceiling snaps", () => {
  it("takes the room centre when the pointer is near it", () => {
    const snap = snapCeiling({ x: 2060, y: 1450 }, targets);
    expect(snap.point).toEqual({ x: 2000, y: 1500 });
    expect(snap.kind).toBe("centre");
  });

  it("lines up with another device's x or y, with a guide through it", () => {
    const snap = snapCeiling({ x: 530, y: 1000 }, targets);
    expect(snap.point).toEqual({ x: 500, y: 1000 });
    expect(snap.kind).toBe("lineup");
    expect(snap.guides).toHaveLength(1);
    const both = snapCeiling({ x: 530, y: 450 }, targets);
    expect(both.point).toEqual({ x: 500, y: 400 });
    expect(both.guides).toHaveLength(2);
  });

  it("leaves a free point on whole millimetres", () => {
    const snap = snapCeiling({ x: 1234.6, y: 987.2 }, targets);
    expect(snap).toMatchObject({ point: { x: 1235, y: 987 }, kind: null, guides: [] });
  });

  it("does nothing with Alt held", () => {
    expect(snapCeiling({ x: 2060, y: 1450 }, { ...targets, off: true })).toMatchObject({
      point: { x: 2060, y: 1450 },
      kind: null,
    });
  });
});
