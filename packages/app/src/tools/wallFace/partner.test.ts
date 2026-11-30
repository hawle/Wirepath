import { describe, expect, it } from "vitest";
import { cornerOf, partnerFor } from "./partner.ts";

/** A face along +x, so its normal points down (+y) and "side 1" is below it. */
const face = { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } };
const none = { 1: null, [-1]: null } as const;
const base = { scale: 0.1, alt: false, typedMm: null, edges: none };

describe("partnerFor", () => {
  it("puts a free partner parallel to the face at the cursor's distance, on the cursor's side", () => {
    expect(partnerFor(face, { x: 2000, y: 333 }, { ...base, scale: 1 })).toMatchObject({
      side: 1,
      offsetMm: 333,
      kind: "free",
      a: { x: 0, y: 333 },
      b: { x: 4000, y: 333 },
    });
    expect(partnerFor(face, { x: 2000, y: -333 }, { ...base, scale: 1 })).toMatchObject({
      side: -1,
      offsetMm: 333,
      a: { x: 0, y: -333 },
    });
  });

  it("snaps to the nearest thickness preset within 6 px", () => {
    // 6 px at 0.1 px/mm is 60 mm: 255 is 5 mm from 250 and 45 from 300.
    expect(partnerFor(face, { x: 2000, y: 255 }, base)).toMatchObject({ offsetMm: 250, kind: "preset" });
    expect(partnerFor(face, { x: 2000, y: 270 }, base)).toMatchObject({ offsetMm: 250, kind: "preset" });
    expect(partnerFor(face, { x: 2000, y: 600 }, base)).toMatchObject({ kind: "free", offsetMm: 600 });
  });

  it("prefers the image edge to a preset, within 10 px", () => {
    const edges = { 1: 240, [-1]: null } as const;
    expect(partnerFor(face, { x: 2000, y: 255 }, { ...base, edges })).toMatchObject({
      offsetMm: 240,
      kind: "image",
    });
    // 10 px is 100 mm away: out of reach, so the preset or free distance applies.
    expect(partnerFor(face, { x: 2000, y: 350 }, { ...base, edges })).not.toMatchObject({ kind: "image" });
  });

  it("uses only the image edge on the side the cursor is on", () => {
    const edges = { 1: 240, [-1]: null } as const;
    expect(partnerFor(face, { x: 2000, y: -243 }, { ...base, scale: 1, edges })).toMatchObject({
      side: -1,
      kind: "free",
      offsetMm: 243,
    });
  });

  it("takes a typed thickness over everything, on the cursor's side", () => {
    expect(partnerFor(face, { x: 2000, y: -900 }, { ...base, typedMm: 240 })).toMatchObject({
      side: -1,
      offsetMm: 240,
      kind: "typed",
      a: { x: 0, y: -240 },
      b: { x: 4000, y: -240 },
    });
  });

  it("snaps to nothing with Alt held", () => {
    const edges = { 1: 240, [-1]: null } as const;
    expect(partnerFor(face, { x: 2000, y: 245 }, { ...base, edges, alt: true })).toMatchObject({
      kind: "free",
      offsetMm: 245,
    });
  });

  it("is null outside 5 to 70 cm", () => {
    expect(partnerFor(face, { x: 2000, y: 30 }, base)).toBeNull();
    expect(partnerFor(face, { x: 2000, y: 800 }, base)).toBeNull();
    expect(partnerFor(face, { x: 2000, y: 100 }, { ...base, typedMm: 900 })).toBeNull();
  });

  it("keeps whole millimetres on a slanted face", () => {
    const slanted = { a: { x: 0, y: 0 }, b: { x: 3000, y: 4000 } };
    const partner = partnerFor(slanted, { x: -300, y: 200 }, { ...base, typedMm: 250 })!;
    expect(Number.isInteger(partner.a.x) && Number.isInteger(partner.a.y)).toBe(true);
    expect(partner.a).toEqual({ x: -200, y: 150 });
    expect(partner.b).toEqual({ x: 2800, y: 4150 });
  });
});

describe("cornerOf", () => {
  it("is where the lines of two partners meet", () => {
    const first = { a: { x: 0, y: 240 }, b: { x: 3000, y: 240 } };
    const next = { a: { x: 3240, y: 0 }, b: { x: 3240, y: 3000 } };
    expect(cornerOf(first, next)).toEqual({ x: 3240, y: 240 });
  });

  it("is null for parallel partners", () => {
    const first = { a: { x: 0, y: 240 }, b: { x: 3000, y: 240 } };
    const next = { a: { x: 3000, y: 240 }, b: { x: 6000, y: 240 } };
    expect(cornerOf(first, next)).toBeNull();
  });
});
