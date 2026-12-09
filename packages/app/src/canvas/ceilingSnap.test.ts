import { describe, expect, it } from "vitest";
import { snapCeiling } from "./ceilingSnap.ts";
import { roomGuides } from "./roomGuides.ts";

const targets = {
  centre: { x: 2000, y: 1500 },
  guides: [],
  others: [{ x: 500, y: 400 }],
  radiusMm: 100,
  off: false,
};

/** A 3600 x 2400 room from the plan origin: its ⅓ lines at x 1200 and y 800, its ½ at 1800 and 1200. */
const room = {
  outline: [
    { x: 0, y: 0 },
    { x: 3600, y: 0 },
    { x: 3600, y: 2400 },
    { x: 0, y: 2400 },
  ],
  holes: [],
};
const inRoom = { ...targets, centre: { x: 1800, y: 1200 }, guides: roomGuides(room), others: [] };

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

  it("snaps to a room's ⅓ line, drawn across the room and named in the status words", () => {
    const snap = snapCeiling({ x: 1230, y: 400 }, inRoom);
    expect(snap.point).toEqual({ x: 1200, y: 400 });
    expect(snap.kind).toBe("roomGuide");
    expect(snap.text).toBe("Vertical ⅓");
    expect(snap.guides).toEqual([{ a: { x: 1200, y: 0 }, b: { x: 1200, y: 2400 }, label: "⅓" }]);
  });

  it("takes a horizontal and a vertical guide at once", () => {
    const snap = snapCeiling({ x: 2720, y: 1770 }, inRoom);
    expect(snap.point).toEqual({ x: 2700, y: 1800 });
    expect(snap.text).toBe("Vertical ¾ · Horizontal ¾");
    expect(snap.guides).toHaveLength(2);
  });

  it("mixes a room guide with a device it lines up with", () => {
    const snap = snapCeiling({ x: 920, y: 1630 }, { ...inRoom, others: [{ x: 3000, y: 1650 }] });
    expect(snap.point).toEqual({ x: 900, y: 1650 });
    expect(snap.text).toBe("Vertical ¼ · In line with device");
  });

  it("shows the guides not taken as hints, also while the point is free", () => {
    const free = snapCeiling({ x: 1500, y: 1000 }, inRoom);
    expect(free.kind).toBeNull();
    expect(free.hints?.map((h) => h.label)).toEqual(["½", "½", "⅓", "⅓", "⅔", "⅔", "¼", "¼", "¾", "¾"]);
    const snapped = snapCeiling({ x: 1230, y: 1000 }, inRoom);
    expect(snapped.hints).toHaveLength(9);
    expect(snapCeiling({ x: 1230, y: 1000 }, { ...inRoom, off: true }).hints).toBeUndefined();
  });

  it("prefers the room centre to the ½ lines through it", () => {
    expect(snapCeiling({ x: 1830, y: 1170 }, inRoom)).toMatchObject({
      point: { x: 1800, y: 1200 },
      kind: "centre",
    });
  });
});
